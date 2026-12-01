// 채팅 보내기 교차 확인의 이 프로젝트 쪽. src/engine/chat 의 sendChat 에 진짜 영역들을 전부 꽂아 조립한다.
// 조립 방법은 AGENTS.md 의 "연결할 때 지킬 것"을 따른다: 한 번의 처리에 쓰이는 모든 컨텍스트에 같은 "선택된 캐릭터·채팅"을 넣고,
// 캐릭터를 id 로 찾는 함수는 src/domain 의 것 하나를 넘긴다.
// 진짜: CBS, 로어북, 정규식, 토크나이저, 프롬프트, AI 요청(createRequestChatData 와 공급자들), 기억(hypaV3), 트리거, Lua, 인레이, 이미지 생성.
// 가짜(바깥 세계): 전역 fetch(llmCoreNet.ts), 시각·식별자·난수(chatWorld.ts), 알림·입력창, 저장소(메모리), 이미지 그리기.
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Ollama } from 'ollama/dist/browser.mjs'
import { createNodeHttpClient } from '../../src/adapters/http/nodeHttpClient'
import { createWasmoonFactoryProvider } from '../../src/adapters/lua/wasmoonFactory'
import { createLuaLibraryFiles } from '../../src/adapters/lua/luaLibraryFiles'
import { createPrereroller, createSendChat } from '../../src/engine/chat'
import type { SendChatDeps } from '../../src/engine/chat'
import { findCharacterbyId } from '../../src/domain/characterLookup'
import { getCurrentHypaV3Preset } from '../../src/engine/memory/hypav3'
import { extractMessageInlays } from '../../src/engine/inlay/messageInlays'
import { createCbsParser } from '../../src/engine/cbs/parser'
import { calcString } from '../../src/engine/cbs/calc'
import { getChatVar, getGlobalChatVar, setChatVar } from '../../src/engine/cbs/chatVar'
import { risuEscape, risuUnescape } from '../../src/engine/cbs/escape'
import type { CbsContext } from '../../src/engine/cbs/types'
import { loadLoreBookV3Prompt } from '../../src/engine/lorebook/activation'
import { createModelCatalog } from '../../src/engine/llm/catalog/modelCatalog'
import { createAnthropicRequests } from '../../src/engine/llm/request/anthropic'
import { createRequestChatData } from '../../src/engine/llm/request/createRequestChatData'
import { createGoogleRequests } from '../../src/engine/llm/request/google'
import { createOpenAIRequests } from '../../src/engine/llm/request/openai'
import { createLuaRuntime } from '../../src/engine/lua/runtime'
import type { LuaCallEnv } from '../../src/engine/lua/types'
import { createSimilarityIndexFactory } from '../../src/engine/memory/embedding/similarityIndexFactory'
import { hypaMemoryV3 } from '../../src/engine/memory/hypav3'
import { applyChatTemplate } from '../../src/engine/prompt/chatTemplate'
import { parseChatML } from '../../src/engine/prompt/chatML'
import { exampleMessage } from '../../src/engine/prompt/exampleMessages'
import { getAuthorNoteDefaultText } from '../../src/engine/prompt/authorNote'
import { extractJSON, getGeneralJSONSchema, getOpenAIJSONSchema } from '../../src/engine/prompt/jsonSchema'
import { getGenerationModelString } from '../../src/engine/prompt/modelString'
import { NovelAIBadWordIds, stringlizeNAIChat } from '../../src/engine/prompt/nai'
import { OobaParams } from '../../src/engine/prompt/oobaParams'
import { getStopStrings, stringlizeAINChat, unstringlizeAIN, unstringlizeChat } from '../../src/engine/prompt/stringlize'
import { createRegexScriptProcessor } from '../../src/engine/regex/scripts'
import type { RegexScriptContext } from '../../src/engine/regex/types'
import { createTriggerRunner } from '../../src/engine/trigger/runTrigger'
import type { TriggerContext } from '../../src/engine/trigger/types'
import { supportsInlayImage } from '../../src/engine/inlay/supportsInlayImage'
import { runInlayScreen } from '../../src/engine/inlay/inlayScreen'
import { createInlayStore } from '../../src/engine/inlay/inlayStore'
import { createImageGeneration } from '../../src/engine/imagegen'
import { checkPersonaBinded, getPersonaPrompt, getUserIcon, getUserName } from '../../src/domain/userName'
import { createModuleSelector } from '../../src/domain/moduleSelection'
import { collectModuleAssets, collectModuleLorebooks, collectModuleRegexScripts, collectModuleToggles } from '../../src/domain/moduleCollect'
import { collectModuleTriggers } from '../../src/engine/trigger/moduleTriggers'
import { createTTS } from '../../src/engine/tts'
import { languageFor } from '../../src/shared/lang'
import { memoryBlobStore } from '../../src/engine/memory/embedding/embedding.testkit'
import { parityIds } from './ids'
import { installNet, PARITY_CLIENT_IP } from './llmCoreNet'
import { prepareOriginalDb } from './originalDb'
import { createProjectTokenizer } from './tokenizerProject'
import { tokenizerFileFetch } from './chatOriginal'
import { makeProjectImageProcessor } from './imageFake'
import { withoutBrowserGlobals } from './luaUi'
import { changeLog, CHAT_FIXED_NOW, fixWorld, makeAbort, makeDialogFake, makeProjectAudioPlayer, plain, quietly, settleWait, wrapResponders } from './chatWorld'
import type { AudioEvent } from './chatWorld'
import type { ChatOutcome, ChatScenario } from './chatWorld'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

function makeStore<T>(value: T, onSet?: (v: T) => void) {
  const s = {
    value,
    get: () => s.value,
    set: (v: T) => {
      s.value = v
      onSet?.(v)
    },
  }
  return s
}

// 원본이 reloadKeys 를 올리는 자리마다 이 프로젝트가 데이터베이스 바뀜 알림을 부른 횟수(원본 교차 확인용으로만 더한 필드)
export type ProjectChatOutcome = ChatOutcome & { databaseChangedCalls: number }

export async function runProjectChat(sc: ChatScenario): Promise<ProjectChatOutcome> {
  let databaseChangedCalls = 0
  // 같은 시작 DB: 원본이 setDatabase 로 기본값을 채운 결과의 복사본
  const startDb: any = JSON.parse(JSON.stringify(await prepareOriginalDb({ ...structuredClone(sc.db), aiModel: sc.model })))
  const db = startDb
  const { controller, signal } = makeAbort(sc)
  const restoreWorld = fixWorld(CHAT_FIXED_NOW)
  const dialogFake = makeDialogFake(sc.answers ?? [])
  const dialog = dialogFake.dialog

  const stageLog = changeLog<number>(0)
  const doingLog = changeLog<boolean>(sc.startDoing ?? false)
  const stores = {
    doingChat: makeStore(sc.startDoing ?? false, (v) => doingLog.push(v)),
    chatProcessStage: makeStore(0, (v) => stageLog.push(v)),
    selectedCharID: makeStore<number>(sc.db.selectedCharID ?? 0),
    CharEmotion: makeStore<Record<string, [string, string, number][]>>({}),
    previewFormated: makeStore<any[]>([]),
    previewBody: makeStore<string>(''),
  }

  const random = { random: () => Math.random() }
  const clock = { now: () => Date.now() }
  const ids = { uuid: () => parityIds.next() }
  const clientInfo = { screenWidth: 1280, screenHeight: 720, language: new Intl.DateTimeFormat().resolvedOptions().locale, timeZone: 'UTC' }
  const logger = { debug() {}, info() {}, warn() {}, error() {} } as any
  const language = languageFor('en')
  const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
  const screen = { reloadGui() {}, reloadChatAt() {} }

  const catalog = createModelCatalog({
    getSettings: () => db,
    getPluginModels: () => (sc.pluginModels ?? []).map((m) => structuredClone(m)),
    fetchModelList: () => {
      throw new Error('no network')
    },
  })
  const http = createNodeHttpClient({
    getSettings: () => ({ usePlainFetch: db.usePlainFetch }),
    forwardedFor: PARITY_CLIENT_IP,
    bodyInterceptors: () => [],
    logger,
  })
  // 지금 선택된 캐릭터·채팅·페르소나는 모든 곳에서 같은 것을 읽는다(AGENTS.md 연결할 때 지킬 것).
  const sel = () => stores.selectedCharID.get()
  const persona = () => checkPersonaBinded(db, sel())
  const userName = () => getUserName(db, sel())
  const personaPrompt = () => getPersonaPrompt(db, sel())
  const userIcon = () => getUserIcon(db, sel())
  // 모듈 고르기는 한 번의 채팅 처리에 하나만 만든다(원본의 모듈 전역 lastModules 가 이 객체 안에 있다).
  const moduleSelector = createModuleSelector()
  const getModules = () => {
    const character: any = db.characters[sel()]
    const currentChat = character?.chats?.[character.chatPage]
    return moduleSelector.getModules({ db, character, currentChat, persona: persona() })
  }
  const findCharacterById = (id: string) => findCharacterbyId(db, id, () => parityIds.next())

  const cbsCtx: CbsContext = {
    db,
    selectedCharID: stores.selectedCharID.get(),
    clock,
    random,
    clientInfo,
    get currentTriggerId() {
      return triggerIdBox.value
    },
    appVer: '2026.10.295',
    getUserName: userName,
    getPersonaPrompt: personaPrompt,
    getModules,
    getModuleLorebooks: () => collectModuleLorebooks(getModules()),
    getModelInfo: (m: string) => catalog.getModelInfo(m) as any,
    findCharacterById,
  } as CbsContext
  const triggerIdBox = { value: null as string | null }
  const parseCbs = createCbsParser(cbsCtx).risuChatParser
  const varCtx = { db, selectedCharID: stores.selectedCharID.get() }

  const tokenizer = createProjectTokenizer(db, { pluginOptions: new Map(), parse: parseCbs })
  const strCtx = () => ({ userName: userName(), db })
  const chatTemplate = (messages: any[]) => applyChatTemplate({ db, currentCharName: db.characters[stores.selectedCharID.get()]?.name ?? '', userName: userName() }, messages)
  const toolRuntime = {
    callTool: async () => {
      throw new Error('이 비교에서 부르지 않는 도구 호출')
    },
    encodeToolCall: async () => {
      throw new Error('이 비교에서 부르지 않는 도구 호출')
    },
    decodeToolCall: async () => undefined,
  } as any
  const unused = (n: string) => async () => {
    throw new Error('이 비교에서 부르지 않는 함수: ' + n)
  }

  const openai = createOpenAIRequests({
    getSettings: () => db,
    http,
    fetchLog: { addFetchLog: () => 0 },
    userDialog: dialog,
    messages: { httpError: (language as any).errors.httpError },
    tokenizeNum: tokenizer.tokenizeNum,
    strongBan: tokenizer.strongBan,
    getFreeOpenRouterModels: unused('getFreeOpenRouterModels') as any,
    applyChatTemplate: chatTemplate as any,
    supportsInlayImage: () => supportsInlayImage({ getSettings: () => db, getModelInfo: (m: string) => catalog.getModelInfo(m) as any }),
    getOpenAIJSONSchema: (schema?: string) => getOpenAIJSONSchema({ chatParser: parseCbs, db }, schema),
    extractJSON: (data: string, format: string) => extractJSON({ chatParser: parseCbs }, data, format),
    tools: toolRuntime,
  } as any)
  const inlayBlobs = memoryBlobStore()
  const imageProcessor = makeProjectImageProcessor({ compression: false, canvasInstalled: false }) as any
  const inlayStore = createInlayStore({ blobs: inlayBlobs, ids, image: imageProcessor })
  const google = createGoogleRequests({
    getDatabase: () => db,
    setDatabase: (d: any) => {
      Object.assign(db, d)
    },
    http,
    userDialog: dialog,
    fetchLog: { addFetchLog: () => 0 },
    bodyInterceptors: () => [],
    clock,
    ids,
    subtle: (globalThis as any).crypto.subtle,
    inlay: { writeInlayImage: inlayStore.writeInlayImage, setInlayAsset: inlayStore.setInlayAsset, saveInlayedSignature: inlayStore.saveInlayedSignature },
    tools: toolRuntime,
    getGeneralJSONSchema: (schema: any, excludes: any) => getGeneralJSONSchema({ chatParser: parseCbs, db }, schema, excludes),
    extractJSON: (data: string, format: string) => extractJSON({ chatParser: parseCbs }, data, format),
  } as any)
  const anthropic = createAnthropicRequests({
    getSettings: () => db,
    http,
    fetchLog: { addFetchLog: () => 0 },
    clock,
    ids,
    sleep,
    language: () => clientInfo.language,
    tools: toolRuntime,
    extractJSON: (data: string, format: string) => extractJSON({ chatParser: parseCbs }, data, format),
    registerClaudeObserver: () => undefined,
  } as any)

  const requestChatData = createRequestChatData({
    getSettings: () => db,
    selection: {
      getCurrentCharacter: () => db.characters[stores.selectedCharID.get()],
      getCurrentChat: () => {
        const c = db.characters[stores.selectedCharID.get()]
        return c?.chats?.[c.chatPage]
      },
    },
    http,
    external: {
      fetch: (input: string, init?: RequestInit) => (globalThis as any).fetch(input, init),
      openWebSocket: () => {
        throw new Error('이 비교에서 쓰지 않는 웹소켓')
      },
      createOllamaClient: (o: any) => new Ollama(o) as any,
    },
    providers: {
      requestOpenAI: openai.requestOpenAI,
      requestOpenAILegacyInstruct: openai.requestOpenAILegacyInstruct,
      requestOpenAIResponseAPI: openai.requestOpenAIResponseAPI,
      requestClaude: anthropic.requestClaude,
      requestGoogleCloudVertex: google.requestGoogleCloudVertex,
    },
    plugins: {
      replacersBeforeRequest: () => [],
      replacersAfterRequest: () => [],
      getProvider: (name: string) => providerMap[name],
      pluginProcess: async () => ({ success: false, content: (language as any).pluginProviderNotFound }),
    },
    prompt: {
      getStopStrings: (suggesting?: boolean) => getStopStrings(strCtx(), suggesting),
      unstringlizeChat: (text: string, formated: any, char?: string) => unstringlizeChat(strCtx(), text, formated, char),
      stringlizeAINChat: (formated: any, char: string, continued: boolean) => stringlizeAINChat(strCtx(), formated, char, continued),
      unstringlizeAIN: (data: string, formated: any, char?: string) => unstringlizeAIN(strCtx(), data, formated, char),
      stringlizeNAIChat: (formated: any, char: string, continued: boolean) => stringlizeNAIChat(strCtx(), formated, char, continued),
      applyChatTemplate: chatTemplate as any,
      oobaParams: OobaParams,
      novelAIBadWordIds: NovelAIBadWordIds,
    },
    getModelInfo: (id: any) => catalog.getModelInfo(id),
    getTools: async () => [],
    runTrigger: (char: any, mode: any, arg: any) => triggerRunner.runTrigger(char, mode, arg),
    tokenizeNum: tokenizer.tokenizeNum,
    risuChatParser: parseCbs,
    risuEscape,
    risuUnescape,
    sleep,
    messages: { unknownModel: (language as any).errors.unknownModel, httpError: (language as any).errors.httpError },
  } as any)

  // 기억·유사도 검색이 쓰는 임베딩 환경(바깥 서버는 가짜 임베딩 서버)
  const embeddingEnv = {
    http,
    blobStore: memoryBlobStore(),
    clock,
    getSettings: () => ({ hypaModel: db.hypaModel, hypaCustomSettings: db.hypaCustomSettings, supaMemoryKey: db.supaMemoryKey, voyageApiKey: db.voyageApiKey }),
  }
  const similarity = createSimilarityIndexFactory(embeddingEnv)

  // 이미지 생성과 TTS
  const imageGen = createImageGeneration(
    {
      db,
      dialog,
      http,
      plainFetch: unused('plainFetch') as any,
      clock,
      random,
      sleep,
      charEmotion: {
        set: (chaId: string, emotions: [string, string, number][]) => {
          stores.CharEmotion.set({ ...stores.CharEmotion.get(), [chaId]: emotions })
        },
      },
      readImage: async () => new Uint8Array(),
      image: imageProcessor,
      hubUrl: 'https://realm.risuai.net',
    } as any,
    requestChatData,
  )
  // 읽어 주기(TTS): 진짜 src/engine/tts. 바깥은 가짜 소리 장치(chatWorld.ts)와 가짜 네트워크뿐이다.
  const audioEvents: AudioEvent[] = []
  const tts = createTTS({
    db,
    getCurrentCharacter: () => db.characters[sel()] as any,
    dialog: { alertError: (m) => dialog.alertError(m) },
    http,
    plainFetch: (url, init) => (globalThis as any).fetch(url, init),
    player: makeProjectAudioPlayer(audioEvents),
    getLanguage: () => language,
    translator: { translateVox: async (t: string) => t, runTranslator: async (t: string) => t },
    loadAsset: async () => null,
    sleep,
  })
  const sayTTS = tts.sayTTS as any
  const pluginLog: unknown[] = []
  const providerMap = sc.providers?.(pluginLog) ?? {}
  const chatOutputListener = sc.chatOutputListener?.(pluginLog)
  const notifications: { title: string; body: string | undefined }[] = []

  // 트리거와 Lua
  let luaRuntime: ReturnType<typeof createLuaRuntime> | undefined
  let sendChatFn: ReturnType<typeof createSendChat> | undefined
  const lorebookPrompt = async () => {
    const char: any = db.characters[stores.selectedCharID.get()]
    const chat = char.chats[char.chatPage]
    return loadLoreBookV3Prompt({
      character: char,
      chat,
      db: { loreBookDepth: db.loreBookDepth, loreBookToken: db.loreBookToken, username: db.username },
      moduleLorebooks: collectModuleLorebooks(getModules()),
      findCharacterById,
      parseCbs,
      tokenize: tokenizer.tokenize,
      getChatVar: (k) => getChatVar(varCtx, k),
      setChatVar: (k, v) => setChatVar(varCtx, k, v),
      random,
      clientInfo,
    })
  }
  const luaEnv: LuaCallEnv = {
    db,
    selectedCharID: stores.selectedCharID.get(),
    dialog,
    http: { fetchNative: async () => ({ status: 200, text: async () => '' }) as unknown as Response },
    parseCbs,
    tokenize: tokenizer.tokenize,
    defaultGetVar: (k) => getChatVar(varCtx, k),
    defaultSetVar: (k, v) => setChatVar(varCtx, k, v),
    getGlobalChatVar: (k) => getGlobalChatVar(varCtx, k),
    getUserName: userName,
    getUserIcon: userIcon,
    getPersonaPrompt: personaPrompt,
    getModuleTriggers: () => collectModuleTriggers(getModules()),
    getModuleLorebooks: () => collectModuleLorebooks(getModules()),
    loadLorebookPrompt: lorebookPrompt as any,
    requestChatData,
    generateAIImage: imageGen.generateAIImage,
    inlays: { writeFromSource: inlayStore.writeInlayImageFromSrc, writeFromBytes: inlayStore.writeInlayImage, get: inlayStore.getInlayAsset },
    readImage: async () => new Uint8Array(),
    createSimilarityIndex: similarity,
    screen,
    onMutated: () => undefined,
  }
  const getLuaRuntime = () =>
    (luaRuntime ??= createLuaRuntime({
      factories: createWasmoonFactoryProvider(),
      libraries: createLuaLibraryFiles(path.join(root, 'resources', 'lua')),
      ids,
      clock,
      logger,
      sleep,
    }))

  const triggerCtx: TriggerContext = {
    db,
    getSelectedCharIndex: () => stores.selectedCharID.get(),
    getModules,
    parseCbs,
    tokenize: tokenizer.tokenize,
    parseChatML: (text) => parseChatML({ chatParser: parseCbs }, text),
    calcString: (text) => calcString({ getChatVar: (k) => getChatVar(varCtx, k), getGlobalChatVar: (k) => getGlobalChatVar(varCtx, k) }, text),
    requestChatData,
    generateAIImage: imageGen.generateAIImage,
    writeInlayImage: inlayStore.writeInlayImageFromSrc,
    createSimilarityIndex: similarity,
    runLua: (code, arg) => getLuaRuntime().runScripted(code, arg, luaEnv),
    speak: async (char, text) => sayTTS(char, text),
    sendChat: async (n) => sendChatFn!(n),
    loadLorebookPrompt: lorebookPrompt as any,
    dialog,
    screen,
    triggerId: { get: () => triggerIdBox.value, set: (id: string | null) => void (triggerIdBox.value = id) },
    commitDatabase: () => {},
    random,
    clientInfo,
    logger,
    sleep,
  }
  const triggerRunner = createTriggerRunner(triggerCtx)

  // 정규식
  const regexProcessor = createRegexScriptProcessor()
  const emotionStoreView = { get: () => stores.CharEmotion.get(), set: (v: any) => stores.CharEmotion.set(v) }
  const regexCtx: RegexScriptContext = {
    get database() {
      return { presetRegex: db.presetRegex, dynamicAssets: db.dynamicAssets, dynamicAssetsEditDisplay: db.dynamicAssetsEditDisplay }
    },
    get currentCharacter() {
      return db.characters[stores.selectedCharID.get()]
    },
    get currentChat() {
      const c = db.characters[stores.selectedCharID.get()]
      return c.chats[c.chatPage]
    },
    getModuleRegexScripts: () => collectModuleRegexScripts(getModules()),
    getModuleAssets: () => collectModuleAssets(getModules()),
    emotions: emotionStoreView as any,
    overwriteMessageData: (chatID, data) => {
      const c = db.characters[stores.selectedCharID.get()]
      c.chats[c.chatPage].message[chatID].data = data
    },
    clock,
    logger,
    parseCbs,
    runLuaEditTrigger: (char, mode, content, meta) => getLuaRuntime().runLuaEditTrigger(char, mode, content, meta, luaEnv),
    runDisplayTrigger: (char, arg) => triggerRunner.runTrigger(char, 'display', arg as any),
    getScriptHandlers: () => [],
    createSimilarityIndex: similarity,
  }

  // 기억
  const parseChatMLFn = (data: string) => parseChatML({ chatParser: parseCbs }, data)
  const memory = {
    hypaMemoryV3: (async (chats, currentTokens, maxContextTokens, room, _char, chatTokenizer) =>
      hypaMemoryV3(
        { getDb: () => db, embedding: embeddingEnv, requestChatData, parseChatML: parseChatMLFn, random, clock, setProgress: () => undefined },
        chats, currentTokens, maxContextTokens, room, chatTokenizer,
      )) as SendChatDeps['hypaMemoryV3'],
  }

  const deps: SendChatDeps = {
    db,
    stores: stores as any,
    dialog,
    language,
    clock,
    ids,
    random,
    clientInfo,
    logger,
    timers: { setTimer: (fn, ms) => setTimeout(fn, ms), clearTimer: (h) => clearTimeout(h as any) },
    notifyDatabaseChanged: () => {
      databaseChangedCalls++
    },
    prereroller: createPrereroller(),
    pluginChat: { chatOutputListeners: () => (chatOutputListener ? [chatOutputListener] : []) },

    findCharacterbyId: findCharacterById,
    parseCbs,
    getUserName: userName,
    getAuthorNoteDefaultText: () => getAuthorNoteDefaultText(db),
    getPersonaPrompt: personaPrompt,
    getModuleToggles: () => collectModuleToggles(getModules()),
    getModuleAssets: () => collectModuleAssets(getModules()),
    getModelInfo: (id) => catalog.getModelInfo((id ?? db.aiModel) as string) as any,
    getGenerationModelString: (name) => getGenerationModelString(db, name),
    exampleMessage: (char, name) => exampleMessage({ chatParser: parseCbs, client: clientInfo }, char, name),
    parseChatML: parseChatMLFn,
    loadLoreBookV3Prompt: lorebookPrompt as any,
    processScript: (char, data, mode, cbs) => regexProcessor.processScript(regexCtx, char, data, mode, cbs),
    processScriptFull: (char, data, mode, chatID, cbs) => regexProcessor.processScriptFull(regexCtx, char, data, mode, chatID, cbs),
    runTrigger: (char, mode, arg) => triggerRunner.runTrigger(char, mode, arg),
    runLuaEditTrigger: ((char: any, mode: string, content: any, meta?: object) => getLuaRuntime().runLuaEditTrigger(char, mode, content, meta, luaEnv)) as any,

    tokenize: tokenizer.tokenize,
    tokenizeNum: tokenizer.tokenizeNum,
    createChatTokenizer: tokenizer.createChatTokenizer,
    requestChatData,
    ...memory,
    createSimilarityIndex: similarity,
    createScoredSimilarityIndex: (async (candidates: string[]) => {
      const { HypaProcesser } = await import('../../src/engine/memory/embedding/hypaProcesser')
      const processer = new HypaProcesser(embeddingEnv)
      await processer.addText(candidates)
      return { similaritySearchScored: (query: string) => processer.similaritySearchScored(query) }
    }) as any,
    getInlayAsset: inlayStore.getInlayAsset,
    extractMessageInlays,
    showNotification: async (title, body) => {
      notifications.push({ title, body })
    },
    runInlayScreen: (char, data) => runInlayScreen({ generateAIImage: imageGen.generateAIImage, writeInlayImageFromSrc: inlayStore.writeInlayImageFromSrc }, char, data),
    readImage: async (p: string) => (sc.assetFiles ? sc.assetFiles[p] : new Uint8Array()) as Uint8Array,
    sayTTS,
    stableDiff: imageGen.stableDiff,
  }
  sendChatFn = createSendChat(deps)
  // wasmoon 이 happy-dom 의 document 로 경로를 만들다 실패하므로 첫 팩토리를 만드는 동안만 숨기고 예열한다(원본 쪽과 같다). 예열할 때의 fetch 는 setup 의 가짜(wasm 파일을 프로젝트 루트에서 준다)다.
  if (JSON.stringify(sc.db).includes('triggerlua')) {
    await withoutBrowserGlobals(async () => {
      await getLuaRuntime().runScripted('x=1', { mode: 'parity_warmup' }, luaEnv)
    })
  }
  parityIds.reset()
  const net = installNet(wrapResponders(sc, controller), tokenizerFileFetch)
  for (const [id, asset] of Object.entries(sc.inlays ?? {})) await inlayStore.setInlayAsset(id, structuredClone(asset))
  void getCurrentHypaV3Preset

  const out: ProjectChatOutcome = {
    databaseChangedCalls: 0,
    requests: net.requests,
    stages: stageLog.values,
    doing: doingLog.values,
    dialog: dialogFake.calls,
    db: {},
    previewFormated: undefined,
    previewBody: undefined,
    emotion: undefined,
    leftoverAnswers: 0,
    pluginLog,
    notifications,
    audio: audioEvents,
  }
  try {
    await quietly(async () => {
      try {
        out.result = await sendChatFn!(sc.index ?? -1, { ...(sc.arg ?? {}), signal })
      } catch (e) {
        out.thrown = String(e)
        out.thrownStack = (e as any)?.stack
      }
      await settleWait(sc)
    })
  } finally {
    restoreWorld()
    net.restore()
  }
  out.db = plain(sc.watchDb ? Object.fromEntries(sc.watchDb.map((k) => [k, db[k] ?? null])) : db)
  out.previewFormated = sc.arg?.preview ? plain(stores.previewFormated.get()) : undefined
  out.previewBody = sc.arg?.previewPrompt ? stores.previewBody.get() : undefined
  out.emotion = plain(stores.CharEmotion.get())
  out.leftoverAnswers = dialogFake.leftover()
  out.databaseChangedCalls = databaseChangedCalls
  return out
}
