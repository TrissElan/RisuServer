// 세션 하나가 쓰는 처리 로직 묶음. 원본의 전역(DBState.db, 선택된 캐릭터·채팅, alert)을 읽던 자리를 이 세션의 것으로 묶어 넘긴다.
// 조립 방법은 AGENTS.md "연결할 때 지킬 것"을 따른다:
//  - 한 번의 처리에 쓰이는 모든 컨텍스트에 같은 "선택된 캐릭터·채팅"을 넣는다(selection.ts 의 같은 함수를 모두가 부른다).
//  - 캐릭터를 id 로 찾는 함수는 src/domain 의 것 하나를 모든 곳에 넘긴다.
//  - 요청 기록기(FetchLogStore)는 서버에 하나를 HttpClient 와 모든 공급자에 같게 넘긴다.
//  - HypaV3 와 임베딩 처리기에는 같은 DB 에서 뽑은 설정을 넘긴다.
//  - Claude 관찰자는 서버에 하나다(serverEngines.ts).
import { findCharacterbyId } from '../../domain/characterLookup'
import type { Database } from '../../domain/database'
import { resolveUnifiedModelApiKey, resolveUnifiedModelUrl, resolveUnifiedSlotModel, resolveUnifiedTextModel } from '../../domain/unifiedModel'
import type { UnifiedModel } from '../../domain/unifiedModel'
import { createPrereroller, createSendChat } from '../../engine/chat'
import type { SendChatDeps } from '../../engine/chat'
import { calcString } from '../../engine/cbs/calc'
import { getChatVar, getGlobalChatVar, setChatVar } from '../../engine/cbs/chatVar'
import { risuEscape, risuUnescape } from '../../engine/cbs/escape'
import { createCbsParser } from '../../engine/cbs/parser'
import type { CbsContext } from '../../engine/cbs/types'
import { createImageGeneration } from '../../engine/imagegen'
import { extractMessageInlays } from '../../engine/inlay/messageInlays'
import { runInlayScreen } from '../../engine/inlay/inlayScreen'
import { supportsInlayImage } from '../../engine/inlay/supportsInlayImage'
import { createAnthropicRequests } from '../../engine/llm/request/anthropic'
import { createGoogleRequests } from '../../engine/llm/request/google'
import { createOpenAIRequests } from '../../engine/llm/request/openai'
import { createRequestChatData } from '../../engine/llm/request/createRequestChatData'
import { createRequestChatDataMain } from '../../engine/llm/request/core/chatDataMain'
import type { RequestDeps } from '../../engine/llm/request/deps'
import { loadLoreBookV3Prompt } from '../../engine/lorebook/activation'
import { HypaProcesser } from '../../engine/memory/embedding/hypaProcesser'
import { createSimilarityIndexFactory } from '../../engine/memory/embedding/similarityIndexFactory'
import type { EmbeddingEnvironment } from '../../engine/memory/embedding/types'
import { hypaMemoryV3, summarize as summarizeHypaV3Engine } from '../../engine/memory/hypav3'
import { getAuthorNoteDefaultText } from '../../engine/prompt/authorNote'
import { parseChatML } from '../../engine/prompt/chatML'
import { applyChatTemplate } from '../../engine/prompt/chatTemplate'
import { exampleMessage } from '../../engine/prompt/exampleMessages'
import { extractJSON, getGeneralJSONSchema, getOpenAIJSONSchema } from '../../engine/prompt/jsonSchema'
import { getGenerationModelString } from '../../engine/prompt/modelString'
import { NovelAIBadWordIds, stringlizeNAIChat } from '../../engine/prompt/nai'
import { OobaParams } from '../../engine/prompt/oobaParams'
import { getStopStrings, stringlizeAINChat, unstringlizeAIN, unstringlizeChat } from '../../engine/prompt/stringlize'
import { createRegexScriptProcessor } from '../../engine/regex/scripts'
import type { RegexScriptContext } from '../../engine/regex/types'
import type { ProcessScriptFull } from '../../engine/contracts/script'
import type { RunLuaEditTrigger } from '../../engine/contracts/lua'
import type { TokenizerModelInfo } from '../../engine/tokenizer/types'
import { createTokenizerEngine } from '../../engine/tokenizer/tokenizerEngine'
import { createTriggerRunner } from '../../engine/trigger/runTrigger'
import type { TriggerContext } from '../../engine/trigger/types'
import type { LuaCallEnv } from '../../engine/lua/types'
import type { HttpClient } from '../../ports/http'
import { languageFor } from '../../shared/lang'
import { HUB_URL } from '../realm/hubTypes'
import type { Session } from '../session/session'
import type { ServerContext } from './context'
import type { ServerEngines } from './serverEngines'
import { createSelection } from './selection'
import type { Selection } from './selection'
import { createBrowserPorts } from './browserPorts'
import { createSessionTools } from './sessionTools'
import type { SessionTools } from './sessionTools'
import type { SessionChatParts } from './chatParts'
import { createSessionMedia } from './sessionMedia'
import type { SessionMedia } from './sessionMedia'
import { createSessionRenderer } from './sessionRenderer'
import type { SessionRenderer } from './sessionRenderer'
import type { RenderedBranch } from './chatBranches'
import { getChatBranches } from './chatBranches'

export interface SessionEngine {
    readonly selection: Selection
    readonly http: HttpClient
    parseCbs: CbsParse
    readonly tokenizer: ReturnType<typeof createTokenizerEngine>
    readonly renderer: SessionRenderer
    readonly media: SessionMedia
    // AI 도구(MCP 관리자). 모듈 가져오기(MCP 모듈) 같은 설정 화면의 일이 쓴다.
    readonly tools: SessionTools
    // 채팅 사용 사례(src/app/chat)를 만들 때 세션 엔진 안의 것을 꺼내 쓰는 자리(chatUseCases.ts 의 createSessionChatUseCases)
    readonly chatParts: SessionChatParts
    sendChat: ReturnType<typeof createSendChat>
    // 로어북 프롬프트(원본 loadLoreBookV3Prompt). 개발 도구의 Test Lore·Match Sources 단추가 쓴다.
    loadLorebookPrompt(): ReturnType<typeof loadLoreBookV3Prompt>
    // HypaV3 메모리 페이지의 개별 요약 재요청에 쓴다.
    summarizeHypaV3(oaiMessages: import('../../domain/chat').OpenAIChat[]): Promise<string>
    // 통합 모델 관리 화면의 연결 테스트에 쓴다.
    testUnifiedModel(target: UnifiedModel): Promise<{ ok: boolean, message: string }>
    readonly requestChatData: ReturnType<typeof createRequestChatData>
    readonly requestChatDataMain: ReturnType<typeof createRequestChatDataMain>
    readonly processScriptFull: ProcessScriptFull
    // 화면용
    getChatBranches(): RenderedBranch[]
    // 이 세션 엔진을 쓰는 동안 만든 자원(Lua 엔진 등)을 정리한다
    dispose(): Promise<void>
}

type CbsParse = ReturnType<typeof createCbsParser>['risuChatParser']

export function createSessionEngine(server: ServerContext, engines: ServerEngines, session: Session): SessionEngine {
    const deps = server.deps
    const getDb = () => server.getDb()
    const selection = createSelection(session, getDb)
    const dialog = session.dialog
    const stores = session.stores
    const logger = deps.logger
    const clock = deps.clock
    const random = deps.random
    const ids = deps.ids
    const sleep = deps.timers.sleep
    const language = () => languageFor(getDb().language)
    const clientInfo = () => session.clientInfo()
    const screen = session.refresh

    // 요청 기록기: 이 세션의 브라우저 언어·시간대로 시각 글을 적는다(HttpClient 와 모든 공급자에 같은 것을 넘긴다).
    const fetchLog = server.fetchLog.recorderFor(() => session.clientInfo())
    // 이 세션의 HttpClient. 원본 서버가 바깥 요청의 x-forwarded-for 에 넣던 값(입력을 보낸 브라우저의 주소)은 웹 계층이 요청마다 session.setClientAddress 로 적는다.
    // 세션은 웹 계층이 주소를 적기 전에 만들어지고(sessions.create 가 이 엔진을 만든다) nodeHttpClient 는 만들 때 한 번만 주소를 읽는다.
    // 그래서 만들 때가 아니라 부를 때마다 그 순간의 주소로 HttpClient 를 만든다.
    const makeHttp = () => deps.createHttpClient({
        getSettings: () => getDb(),
        forwardedFor: session.clientAddress(),
        fetchLog,
        bodyInterceptors: () => server.shared.bodyIntercepterStore,
        logger,
    })
    const http: HttpClient = {
        globalFetch: (url, arg) => makeHttp().globalFetch(url, arg),
        fetchNative: (url, arg) => makeHttp().fetchNative(url, arg),
    }
    const browser = createBrowserPorts(server, session)

    // ---- CBS ----
    const triggerIdBox = { value: null as string | null }
    const cbsCtx: CbsContext = {
        get db() { return getDb() },
        get selectedCharID() { return selection.selectedCharID() },
        clock,
        random,
        get clientInfo() { return clientInfo() },
        get currentTriggerId() { return stores.CurrentTriggerIdStore.get() ?? triggerIdBox.value },
        appVer: deps.config.appVersion,
        getUserName: selection.userName,
        getPersonaPrompt: selection.personaPrompt,
        getModules: selection.modules,
        getModuleLorebooks: selection.moduleLorebooks,
        getModelInfo: (m: string) => engines.catalog.getModelInfo(m),
        findCharacterById: (id: string) => findCharacterbyId(getDb(), id, () => ids.uuid()),
    }
    const parseCbs: CbsParse = createCbsParser(cbsCtx).risuChatParser
    const findCharacterById = cbsCtx.findCharacterById
    const varCtx = {
        get db() { return getDb() },
        get selectedCharID() { return selection.selectedCharID() },
    }

    // ---- 토크나이저 ----
    const tokenizer = createTokenizerEngine({
        getSettings: () => getDb(),
        // 원본의 internalID 는 없을 수 있는데 토크나이저 쪽 타입이 string 으로 적혀 있다(값은 그대로 넘긴다)
        getModelInfo: (id) => engines.catalog.getModelInfo(id) as unknown as TokenizerModelInfo,
        getPluginProviderOptions: (name) => engines.hooks.getPluginProviderOptions(name),
        backends: deps.tokenizerBackends,
        fetchGoogleCountTokens: (url, init) => http.fetchNative(url, init),
        parse: parseCbs,
        strongBanCache: deps.strongBanCache,
        getLanguage: () => clientInfo().language,
    })

    // ---- 도구(MCP) ----
    const tools = createSessionTools(server, engines, session, selection, http, () => requestChatData, browser)

    // ---- 본문 렌더 ----
    const renderer = createSessionRenderer(server, engines, session, selection, parseCbs, findCharacterById, {
        runDisplayScripts: (char, data, chatID, cbsConditions) => regexProcessor.processScriptFull(regexCtx, char, data, 'editdisplay', chatID, cbsConditions),
    }, server.deps.userContentStripAttrs)

    // ---- 정규식 ----
    const regexProcessor = createRegexScriptProcessor()
    // 원본: reference/src/ts/stores.svelte.ts:184-187 (ReloadGUIPointer.subscribe -> resetScriptCache)
    const unsubReloadRegexCache = stores.ReloadGUIPointer.onChange(() => regexProcessor.resetScriptCache())
    const emotionStoreView = { get: () => stores.CharEmotion.get(), set: (v: never) => stores.CharEmotion.set(v) }
    const regexCtx: RegexScriptContext = {
        get database() {
            const db = getDb()
            return { presetRegex: db.presetRegex, dynamicAssets: db.dynamicAssets, dynamicAssetsEditDisplay: db.dynamicAssetsEditDisplay }
        },
        get currentCharacter() {
            return selection.character() 
        },
        get currentChat() {
            return selection.chat()
        },
        getModuleRegexScripts: selection.moduleRegexScripts,
        getModuleAssets: () => selection.moduleAssets(),
        emotions: emotionStoreView,
        overwriteMessageData: (chatID, data) => {
            const c = selection.character()
            c.chats[c.chatPage].message[chatID].data = data
        },
        clock,
        logger,
        parseCbs,
        runLuaEditTrigger: (char, mode, content, meta) => getLuaRuntime().runLuaEditTrigger(char, mode, content, meta, luaEnv()),
        runDisplayTrigger: (char, arg) => triggerRunner.runTrigger(char, 'display', arg),
        getScriptHandlers: (mode) => engines.hooks.getScriptHandlers(mode),
        createSimilarityIndex: (...a) => similarity(...a),
    }

    // ---- 임베딩 ----
    const embeddingEnv: EmbeddingEnvironment = {
        http,
        blobStore: deps.blobStore,
        clock,
        getSettings: () => {
            const db = getDb()
            const unified = resolveUnifiedSlotModel(db, 'embedding')
            if (unified) {
                return {
                    hypaModel: 'custom',
                    hypaCustomSettings: {
                        url: resolveUnifiedModelUrl(unified),
                        key: resolveUnifiedModelApiKey(db, unified),
                        model: unified.model,
                    },
                    useFullUrl: true,
                }
            }
            return { hypaModel: db.hypaModel, hypaCustomSettings: db.hypaCustomSettings }
        },
        logger,
    }
    const similarity = createSimilarityIndexFactory(embeddingEnv)

    // ---- AI 요청 ----
    const chatTemplate = (messages: never[]) => applyChatTemplate({ db: getDb(), currentCharName: selection.character()?.name ?? '', userName: selection.userName() }, messages)
    const strCtx = () => ({ userName: selection.userName(), db: getDb() })
    // 오류 문구는 쓰는 순간의 언어로 읽는다(DB 를 읽기 전에도 엔진을 만들 수 있어야 하므로 만들 때 읽지 않는다)
    const messages = {
        get httpError() { return server.getLanguage().errors.httpError },
        get unknownModel() { return server.getLanguage().errors.unknownModel },
    }
    const openai = createOpenAIRequests({
        getSettings: () => getDb(),
        http,
        fetchLog,
        userDialog: dialog,
        messages,
        tokenizeNum: tokenizer.tokenizeNum,
        strongBan: tokenizer.strongBan,
        getFreeOpenRouterModels: () => engines.getFreeOpenRouterModels(),
        applyChatTemplate: chatTemplate,
        supportsInlayImage: () => supportsInlayImage({ getSettings: () => getDb(), getModelInfo: (m: string) => engines.catalog.getModelInfo(m) }),
        getOpenAIJSONSchema: (schema?: string) => getOpenAIJSONSchema({ chatParser: parseCbs, db: getDb() }, schema),
        extractJSON: (data: string, format: string) => extractJSON({ chatParser: parseCbs }, data, format),
        tools: tools.runtime,
    })
    const google = createGoogleRequests({
        getDatabase: () => getDb(),
        setDatabase: (d: Database) => {
            Object.assign(getDb(), d)
        },
        http,
        userDialog: dialog,
        fetchLog,
        bodyInterceptors: () => server.shared.bodyIntercepterStore,
        clock,
        ids,
        subtle: deps.subtle,
        inlay: {
            writeInlayImage: engines.inlayStore.writeInlayImageFromSrc,
            setInlayAsset: engines.inlayStore.setInlayAsset,
            saveInlayedSignature: engines.inlayStore.saveInlayedSignature,
        },
        tools: tools.runtime,
        getGeneralJSONSchema: (schema: never, excludes: never) => getGeneralJSONSchema({ chatParser: parseCbs, db: getDb() }, schema, excludes),
        extractJSON: (data: string, format: string) => extractJSON({ chatParser: parseCbs }, data, format),
    })
    const anthropic = createAnthropicRequests({
        getSettings: () => getDb(),
        http,
        fetchLog,
        clock,
        ids,
        sleep,
        language: () => clientInfo().language,
        tools: tools.runtime,
        extractJSON: (data: string, format: string) => extractJSON({ chatParser: parseCbs }, data, format),
        registerClaudeObserver: engines.registerClaudeObserver,
    })

    const requestDeps = ({
        getSettings: () => getDb(),
        selection: {
            getCurrentCharacter: () => selection.character(),
            getCurrentChat: () => selection.chat(),
        },
        http,
        external: deps.external,
        providers: {
            requestOpenAI: openai.requestOpenAI,
            requestOpenAILegacyInstruct: openai.requestOpenAILegacyInstruct,
            requestOpenAIResponseAPI: openai.requestOpenAIResponseAPI,
            requestClaude: anthropic.requestClaude,
            requestGoogleCloudVertex: google.requestGoogleCloudVertex,
        },
        plugins: engines.hooks,
        prompt: {
            getStopStrings: (suggesting?: boolean) => getStopStrings(strCtx(), suggesting),
            unstringlizeChat: (text: string, formated: never, char?: string) => unstringlizeChat(strCtx(), text, formated, char),
            stringlizeAINChat: (formated: never, char: string, continued: boolean) => stringlizeAINChat(strCtx(), formated, char, continued),
            unstringlizeAIN: (data: string, formated: never, char?: string) => unstringlizeAIN(strCtx(), data, formated, char),
            stringlizeNAIChat: (formated: never, char: string, continued: boolean) => stringlizeNAIChat(strCtx(), formated, char, continued),
            applyChatTemplate: chatTemplate,
            oobaParams: OobaParams,
            novelAIBadWordIds: NovelAIBadWordIds,
        },
        getModelInfo: (id: never) => engines.catalog.getModelInfo(id),
        getTools: async () => (await tools.manager.getMCPTools()),
        runTrigger: (char: never, mode: never, arg: never) => triggerRunner.runTrigger(char, mode, arg),
        tokenizeNum: tokenizer.tokenizeNum,
        risuChatParser: parseCbs,
        risuEscape,
        risuUnescape,
        sleep,
        messages,
        logger,
    }) as unknown as RequestDeps
    const requestChatData = createRequestChatData(requestDeps)
    // 원본: requestChatDataMain (reference/src/ts/process/request/request.ts:435). 플러그인 v3 가 공급자를 바로 부르는 쪽이다.
    const requestChatDataMain = createRequestChatDataMain(requestDeps)

    // ---- 이미지 생성, 인레이, 음성, 번역 ----
    const media = createSessionMedia(server, engines, session, selection, http, requestChatData, parseCbs, regexProcessor, regexCtx, renderer, browser)
    const imageGen = createImageGeneration(
        {
            get db() {
                const db = getDb()
                const unified = resolveUnifiedSlotModel(db, 'image')
                if (!unified) {
                    return db
                }
                if (unified.format === 'openai-images') {
                    return {
                        ...db,
                        sdProvider: 'openai-compat',
                        openaiCompatImage: {
                            ...db.openaiCompatImage,
                            url: resolveUnifiedModelUrl(unified),
                            key: resolveUnifiedModelApiKey(db, unified),
                            model: unified.model || db.openaiCompatImage.model,
                            size: unified.imageSize || db.openaiCompatImage.size,
                            quality: unified.imageQuality || db.openaiCompatImage.quality,
                        },
                    }
                }
                if (unified.format === 'comfyui') {
                    return {
                        ...db,
                        sdProvider: 'comfyui',
                        comfyUiUrl: unified.useFullUrl
                            ? unified.baseUrl.trim()
                            : (unified.baseUrl.trim() || 'http://127.0.0.1:8188'),
                    }
                }
                if (unified.format === 'webui') {
                    return {
                        ...db,
                        sdProvider: 'webui',
                        webUiUrl: resolveUnifiedModelUrl(unified),
                        webUiUseFullUrl: unified.useFullUrl === true,
                    }
                }
                if (unified.format === 'novelai') {
                    return {
                        ...db,
                        sdProvider: 'novelai',
                        NAIImgUrl: resolveUnifiedModelUrl(unified),
                        NAIApiKey: resolveUnifiedModelApiKey(db, unified) || db.NAIApiKey,
                        NAIImgModel: unified.model || db.NAIImgModel,
                    }
                }
                return db
            },
            dialog,
            http,
            plainFetch: deps.plainFetch,
            clock,
            random,
            sleep,
            charEmotion: {
                set: (chaId: string, emotions: [string, string, number][]) => {
                    stores.CharEmotion.set({ ...stores.CharEmotion.get(), [chaId]: emotions })
                },
            },
            readImage: (path: string) => engines.readImage(path),
            image: deps.image,
            hubUrl: HUB_URL,
        },
        requestChatData,
    )

    // ---- 로어북 ----
    const lorebookPrompt = async () => {
        const char = selection.character()
        const chat = selection.chat()
        const db = getDb()
        return loadLoreBookV3Prompt({
            character: char,
            chat,
            db: { loreBookDepth: db.loreBookDepth, loreBookToken: db.loreBookToken, username: db.username },
            moduleLorebooks: selection.moduleLorebooks(),
            findCharacterById,
            parseCbs,
            tokenize: tokenizer.tokenize,
            getChatVar: (k: string) => getChatVar(varCtx, k),
            setChatVar: (k: string, v: string) => setChatVar(varCtx, k, v),
            random,
            clientInfo: clientInfo(),
        })
    }

    // ---- Lua, 트리거 ----
    let sendChatFn: ReturnType<typeof createSendChat> | undefined
    const getLuaRuntime = () => engines.getLuaRuntime()
    const luaEnv = (): LuaCallEnv => ({
        db: getDb(),
        selectedCharID: selection.selectedCharID(),
        dialog,
        http,
        parseCbs,
        tokenize: tokenizer.tokenize,
        defaultGetVar: (k) => getChatVar(varCtx, k),
        defaultSetVar: (k, v) => setChatVar(varCtx, k, v),
        getGlobalChatVar: (k) => getGlobalChatVar(varCtx, k),
        getUserName: selection.userName,
        getUserIcon: selection.userIcon,
        getPersonaPrompt: selection.personaPrompt,
        getModuleTriggers: selection.moduleTriggers,
        getModuleLorebooks: selection.moduleLorebooks,
        loadLorebookPrompt: lorebookPrompt,
        requestChatData,
        generateAIImage: imageGen.generateAIImage,
        inlays: {
            writeFromSource: engines.inlayStore.writeInlayImageFromSrc,
            writeFromBytes: engines.inlayStore.writeInlayImage,
            get: engines.inlayStore.getInlayAsset,
        },
        readImage: (path) => engines.readImage(path),
        createSimilarityIndex: similarity,
        screen,
        onMutated: (kind) => server.markCharacterChanged(session, kind),
    })
    const triggerCtx: TriggerContext = {
        get db() { return getDb() },
        getSelectedCharIndex: () => selection.selectedCharID(),
        getModules: selection.modules,
        parseCbs,
        tokenize: tokenizer.tokenize,
        parseChatML: (text) => parseChatML({ chatParser: parseCbs }, text),
        calcString: (text) => calcString({ getChatVar: (k: string) => getChatVar(varCtx, k), getGlobalChatVar: (k: string) => getGlobalChatVar(varCtx, k) }, text),
        requestChatData,
        generateAIImage: imageGen.generateAIImage,
        writeInlayImage: engines.inlayStore.writeInlayImageFromSrc,
        createSimilarityIndex: similarity,
        runLua: (code, arg) => getLuaRuntime().runScripted(code, arg, luaEnv()),
        speak: async (char, text) => media.tts.sayTTS(char, text),
        sendChat: async (n) => sendChatFn!(n),
        loadLorebookPrompt: lorebookPrompt,
        dialog,
        screen,
        triggerId: {
            get: () => stores.CurrentTriggerIdStore.get(),
            set: (id: string | null) => stores.CurrentTriggerIdStore.set(id),
        },
        commitDatabase: () => server.markDatabaseChanged(),
        random,
        get clientInfo() { return clientInfo() },
        logger,
        sleep,
    }
    const triggerRunner = createTriggerRunner(triggerCtx)

    // ---- 기억 ----
    const parseChatMLFn = (data: string) => parseChatML({ chatParser: parseCbs }, data)
    const hypaEnv = {
        getDb: () => getDb(),
        embedding: embeddingEnv,
        requestChatData,
        parseChatML: parseChatMLFn,
        random,
        clock,
        setProgress: (progress: Parameters<typeof server.setHypaProgress>[1]) => server.setHypaProgress(session, progress),
        logger,
    }
    const hypa: SendChatDeps['hypaMemoryV3'] = async (chats, currentTokens, maxContextTokens, room, _char, chatTokenizer) =>
        hypaMemoryV3(hypaEnv, chats, currentTokens, maxContextTokens, room, chatTokenizer)
    const summarizeHypaV3 = (oaiMessages: import('../../domain/chat').OpenAIChat[]) =>
        summarizeHypaV3Engine(hypaEnv, oaiMessages, false)

    // ---- 채팅 보내기 ----
    // 원본이 모듈 전역으로 두던 값(문자열 예약 등)은 이 세션의 sendChat 안에 둔다.
    const prereroller = createPrereroller()
    const sendChatDeps = (): SendChatDeps => ({
        get db() {
            const db = getDb()
            const unified = resolveUnifiedTextModel(db, selection.chat(), 'model')
            if (unified && typeof unified.maxContext === 'number' && unified.maxContext > 0) {
                return new Proxy(db, {
                    get(target, key, receiver) {
                        if (key === 'maxContext') {
                            return unified.maxContext
                        }
                        return Reflect.get(target, key, receiver)
                    },
                })
            }
            return db
        },
        stores: stores,
        dialog,
        language: language(),
        clock,
        ids,
        random,
        clientInfo: clientInfo(),
        logger,
        notifyDatabaseChanged: () => server.sessions.notifyDatabaseChanged('characters'),
        timers: { setTimer: (fn, ms) => deps.timers.setTimeout(fn, ms), clearTimer: (h) => deps.timers.clearTimeout(h) },
        prereroller,
        pluginChat: engines.hooks,
        findCharacterbyId: findCharacterById,
        parseCbs,
        getUserName: selection.userName,
        getAuthorNoteDefaultText: () => getAuthorNoteDefaultText(getDb()),
        getPersonaPrompt: selection.personaPrompt,
        getModuleToggles: selection.moduleToggles,
        getModuleAssets: () => selection.moduleAssets(),
        getModelInfo: (id) => engines.catalog.getModelInfo((id ?? getDb().aiModel) as string),
        getGenerationModelString: (name) => {
            if (!name) {
                const um = resolveUnifiedTextModel(getDb(), selection.chat(), 'model')
                if (um) {
                    return `unified:::${um.id}`
                }
            }
            if (name?.startsWith('unified:::')) {
                return name
            }
            return getGenerationModelString(getDb(), name)
        },
        exampleMessage: (char, name) => exampleMessage({ chatParser: parseCbs, client: clientInfo() }, char, name),
        parseChatML: parseChatMLFn,
        loadLoreBookV3Prompt: lorebookPrompt,
        processScript: (char, data, mode, cbs) => regexProcessor.processScript(regexCtx, char, data, mode, cbs),
        processScriptFull: (char, data, mode, chatID, cbs) => regexProcessor.processScriptFull(regexCtx, char, data, mode, chatID, cbs),
        runTrigger: (char, mode, arg) => triggerRunner.runTrigger(char, mode, arg),
        runLuaEditTrigger: (char, mode, content, meta) => getLuaRuntime().runLuaEditTrigger(char, mode, content, meta, luaEnv()),
        tokenize: tokenizer.tokenize,
        tokenizeNum: tokenizer.tokenizeNum,
        createChatTokenizer: tokenizer.createChatTokenizer,
        requestChatData,
        hypaMemoryV3: hypa,
        createSimilarityIndex: similarity,
        createScoredSimilarityIndex: (async (candidates: string[]) => {
            const processer = new HypaProcesser(embeddingEnv)
            await processer.addText(candidates)
            return { similaritySearchScored: (query: string) => processer.similaritySearchScored(query) }
        }),
        getInlayAsset: engines.inlayStore.getInlayAsset,
        extractMessageInlays,
        showNotification: (title, body) => browser.notify(title, body),
        runInlayScreen: (char, data) => runInlayScreen({ generateAIImage: imageGen.generateAIImage, writeInlayImageFromSrc: engines.inlayStore.writeInlayImageFromSrc }, char, data),
        readImage: (path) => engines.readImage(path),
        sayTTS: media.tts.sayTTS,
        stableDiff: imageGen.stableDiff,
    })
    // sendChat 은 부를 때마다 지금 DB 와 지금 언어로 deps 를 만든다(백업을 되살리면 DB 객체가 바뀐다).
    // 실행 도중 사용자가 뒤로가기로 홈이나 다른 캐릭터로 이동해도 진행 중인 채팅 대상이 바뀌지 않게 잠근다.
    const sendChat: ReturnType<typeof createSendChat> = (...args) => {
        const targetCharIndex = selection.selectedCharID()
        const targetChatPage = getDb().characters?.[targetCharIndex]?.chatPage ?? 0
        if (targetCharIndex >= 0) {
            return selection.withLockedTarget(targetCharIndex, targetChatPage, () => createSendChat(sendChatDeps())(...args))
        }
        return createSendChat(sendChatDeps())(...args)
    }
    sendChatFn = sendChat

    // ---- 채팅 사용 사례가 꺼내 쓰는 것 ----
    // 원본: new HypaProcesser() (파일 내용 유사도 검색. multisend.ts:126,144,159). 모델은 설정의 hypaModel('custom')이다.
    const chatParts: SessionChatParts = {
        prereroller,
        triggerRunner,
        luaEnv,
        createFileIndex: () => {
            const processer = new HypaProcesser(embeddingEnv)
            return {
                addText: (texts) => processer.addText(texts),
                similaritySearch: (query) => processer.similaritySearch(query),
            }
        },
        extractXmlNodeTexts: (xml) => deps.extractXmlNodeTexts(xml),
    }

    const testUnifiedModel = async (target: UnifiedModel): Promise<{ ok: boolean, message: string }> => {
        if (target.kind === 'text') {
            const testDb = new Proxy(getDb(), {
                get(obj, key, receiver) {
                    if (key === 'unifiedModels') {
                        return [target]
                    }
                    if (key === 'unifiedModelSlots') {
                        return { textMain: target.id }
                    }
                    return Reflect.get(obj, key, receiver)
                },
            })
            const testRequest = createRequestChatDataMain({
                ...requestDeps,
                getSettings: () => testDb,
                selection: {
                    getCurrentCharacter: () => selection.character(),
                    getCurrentChat: () => ({ message: [], note: '', name: 'test', localLore: [] }),
                },
            })
            const res = await testRequest({
                formated: [{ role: 'user', content: 'Reply with OK.' }],
                bias: {},
                maxTokens: 32,
                useStreaming: false,
                noMultiGen: true,
            }, 'model')
            if (res.type === 'success') {
                return { ok: true, message: `성공: ${String(res.result).slice(0, 120)}` }
            }
            return { ok: false, message: `실패: ${String(res.result).slice(0, 200)}` }
        }
        if (target.kind === 'embedding') {
            const testEnv: EmbeddingEnvironment = {
                ...embeddingEnv,
                getSettings: () => ({
                    hypaModel: 'custom',
                    hypaCustomSettings: {
                        url: resolveUnifiedModelUrl(target),
                        key: resolveUnifiedModelApiKey(getDb(), target),
                        model: target.model,
                    },
                    useFullUrl: true,
                }),
            }
            const proc = new HypaProcesser(testEnv)
            const vecs = await proc.getEmbeds(['test'])
            const dim = vecs[0]?.length ?? 0
            return { ok: dim > 0, message: dim > 0 ? `성공: 임베딩 벡터 ${dim}차원 수신` : '실패: 빈 벡터 응답' }
        }
        return { ok: true, message: `요청 주소 확인: ${resolveUnifiedModelUrl(target)}` }
    }

    return {
        selection,
        http,
        parseCbs,
        tokenizer,
        renderer,
        media,
        tools,
        chatParts,
        sendChat,
        loadLorebookPrompt: lorebookPrompt,
        summarizeHypaV3,
        testUnifiedModel,
        requestChatData,
        requestChatDataMain,
        processScriptFull: (char, data, mode, chatID, cbs) => regexProcessor.processScriptFull(regexCtx, char, data, mode, chatID, cbs),
        getChatBranches: () => getChatBranches(selection.character()),
        async dispose() {
            unsubReloadRegexCache()
        },
    }
}
