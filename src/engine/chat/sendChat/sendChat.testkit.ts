// 테스트 전용. 제품 코드에서 가져오지 않는다.
// sendChat 단위 테스트용 가짜 deps. 바깥 호출은 기록만 하고, 값을 돌려주는 것은 테스트가 고를 수 있게 둔다.
import type { Chat, Message, OpenAIChat } from '../../../domain/chat'
import type { character, groupChat } from '../../../domain/character'
import type { Database } from '../../../domain/database'
import type { Store } from '../../../ports/store'
import { languageFor } from '../../../shared/lang'
import type { requestDataResponse } from '../../contracts/llmRequest'
import type { LoreBookPromptActive } from '../../contracts/lorebook'
import type { ChatTokenizer } from '../../contracts/tokenizer'
import { createPrereroller } from '../prereroll'
import type { CharEmotionState, SendChatDeps, SendChatStores } from './deps'

export function makeStore<T>(value: T): Store<T> & { value: T } {
    const s = {
        value,
        get() { return s.value },
        set(v: T) { s.value = v },
    }
    return s
}

export function makeChat(overrides: Partial<Chat> = {}): Chat {
    return { message: [], note: '', name: 'chat', localLore: [], fmIndex: -1, ...overrides }
}

export function makeMessage(overrides: Partial<Message> = {}): Message {
    return { role: 'user', data: 'hello', ...overrides }
}

export function makeCharacter(overrides: Partial<character> = {}): character {
    return {
        type: 'character',
        name: 'Alice',
        chaId: 'cha-alice',
        desc: '',
        personality: '',
        scenario: '',
        firstMessage: '',
        alternateGreetings: [],
        bias: [],
        exampleMessage: '',
        systemPrompt: '',
        replaceGlobalNote: '',
        chats: [makeChat()],
        chatPage: 0,
        utilityBot: false,
        emotionImages: [],
        viewScreen: 'none',
        ...overrides,
    } as unknown as character
}

export function makeGroup(overrides: Partial<groupChat> = {}): groupChat {
    return {
        type: 'group',
        name: 'Group',
        chaId: 'cha-group',
        chats: [makeChat()],
        chatPage: 0,
        characters: [],
        characterTalks: [],
        characterActive: [],
        orderByOrder: true,
        ...overrides,
    } as unknown as groupChat
}

export function makeDb(overrides: Record<string, unknown> = {}): Database {
    return {
        statics: { messages: 0 },
        characters: [makeCharacter()],
        aiModel: 'gpt-4',
        maxContext: 4000,
        maxResponse: 300,
        bias: [],
        botPresets: [],
        botPresetsId: 0,
        presetChain: '',
        promptInfoInsideChat: false,
        promptTextInfoInsideChat: false,
        customPromptTemplateToggle: '',
        globalChatVariables: {},
        promptTemplate: undefined,
        formatingOrder: ['main', 'description', 'personaPrompt', 'chats', 'lastChat', 'jailbreak', 'lorebook', 'globalNote', 'authorNote'],
        promptSettings: { assistantPrefill: '', postEndInnerFormat: '', sendChatAsSystem: false, sendName: false, utilOverride: false },
        mainPrompt: 'MAIN',
        jailbreak: 'JB',
        globalNote: 'GN',
        additionalPrompt: '',
        promptPreprocess: false,
        jailbreakToggle: false,
        descriptionPrefix: '',
        chainOfThought: false,
        personaPrompt: '',
        inlayErrorResponse: false,
        ...overrides,
    } as unknown as Database
}

export interface SendChatTestCalls {
    // [이름, 인자들] 순서대로 쌓인다
    log: [string, ...unknown[]][]
    // parseCbs 에 들어온 글
    parsed: string[]
    // createChatTokenizer 에 들어온 인자
    tokenizers: [number, string][]
    // notifyDatabaseChanged 를 부른 횟수
    databaseChanged: number
}

export interface MakeDepsInit {
    db?: Database
    // 원본 exampleMessage 등은 쓰지 않는 단계라 기본값으로 둔다
    selectedCharID?: number
    now?: number
    uuids?: string[]
    randoms?: number[]
    lore?: LoreBookPromptActive[]
}

export function makeTestSendChatDeps(init: MakeDepsInit = {}, overrides: Partial<SendChatDeps> = {}) {
    const calls: SendChatTestCalls = { log: [], parsed: [], tokenizers: [], databaseChanged: 0 }
    const record = (name: string, ...args: unknown[]) => { calls.log.push([name, ...args]) }
    const db = init.db ?? makeDb()
    const clock = { value: init.now ?? 1000 }
    const uuids = [...(init.uuids ?? [])]
    let uuidCount = 0
    const randoms = [...(init.randoms ?? [])]
    const stores = {
        doingChat: makeStore(false),
        chatProcessStage: makeStore(-1),
        selectedCharID: makeStore(init.selectedCharID ?? 0),
        CharEmotion: makeStore<CharEmotionState>({}),
        previewFormated: makeStore([] as OpenAIChat[]),
        previewBody: makeStore(''),
    }
    const deps: SendChatDeps = {
        db,
        stores,
        dialog: {
            alertError: (msg: unknown) => record('alertError', msg),
            alertToast: (msg: unknown) => record('alertToast', msg),
        } as unknown as SendChatDeps['dialog'],
        language: languageFor('en'),
        clock: { now: () => clock.value },
        ids: { uuid: () => uuids.shift() ?? `uuid-${++uuidCount}` },
        random: { random: () => randoms.shift() ?? 0 },
        clientInfo: { screenWidth: 1000, screenHeight: 800, language: 'en-US', timeZone: 'UTC' },
        logger: { debug: () => {}, info: () => {}, warn: () => {}, error: (...a) => record('logError', ...a) },
        timers: { setTimer: () => 0, clearTimer: () => {} },
        prereroller: createPrereroller(),
        pluginChat: { chatOutputListeners: () => [] },

        findCharacterbyId: (id) => {
            const found = db.characters.find((c) => c.chaId === id)
            return (found as character | undefined) ?? ({ name: 'Unknown Character' } as unknown as character)
        },
        parseCbs: (text) => {
            calls.parsed.push(text)
            return text
        },
        getUserName: () => 'User',
        getAuthorNoteDefaultText: () => '',
        getPersonaPrompt: () => '',
        getModuleToggles: () => '',
        getModuleAssets: () => [],
        getModelInfo: () => ({ flags: [] }),
        getGenerationModelString: (name) => `model:${name ?? db.aiModel}`,
        exampleMessage: () => [],
        parseChatML: () => null,
        loadLoreBookV3Prompt: async () => ({ actives: init.lore ?? [], matchLog: [] }),
        processScript: async (_char, data) => data,
        processScriptFull: async (_char, data) => ({ data, emoChanged: false }),
        runTrigger: async () => null,
        runLuaEditTrigger: async (_char, _mode, content) => content,
        tokenize: async (text) => text.length,
        tokenizeNum: async () => [],
        createChatTokenizer: (additional, useName) => {
            calls.tokenizers.push([additional, useName])
            return { tokenizeChat: async (c) => c.content.length + additional, tokenizeChats: async () => 0, tokenizeMultiModal: () => 0 } as ChatTokenizer
        },
        requestChatData: async () => { throw new Error('테스트에서 부르지 않는 함수: requestChatData') },
        hypaMemoryV3: async () => { throw new Error('테스트에서 부르지 않는 함수: hypaMemoryV3') },
        createSimilarityIndex: async (candidates) => {
            record('createSimilarityIndex', candidates)
            return { similaritySearch: async (query) => { record('similaritySearch', query); return [...candidates].reverse() } }
        },
        createScoredSimilarityIndex: async () => { throw new Error('테스트에서 부르지 않는 함수: createScoredSimilarityIndex') },
        getInlayAsset: async () => null,
        runInlayScreen: (_char, data) => ({ text: data }),
        // 실제 구현(src/engine/inlay/messageInlays.ts)은 engine 하위 폴더끼리 가져다 쓸 수 없어 여기서 쓰지 않는다. 인레이 표식이 없으면 그대로 돌려주고 있으면 던진다.
        extractMessageInlays: async (_inlayDeps, _role, chat) => {
            if (/{{(inlay|inlayed|inlayeddata)::(.+?)}}/.test(chat)) throw new Error('테스트에서 부르지 않는 기능: 인레이 처리')
            return { formatedChat: chat, multimodal: [] }
        },
        showNotification: async (title, body) => record('showNotification', title, body),
        readImage: async () => new Uint8Array(),
        sayTTS: async () => {},
        stableDiff: async () => false,
        notifyDatabaseChanged: () => { calls.databaseChanged++ },
        ...overrides,
    }
    return { deps, calls, stores, clock }
}

export function makeLoreActive(overrides: Partial<LoreBookPromptActive> = {}): LoreBookPromptActive {
    return {
        depth: 0,
        pos: '',
        prompt: 'lore',
        role: 'system',
        order: 0,
        tokens: 0,
        priority: 0,
        source: '',
        inject: null,
        ...overrides,
    }
}

// ── 요청과 마무리 단계 시험용 ──

// 스트리밍 응답. 조각을 차례로 내보내고 끝낸다.
export function streamOf(chunks: Record<string, string>[]): ReadableStream<Record<string, string>> {
    let i = 0
    return new ReadableStream<Record<string, string>>({
        pull(controller) {
            if (i < chunks.length) {
                controller.enqueue(chunks[i++])
            } else {
                controller.close()
            }
        },
    })
}

// 조각 하나를 내보낸 뒤 더 오지 않고 기다리는 스트리밍 응답(중단 시험용). 취소되면 닫는다.
export function stallingStream(first: Record<string, string>): ReadableStream<Record<string, string>> {
    return new ReadableStream<Record<string, string>>({
        start(controller) {
            controller.enqueue(first)
        },
        pull() {
            return new Promise<void>(() => {})
        },
    })
}

// 시험이 직접 조각을 넣고 닫는 스트리밍 응답. ctl 로 enqueue·close 를 부른다.
export function controlledStream() {
    let ctl!: ReadableStreamDefaultController<Record<string, string>>
    const stream = new ReadableStream<Record<string, string>>({ start(c) { ctl = c } })
    return { stream, ctl }
}

export interface RecordedRequest {
    arg: Parameters<SendChatDeps['requestChatData']>[0]
    model: Parameters<SendChatDeps['requestChatData']>[1]
    signal: AbortSignal | null | undefined
}

// requestChatData 대용. 부를 때마다 인자를 기록하고, 응답 목록을 순서대로 돌려준다. 목록이 모자라면 던진다.
export function makeRequestRecorder(responses: (requestDataResponse | ((call: RecordedRequest) => requestDataResponse | Promise<requestDataResponse>))[]) {
    const calls: RecordedRequest[] = []
    const queue = [...responses]
    const fn: SendChatDeps['requestChatData'] = async (arg, model, signal) => {
        const call = { arg, model, signal }
        calls.push(call)
        const next = queue.shift()
        if (next === undefined) throw new Error('테스트가 준비하지 않은 requestChatData 호출')
        return typeof next === 'function' ? await next(call) : next
    }
    return { fn, calls }
}

// 캐릭터 방 하나(채팅 하나)를 만들고, 요청 응답을 순서대로 주는 가짜 deps 를 묶는다. 단계 표시(chatProcessStage)에 들어간 값도 기록한다.
export interface SetupOptions {
    messages?: Message[]
    char?: Partial<character>
    db?: Record<string, unknown>
    responses: Parameters<typeof makeRequestRecorder>[0]
    deps?: Partial<SendChatDeps>
}

export function setupSingleRoom(opts: SetupOptions) {
    const char = makeCharacter({
        reloadKeys: 0,
        chats: [makeChat({ message: opts.messages ?? [makeMessage({ role: 'user', data: 'hi' })] })],
        ...opts.char,
    })
    const db = makeDb({ characters: [char], ...opts.db })
    const recorder = makeRequestRecorder(opts.responses)
    const made = makeTestSendChatDeps({ db }, { requestChatData: recorder.fn, ...opts.deps })
    const stages: number[] = []
    const originalSet = made.stores.chatProcessStage.set
    made.stores.chatProcessStage.set = (v: number) => { stages.push(v); originalSet(v) }
    return { ...made, db, char, requests: recorder.calls, stages, messages: () => char.chats[0].message }
}

