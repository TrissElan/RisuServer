// 테스트 전용. 제품 코드에서 가져오지 않는다.
// 트리거 단위 테스트용 가짜 TriggerContext. 바깥 호출은 기록만 하고, dialog 는 미리 넣은 답 대기열을 쓴다.
import type { Chat } from '../../domain/chat'
import type { character } from '../../domain/character'
import type { TriggerMode, TriggerRunArg } from '../contracts/trigger'
import type { triggerEffect } from '../../domain/script'
import { createStoreViews } from './dbWrite'
import { runTrigger } from './runTrigger'
import type { TriggerRunState } from './runState'
import type { TriggerContext, TriggerDatabase } from './types'
import { createTriggerVariables } from './variables'

export interface TestCalls {
    // [이름, 인자들] 순서대로 쌓인다.
    log: [string, ...unknown[]][]
    // 바깥에 알린 글자(normal, error, markdown)
    messages: { kind: 'normal' | 'error' | 'markdown'; msg: string }[]
    // input, select 에 줄 답. 앞에서부터 하나씩 꺼낸다.
    answers: string[]
    // setCurrentCharacter 자리에서 쓰는 선택 번호
    selected: { index: number }
    // 트리거 id 저장소의 현재 값
    triggerIdValue: { value: string | null }
    // commitDatabase 호출 횟수
    commits: { count: number }
    // 화면 갱신 호출 횟수
    reloadGuiCount: { count: number }
    // parseCbs 호출 글자 기록
    parsed: string[]
}

export function makeChat(overrides: Partial<Chat> = {}): Chat {
    return {
        message: [],
        note: '',
        name: 'chat',
        localLore: [],
        ...overrides,
    }
}

export function makeCharacter(overrides: Partial<character> = {}): character {
    return {
        type: 'character',
        name: 'char',
        chats: [makeChat()],
        chatPage: 0,
        triggerscript: [],
        ...overrides,
    } as unknown as character
}

export function makeTestTriggerContext(overrides: Partial<TriggerContext> = {}, init: { db?: Partial<TriggerDatabase>; answers?: string[] } = {}): { ctx: TriggerContext; calls: TestCalls } {
    const calls: TestCalls = {
        log: [],
        messages: [],
        answers: [...(init.answers ?? [])],
        selected: { index: 0 },
        triggerIdValue: { value: null },
        commits: { count: 0 },
        reloadGuiCount: { count: 0 },
        parsed: [],
    }
    const db = {
        characters: [makeCharacter()],
        personas: [],
        selectedPersona: 0,
        personaPrompt: '',
        templateDefaultVariables: '',
        ...init.db,
    } as TriggerDatabase
    const record = (name: string, ...args: unknown[]) => {
        calls.log.push([name, ...args])
    }
    const nextAnswer = () => calls.answers.shift() ?? ''
    const ctx: TriggerContext = {
        db,
        getSelectedCharIndex: () => calls.selected.index,
        getModules: () => [],
        parseCbs: (text) => {
            calls.parsed.push(text)
            return text
        },
        tokenize: async (text) => text.length,
        parseChatML: () => null,
        calcString: (text) => Number(text),
        requestChatData: async (arg, model) => {
            record('requestChatData', arg, model)
            return { type: 'success', result: '' }
        },
        generateAIImage: async (...args) => {
            record('generateAIImage', ...args)
            return ''
        },
        writeInlayImage: async (src) => {
            record('writeInlayImage', src)
            return 'inlay-id'
        },
        createSimilarityIndex: async (candidates) => {
            record('createSimilarityIndex', candidates)
            return { similaritySearch: async (query) => { record('similaritySearch', query); return [] } }
        },
        runLua: async (code, arg) => {
            record('runLua', code, arg.mode, arg.lowLevelAccess)
            return { stopSending: false, chat: arg.chat!, res: undefined }
        },
        speak: async (char, text) => { record('speak', char, text) },
        sendChat: async (index) => { record('sendChat', index) },
        loadLorebookPrompt: async () => ({ actives: [] }),
        dialog: {
            alertNormal: (msg) => { calls.messages.push({ kind: 'normal', msg }) },
            alertError: (msg) => { calls.messages.push({ kind: 'error', msg: msg as string }) },
            alertMd: (msg) => { calls.messages.push({ kind: 'markdown', msg }) },
            alertInput: async (msg) => { record('input', msg); return nextAnswer() },
            alertSelect: async (options, display) => { record('select', options, display); return nextAnswer() },
            setAlert: () => { throw new Error('테스트에서 부르지 않는 알림: setAlert') },
            waitAlert: () => { throw new Error('테스트에서 부르지 않는 알림: waitAlert') },
            alertNormalWait: () => { throw new Error('테스트에서 부르지 않는 알림: alertNormalWait') },
            alertAddCharacter: () => { throw new Error('테스트에서 부르지 않는 알림: alertAddCharacter') },
            alertChatOptions: () => { throw new Error('테스트에서 부르지 않는 알림: alertChatOptions') },
            alertErrorWait: () => { throw new Error('테스트에서 부르지 않는 알림: alertErrorWait') },
            doingAlert: () => { throw new Error('테스트에서 부르지 않는 알림: doingAlert') },
            alertToast: () => { throw new Error('테스트에서 부르지 않는 알림: alertToast') },
            alertWait: () => { throw new Error('테스트에서 부르지 않는 알림: alertWait') },
            alertClear: () => { throw new Error('테스트에서 부르지 않는 알림: alertClear') },
            alertSelectChar: () => { throw new Error('테스트에서 부르지 않는 알림: alertSelectChar') },
            alertConfirm: () => { throw new Error('테스트에서 부르지 않는 알림: alertConfirm') },
            alertPluginConfirm: () => { throw new Error('테스트에서 부르지 않는 알림: alertPluginConfirm') },
            alertCardExport: () => { throw new Error('테스트에서 부르지 않는 알림: alertCardExport') },
            alertTOS: () => { throw new Error('테스트에서 부르지 않는 알림: alertTOS') },
            alertModuleSelect: () => { throw new Error('테스트에서 부르지 않는 알림: alertModuleSelect') },
            alertRequestData: () => { throw new Error('테스트에서 부르지 않는 알림: alertRequestData') },
            showHypaV2Alert: () => { throw new Error('테스트에서 부르지 않는 알림: showHypaV2Alert') },
            alertRequestLogs: () => { throw new Error('테스트에서 부르지 않는 알림: alertRequestLogs') },
        },
        screen: {
            reloadGui: () => { calls.reloadGuiCount.count++ },
            reloadChatAt: (index) => { record('reloadChatAt', index) },
        },
        triggerId: {
            get: () => calls.triggerIdValue.value,
            set: (id) => { calls.triggerIdValue.value = id },
        },
        commitDatabase: () => { calls.commits.count++ },
        random: { random: () => 0 },
        clientInfo: { screenWidth: 0, screenHeight: 0, language: 'en-US', timeZone: 'UTC' },
        logger: {
            debug: (...args) => { record('debug', ...args) },
            info: (...args) => { record('info', ...args) },
            warn: (...args) => { record('warn', ...args) },
            error: (...args) => { record('error', ...args) },
        },
        sleep: async () => {},
        ...overrides,
    }
    return { ctx, calls }
}

// 효과·조건 처리기를 따로 시험할 때 쓰는 한 번 실행의 상태.
export function makeTestRun(ctx: TriggerContext, init: { chat?: Chat; char?: character; mode?: TriggerMode; arg?: Partial<TriggerRunArg>; defaultVariables?: [string, string][]; tempVars?: Record<string, string> } = {}): TriggerRunState {
    const char = init.char ?? (ctx.db.characters[0] as character)
    const chat = init.chat ?? makeChat()
    const arg: TriggerRunArg = { chat, ...init.arg }
    const store = createStoreViews()
    const run = {
        ctx,
        store,
        mode: init.mode ?? 'manual',
        arg,
        char,
        chat,
        additonalSysPrompt: { start: '', historyend: '', promptend: '' },
        stopSending: false,
        sendAIprompt: false,
        index: 0,
        loopVars: {},
        runTrigger: async () => null,
    } as unknown as TriggerRunState
    run.vars = createTriggerVariables({
        ctx,
        store,
        arg,
        defaultVariables: init.defaultVariables ?? [],
        tempVars: init.tempVars ?? arg.tempVars ?? {},
        currentChat: ctx.db.characters[0]?.chats?.[ctx.db.characters[0].chatPage],
        getChat: () => run.chat,
    })
    return run
}

export interface RunEffectsOptions {
    ctx?: Partial<TriggerContext>
    db?: Partial<TriggerDatabase>
    answers?: string[]
    chat?: Chat
    charOverrides?: Partial<character>
    lowLevelAccess?: boolean
    // 트리거 종류이자 runTrigger 에 넘기는 모드. 기본 'manual'
    mode?: TriggerMode
    arg?: Partial<TriggerRunArg>
}

// 효과 목록을 트리거 하나로 묶어 runTrigger 로 실행한다. DB 의 캐릭터는 넘긴 캐릭터 그 객체다(runTrigger 는 일반 모드에서 복사해서 쓴다).
export async function runEffects(effects: triggerEffect[], opts: RunEffectsOptions = {}) {
    const mode: TriggerMode = opts.mode ?? 'manual'
    const chat = opts.chat ?? makeChat()
    const char = makeCharacter({
        lowLevelAccess: opts.lowLevelAccess ?? false,
        chats: [chat],
        triggerscript: [{ comment: 't', type: mode, conditions: [], effect: effects }],
        ...opts.charOverrides,
    })
    const { ctx, calls } = makeTestTriggerContext(opts.ctx, { db: { characters: [char], ...opts.db }, answers: opts.answers })
    const arg: TriggerRunArg = { chat, ...opts.arg }
    const result = await runTrigger(ctx, char, mode, arg)
    return { result, ctx, calls, char, chat, arg }
}
