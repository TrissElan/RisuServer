// 처음 설정 화면(원본 reference/src/lib/Others/WelcomeRisu.svelte)의 이벤트 핸들러에 해당하는 동작, 지역 상태, 그리고 설정 마침 처리.
//
// 원본 핸들러 → 동작 (이름은 '<원본 경로>#<핸들러>')
//   언어 단추 onclick(selectLanguage(code), 76-80행)                          → selectLanguage (DB 를 고친다)
//   뒤로 단추 onclick(goBack, 70-74행)                                        → goBack
//   입력칸 bind:value(input, 459행)                                           → setInput (DB 를 고치지 않는다)
//   입력칸 onkeydown Enter(463-468행)와 계속 단추 onclick(send, 171-201행)     → send (DB 를 고친다. Enter 에서는 그때의 입력값을 쓴다)
//   step 2 의 두 선택(348-352행)                                              → chooseSetupMessage
//   step 3 의 네 선택(354-369행)                                              → chooseProvider
//   step 5 의 선택(385-396행)                                                 → chooseChatLang
//       자동 번역을 켜는 두 번째 선택(원본 389-392행, chatLang = 1)은 그리지 않는다(AGENTS.md '제외하는 기능 > 자동 번역').
//       그래서 chatLang 은 0 과 2 만 나오고, 자동 번역 값(autoTranslate, translatorType, useAutoTranslateInput)은 넣지 않는다.
//   step 6 의 네 선택(398-413행)                                              → chooseMemory
//   스크롤 영역의 크기·스크롤 지켜보기(trackOverflow, 89-107행)                 → measureOverflow (DB 를 고치지 않는다)
//   단계가 10 이 될 때의 효과($effect.pre, 203-296행)                           → goTo 안의 finishSetup. 원본은 claudeCachingExperimental 을 바로 켜고
//       setTimeout 1초 뒤에 설정을 적용한다. 여기서는 서버가 1초(deps.sleep)를 기다린 뒤 적용한다. 브라우저가 죽어도 끝까지 간다.
//   처음 그릴 때 navigator.language 로 언어를 고르고 step 을 1 로 두는 블록(37-46행, 컴포넌트 생성 때 한 번)  → autoLanguage
//       autoLangDone 으로 한 번만 하게 막는다(창 크기가 바뀔 때 다시 하지 않는다).
//   scroll-hint 단추 onclick(scrollDown, 109-111행)은 브라우저의 일이라 동작이 없다(data-client="scroll-to", 화면 쪽).
//   마크다운 안의 링크 클릭(onMarkdownClick, 118-124행)도 브라우저의 일이다(data-client="open-url", 화면 쪽).
//
// DB 를 고치지 않는 동작(setInput, measureOverflow, goBack, chooseChatLang)은 touchesDatabase: false 로 둔다.
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import type { Session } from '../../session/session'
import type { Database } from '../../../domain/database'
import { setPreset } from '../../../domain/preset'
import { prebuiltPresets } from '../../../domain/presetTemplates'
import { safeStructuredClone } from '../../../shared/clone'
import { isRecord, parseInputMeasures, requireMeasure } from '../core/args'
import type { MeasureTable } from '../core/args'

export const WELCOME_RISU = 'lib/Others/WelcomeRisu.svelte'

export const WELCOME_RISU_ACTION = {
    selectLanguage: `${WELCOME_RISU}#selectLanguage`,
    goBack: `${WELCOME_RISU}#goBack`,
    setInput: `${WELCOME_RISU}#setInput`,
    send: `${WELCOME_RISU}#send`,
    chooseSetupMessage: `${WELCOME_RISU}#chooseSetupMessage`,
    chooseProvider: `${WELCOME_RISU}#chooseProvider`,
    chooseChatLang: `${WELCOME_RISU}#chooseChatLang`,
    chooseMemory: `${WELCOME_RISU}#chooseMemory`,
    measureOverflow: `${WELCOME_RISU}#measureOverflow`,
    autoLanguage: `${WELCOME_RISU}#autoLanguage`,
} as const

// 원본 언어 단추 목록(languages, 24-32행)
export const WELCOME_LANGUAGE_CODES = ['de', 'en', 'es', 'ko', 'cn', 'zh-Hant', 'vi'] as const

// 원본 usableLangs(40행). 브라우저 언어의 앞부분(split('-')[0])과 맞춘다. zh-Hant 는 원본대로 앞부분과 맞지 않는다.
const USABLE_BROWSER_LANGS: readonly string[] = ['de', 'en', 'es', 'ko', 'cn', 'vi', 'zh-Hant']

const MAX_TEXT = 4096

// 원본 언어별 번역 대상(252-283행)
const TRANSLATOR_BY_LANGUAGE: Record<string, string> = {
    de: 'de',
    en: 'en',
    ko: 'ko',
    cn: 'zh',
    es: 'es',
    vi: 'vi',
    'zh-Hant': 'zh-TW',
}

export function isUsableBrowserLanguage(language: string): boolean {
    return USABLE_BROWSER_LANGS.includes(language.split('-')[0])
}

// 원본 $state 변수 전부(17-22, 85-86행). 화면과 동작이 같은 키로 얻는다.
// 처음 step 은 브라우저 언어로 정한다(원본은 생성 때 블록이 step 을 1 로 바꾼다. 화면은 처음부터 그 값으로 그린다).
export function welcomeLocalState(local: LocalStateAccess, browserLanguage: string) {
    return {
        step: local.store<number>(WELCOME_RISU, 'step', () => (isUsableBrowserLanguage(browserLanguage) ? 1 : 0)),
        history: local.store<number[]>(WELCOME_RISU, 'history', () => []),
        provider: local.store<string>(WELCOME_RISU, 'provider', () => ''),
        input: local.store<string>(WELCOME_RISU, 'input', () => ''),
        chatLang: local.store<number>(WELCOME_RISU, 'chatLang', () => 0),
        chatMemorySelection: local.store<number>(WELCOME_RISU, 'chatMemorySelection', () => 0),
        moreBelow: local.store<boolean>(WELCOME_RISU, 'moreBelow', () => false),
        autoLangDone: local.store<boolean>(WELCOME_RISU, 'autoLangDone', () => false),
    }
}

export type WelcomeLocalState = ReturnType<typeof welcomeLocalState>

export interface WelcomeRisuActionDeps {
    getDatabase: () => Database
    // 원본 changeLanguage(code) (reference/src/lang/index.ts:13). 이 서버의 언어 표를 바꾼다.
    changeLanguage(code: string): void
    // 원본 setTimeout 으로 기다리던 자리(설정을 적용하기 전 1초)
    sleep(ms: number): Promise<void>
    // 원본 updateTextThemeAndCSS (reference/src/ts/gui/colorscheme.ts). 브라우저에 글자 색을 적용하는 일은 연결하는 쪽이 한다.
    updateTextThemeAndCSS(): void
}

type Notify = (field?: string) => void

// 원본 savedInput(46-61행)
function savedInput(db: Database, provider: string, step: number): string {
    if (step === 1) {
        return db.username
    }
    if (step === 4) {
        if (provider === 'openai') {
            return db.openAIKey
        }
        if (provider === 'openrouter') {
            return db.openrouterKey
        }
        if (provider === 'claude') {
            return db.claudeAPIKey ?? ''
        }
    }
    return ''
}

// 원본 goTo(63-68행). 10 단계로 들어가면 설정을 마친다(finishSetup).
async function goTo(deps: WelcomeRisuActionDeps, notify: Notify, s: WelcomeLocalState, next: number): Promise<void> {
    s.history.set([...s.history.get(), s.step.get()])
    s.step.set(next)
    s.input.set(next === 4 ? savedInput(deps.getDatabase(), s.provider.get(), next) : '')
    if (next === 10) {
        await finishSetup(deps, notify, s)
    }
}

// 원본 $effect.pre(203-296행). claudeCachingExperimental 은 바로 켜고, 1초 뒤에 설정을 적용한다.
// 적용하는 값(provider, chatLang, chatMemorySelection)은 1초 뒤의 것을 읽는다(원본의 setTimeout 안에서 읽던 값과 같다).
async function finishSetup(deps: WelcomeRisuActionDeps, notify: Notify, s: WelcomeLocalState): Promise<void> {
    deps.getDatabase().claudeCachingExperimental = true
    notify()
    await deps.sleep(1000)
    applySetup(deps, notify, s)
}

function applySetup(deps: WelcomeRisuActionDeps, notify: Notify, s: WelcomeLocalState): void {
    const db = deps.getDatabase()
    setPreset(db, safeStructuredClone(prebuiltPresets.OAI2))
    db.textTheme = 'highcontrast'
    deps.updateTextThemeAndCSS()

    switch (s.chatMemorySelection.get()) {
        case 0: {
            db.maxContext = 16000
            db.maxResponse = 1000
            break
        }
        case 1: {
            db.maxContext = 8000
            db.maxResponse = 500
            break
        }
        case 2: {
            db.maxContext = 12000
            db.maxResponse = 800
            break
        }
        case 3: {
            db.maxContext = 100000
            db.maxResponse = 1000
            break
        }
    }

    const provider = s.provider.get()
    if (provider === 'claude') {
        db.aiModel = 'claude-sonnet-4-6'
        db.subModel = 'claude-sonnet-4-6'
    }
    if (provider === 'openai') {
        db.aiModel = 'gpt4o-chatgpt'
        db.subModel = 'gpt4o-chatgpt'
    }
    if (provider === 'openrouter') {
        db.aiModel = 'openrouter'
        db.subModel = 'openrouter'
        db.openrouterRequestModel = 'risu/free'
    }
    if (provider === 'horde') {
        db.aiModel = 'horde:::auto'
        db.subModel = 'horde:::auto'
    }

    // 원본 252-283행: 번역 대상 언어. 원본의 자동 번역 값(284-288행)은 넣지 않는다(AGENTS.md '제외하는 기능 > 자동 번역').
    if (s.chatLang.get() !== 0) {
        const translator = TRANSLATOR_BY_LANGUAGE[db.language]
        if (translator !== undefined) {
            db.translator = translator
        }
    }

    db.didFirstSetup = true
    notify()
}

function parseLanguageCode(raw: unknown): string {
    if (typeof raw !== 'string' || !(WELCOME_LANGUAGE_CODES as readonly string[]).includes(raw)) {
        throw new ActionInputError('언어 코드가 틀렸다')
    }
    return raw
}

function parseArgsOf(raw: unknown): Record<string, unknown> {
    if (raw === null || raw === undefined) {
        return {}
    }
    if (!isRecord(raw)) {
        throw new ActionInputError('인자가 객체가 아니다')
    }
    return raw
}

function parseOption(raw: unknown, allowed: readonly number[], name: string): number {
    const value = parseArgsOf(raw)[name]
    if (typeof value !== 'number' || !allowed.includes(value)) {
        throw new ActionInputError(`${name} 값이 틀렸다`)
    }
    return value
}

function parseTextInput(raw: unknown): string {
    if (typeof raw !== 'string' || raw.length > MAX_TEXT) {
        throw new ActionInputError('입력 글이 틀렸다')
    }
    return raw
}

interface SendInput {
    // 입력칸의 글(Enter 키 입력에서만 온다). null 이면 지금 들고 있는 입력을 쓴다(계속 단추).
    value: string | null
    // 조합 중의 Enter 는 무시한다(원본 464행 !e.isComposing)
    composing: boolean
}

function parseSendInput(raw: unknown): SendInput {
    if (raw === null || raw === undefined) {
        return { value: null, composing: false }
    }
    if (!isRecord(raw)) {
        throw new ActionInputError('보낼 입력이 객체가 아니다')
    }
    const value = raw.value === null || raw.value === undefined ? null : parseTextInput(raw.value)
    const fields = isRecord(raw.fields) ? raw.fields : {}
    return { value, composing: fields.isComposing === true }
}

// 원본 send() (171-201행)
async function send(deps: WelcomeRisuActionDeps, notify: Notify, s: WelcomeLocalState, session: Session, value: string | null): Promise<void> {
    if (value !== null) {
        s.input.set(value)
    }
    const step = s.step.get()
    const input = s.input.get()
    if (step === 1) {
        if (input.length > 0) {
            deps.getDatabase().username = input
            notify()
            await goTo(deps, notify, s, 2)
        }
        return
    }
    if (step === 4) {
        if (input.length === 0) {
            return
        }
        if (!input.startsWith('sk-')) {
            session.dialog.alertError('Invalid API key')
            return
        }
        const db = deps.getDatabase()
        const provider = s.provider.get()
        if (provider === 'openai') {
            db.openAIKey = input
        }
        if (provider === 'openrouter') {
            db.openrouterKey = input
        }
        if (provider === 'claude') {
            db.claudeAPIKey = input
        }
        notify()
        await goTo(deps, notify, s, 5)
    }
}

export function registerWelcomeRisuActions(registry: ActionRegistry, deps: WelcomeRisuActionDeps): void {
    const stateOf = (session: Session) => welcomeLocalState(session.local, session.clientInfo().language)

    // 원본 selectLanguage(code): changeLanguage(code), DBState.db.language = code, goTo(1). 언어 단추는 0 단계에서만 있다.
    registry.register<string, null>({
        name: WELCOME_RISU_ACTION.selectLanguage,
        parseArgs: (raw) => parseLanguageCode(parseArgsOf(raw).code),
        parseInput: () => null,
        touchesDatabase: true,
        async run({ session, args, notifyDatabaseChanged }) {
            const s = stateOf(session)
            if (s.step.get() !== 0) {
                return
            }
            deps.changeLanguage(args)
            deps.getDatabase().language = args
            notifyDatabaseChanged()
            await goTo(deps, notifyDatabaseChanged, s, 1)
        },
    })

    // 원본 goBack(70-74행). 0 단계와 10 단계에서는 원본 단추가 꺼져 있다.
    registry.register({
        name: WELCOME_RISU_ACTION.goBack,
        touchesDatabase: false,
        run({ session }) {
            const s = stateOf(session)
            const step = s.step.get()
            if (step === 0 || step === 10) {
                return
            }
            const history = s.history.get()
            const prev = history.length > 0 ? history[history.length - 1] : 0
            s.step.set(prev)
            s.history.set(history.slice(0, -1))
            s.input.set(savedInput(deps.getDatabase(), s.provider.get(), prev))
        },
    })

    registry.register<null, string>({
        name: WELCOME_RISU_ACTION.setInput,
        parseInput: parseTextInput,
        touchesDatabase: false,
        run({ session, input }) {
            stateOf(session).input.set(input)
        },
    })

    registry.register<null, SendInput>({
        name: WELCOME_RISU_ACTION.send,
        parseInput: parseSendInput,
        touchesDatabase: true,
        async run({ session, input, notifyDatabaseChanged }) {
            if (input.composing) {
                return
            }
            await send(deps, notifyDatabaseChanged, stateOf(session), session, input.value)
        },
    })

    // 원본 step 2 의 두 선택: 1 은 step 3 으로, 2 는 provider 를 'later' 로 하고 10 으로.
    registry.register<number, null>({
        name: WELCOME_RISU_ACTION.chooseSetupMessage,
        parseArgs: (raw) => parseOption(raw, [1, 2], 'option'),
        parseInput: () => null,
        touchesDatabase: true,
        async run({ session, args, notifyDatabaseChanged }) {
            const s = stateOf(session)
            if (s.step.get() !== 2) {
                return
            }
            if (args === 1) {
                await goTo(deps, notifyDatabaseChanged, s, 3)
                return
            }
            s.provider.set('later')
            await goTo(deps, notifyDatabaseChanged, s, 10)
        },
    })

    // 원본 step 3 의 네 선택. horde 는 10 으로, 나머지는 step 4 로.
    registry.register<string, null>({
        name: WELCOME_RISU_ACTION.chooseProvider,
        parseArgs: (raw) => {
            const provider = parseArgsOf(raw).provider
            if (provider !== 'claude' && provider !== 'openai' && provider !== 'openrouter' && provider !== 'horde') {
                throw new ActionInputError('제공자 값이 틀렸다')
            }
            return provider
        },
        parseInput: () => null,
        touchesDatabase: true,
        async run({ session, args, notifyDatabaseChanged }) {
            const s = stateOf(session)
            if (s.step.get() !== 3) {
                return
            }
            s.provider.set(args)
            await goTo(deps, notifyDatabaseChanged, s, args === 'horde' ? 10 : 4)
        },
    })

    // 원본 step 5 의 선택. 자동 번역(원본 chatLang = 1)은 그리지 않으므로 0 과 2 만 받는다.
    registry.register<number, null>({
        name: WELCOME_RISU_ACTION.chooseChatLang,
        parseArgs: (raw) => parseOption(raw, [0, 2], 'value'),
        parseInput: () => null,
        touchesDatabase: false,
        async run({ session, args, notifyDatabaseChanged }) {
            const s = stateOf(session)
            if (s.step.get() !== 5) {
                return
            }
            s.chatLang.set(args)
            await goTo(deps, notifyDatabaseChanged, s, 6)
        },
    })

    // 원본 step 6 의 네 선택. 모두 10 으로(설정을 마친다).
    registry.register<number, null>({
        name: WELCOME_RISU_ACTION.chooseMemory,
        parseArgs: (raw) => parseOption(raw, [0, 1, 2, 3], 'memory'),
        parseInput: () => null,
        touchesDatabase: true,
        async run({ session, args, notifyDatabaseChanged }) {
            const s = stateOf(session)
            if (s.step.get() !== 6) {
                return
            }
            s.chatMemorySelection.set(args)
            await goTo(deps, notifyDatabaseChanged, s, 10)
        },
    })

    // 원본 trackOverflow.update: 아래로 더 남았는지(scrollHeight - scrollTop - clientHeight > 8)
    registry.register<null, MeasureTable>({
        name: WELCOME_RISU_ACTION.measureOverflow,
        parseInput: (raw) => parseInputMeasures(raw),
        touchesDatabase: false,
        run({ session, input }) {
            const self = requireMeasure(input, 'self')
            stateOf(session).moreBelow.set(self.scrollHeight - self.scrollTop - self.clientHeight > 8)
        },
    })

    // 원본 생성 때 블록(37-46행). 브라우저 언어가 쓸 수 있는 것이면 언어를 고르고 step 을 1 로 한다. 한 번만 한다.
    registry.register({
        name: WELCOME_RISU_ACTION.autoLanguage,
        touchesDatabase: true,
        run({ session, notifyDatabaseChanged }) {
            const s = stateOf(session)
            if (s.autoLangDone.get()) {
                return
            }
            s.autoLangDone.set(true)
            const language = session.clientInfo().language
            if (!isUsableBrowserLanguage(language)) {
                return
            }
            const code = language.split('-')[0]
            deps.changeLanguage(code)
            deps.getDatabase().language = code
            notifyDatabaseChanged()
            s.step.set(1)
        },
    })
}
