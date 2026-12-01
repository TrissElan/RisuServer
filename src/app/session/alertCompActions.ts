// 알림창 컴포넌트(원본 reference/src/lib/Others/AlertComp.svelte)의 이벤트 핸들러에 해당하는 동작, 지역 상태 꾸러미, 효과.
//
// 원본 핸들러 → 동작 대응(이름은 '<원본 경로>#<핸들러>')
//   alertStore.set({type:'none', msg:...}) 를 부르는 단추 전부(YES·NO·OK·Accept·선택 항목·✖·토스트 애니메이션 끝·모듈 고르기 닫기 등) → answer
//   input 의 OK(document.querySelector('#alert-input')?.value)                                                       → inputOk
//   오류 자세히 보기 단추(showDetails = !showDetails)                                                                 → toggleDetails
//   복사 단추(copyToClipboard: 클립보드에 쓰고 copiedKey 를 1.5초 동안 표시)                                         → copy (클립보드 쓰기는 브라우저의 일: data-client="copy-text")
//   requestdata·hypaV2 의 탭 단추(generationInfoMenuIndex = n)                                                          → setMenuIndex
//   hypaV2 의 TextAreaInput bind:value={chunk.text}                                                                    → setHypaChunk
//   cardexport 의 종류 단추들, 형식 select bind:value, ✖, 내보내기 단추                                                 → setCardExportType, setCardExportType2, cardExportCancel, cardExportOk
//   branches 의 onmouseenter·onclick(둘 다 branchHover 가 비었을 때 채운다), onmouseleave                               → branchHoverSet, branchHoverClear
//   requestlogs 의 모두 펼치기/접기, 로그 하나 펼치기/접기                                                               → toggleAllLogs, toggleLog
//   Help.svelte 의 onclick(alertMd(language.help[key]))                                                                 → helpShow
//   window.onmessage(로그인 창 메시지)는 Risu 계정 동기화(제외 기능)라 옮기지 않았다.
//
// 효과(원본의 $effect.pre, $effect) → attachAlertCompEffects. 원본에서 이 컴포넌트가 화면에 나타날 때(alertStore.type 이 'none' 에서 바뀔 때) 상태가 새로 만들어지는 것도 여기서 한다.
import type { alertData } from '../../ports/userDialog'
import type { Database } from '../../domain/database'
import type { Logger } from '../../ports/logger'
import type { LanguageTable } from '../../shared/lang'
import { ActionInputError } from './actions'
import type { ActionRegistry } from './actions'
import type { LocalStateAccess } from './localState'
import type { Session } from './session'

export const ALERT_COMP = 'lib/Others/AlertComp.svelte'

export const ALERT_ACTION = {
    answer: `${ALERT_COMP}#answer`,
    inputOk: `${ALERT_COMP}#inputOk`,
    toggleDetails: `${ALERT_COMP}#toggleDetails`,
    copy: `${ALERT_COMP}#copy`,
    setMenuIndex: `${ALERT_COMP}#setMenuIndex`,
    setHypaChunk: `${ALERT_COMP}#setHypaChunk`,
    setCardExportType: `${ALERT_COMP}#setCardExportType`,
    setCardExportType2: `${ALERT_COMP}#setCardExportType2`,
    cardExportCancel: `${ALERT_COMP}#cardExportCancel`,
    cardExportOk: `${ALERT_COMP}#cardExportOk`,
    branchHoverSet: `${ALERT_COMP}#branchHoverSet`,
    branchHoverClear: `${ALERT_COMP}#branchHoverClear`,
    toggleAllLogs: `${ALERT_COMP}#toggleAllLogs`,
    toggleLog: `${ALERT_COMP}#toggleLog`,
    helpShow: 'lib/Others/Help.svelte#showHelp',
} as const

export interface BranchHover {
    x: number
    y: number
    content: string
}

// 원본 AlertComp.svelte 의 $state 변수 전부(32-75행). view 와 동작이 같은 키로 얻는다.
export function alertLocalState(local: LocalStateAccess) {
    return {
        showDetails: local.store(ALERT_COMP, 'showDetails', () => false),
        translatedStackTrace: local.store(ALERT_COMP, 'translatedStackTrace', () => ''),
        stackTraceTranslationFailed: local.store(ALERT_COMP, 'stackTraceTranslationFailed', () => false),
        isTranslating: local.store(ALERT_COMP, 'isTranslating', () => false),
        cardExportType: local.store(ALERT_COMP, 'cardExportType', () => 'realm'),
        cardExportType2: local.store(ALERT_COMP, 'cardExportType2', () => ''),
        cardLicense: local.store(ALERT_COMP, 'cardLicense', () => ''),
        generationInfoMenuIndex: local.store(ALERT_COMP, 'generationInfoMenuIndex', () => 0),
        branchHover: local.store<BranchHover | null>(ALERT_COMP, 'branchHover', () => null),
        expandedLogs: local.store<Set<number>>(ALERT_COMP, 'expandedLogs', () => new Set<number>()),
        allExpanded: local.store(ALERT_COMP, 'allExpanded', () => false),
        copiedKey: local.store<string | null>(ALERT_COMP, 'copiedKey', () => null),
    }
}

export interface AlertCompActionDeps {
    logger: Logger
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    // 원본: reference/src/ts/storage/database.svelte.ts:746 (getCurrentCharacter). 그 세션의 선택된 캐릭터.
    getCurrentCharacter: (session: Session) => { chats: { message: { data: string }[] }[] }
    // 원본: reference/src/ts/globalApi.svelte.ts:1320 (getFetchLogs)
    getFetchLogCount: () => number
    // 원본 setTimeout 으로 기다리던 자리(복사됨 표시 1.5초)
    sleep: (ms: number) => Promise<void>
}

const ALERT_TYPES = new Set<string>([
    'error', 'normal', 'none', 'ask', 'wait', 'selectChar', 'input', 'toast', 'wait2', 'markdown', 'select', 'login',
    'tos', 'cardexport', 'requestdata', 'addchar', 'hypaV2', 'selectModule', 'chatOptions', 'pukmakkurit', 'branches',
    'progress', 'pluginconfirm', 'requestlogs',
])

function isObject(raw: unknown): raw is Record<string, unknown> {
    return typeof raw === 'object' && raw !== null && !Array.isArray(raw)
}

// 알림 번호 n(선택). 알림창 단추가 그 알림창의 번호를 실어 보내면, 지금 번호와 다를 때 무시한다(AGENTS.md 순수 서버 기반이라서 생기는 차이 > 어긋난 단추).
function parseAlertNumber(raw: Record<string, unknown>): number | undefined {
    if (raw.n === undefined || raw.n === null) {
        return undefined
    }
    return parseInt0(raw.n, 'n')
}

function parseAnswerArgs(raw: unknown): { for: alertData['type'], msg?: string, n?: number } {
    if (!isObject(raw) || typeof raw.for !== 'string' || !ALERT_TYPES.has(raw.for)) {
        throw new ActionInputError('answer 인자가 틀렸다')
    }
    if (raw.msg !== undefined && typeof raw.msg !== 'string') {
        throw new ActionInputError('answer msg 가 문자열이 아니다')
    }
    return { for: raw.for as alertData['type'], msg: raw.msg as string | undefined, n: parseAlertNumber(raw) }
}

// 인자가 없거나(null) { n } 만 있는 알림 단추의 인자
function parseNumberOnlyArgs(raw: unknown): { n?: number } {
    if (raw === null || raw === undefined) {
        return {}
    }
    if (!isObject(raw)) {
        throw new ActionInputError('알림 단추 인자가 틀렸다')
    }
    return { n: parseAlertNumber(raw) }
}

// 번호가 있는데 지금 알림 번호와 다르면 어긋난 단추이다.
function isStaleAlert(session: Session, n: number | undefined): boolean {
    return n !== undefined && n !== session.alertNumber()
}

function parseStringOrNull(raw: unknown): string | null {
    if (raw === null || raw === undefined) {
        return null
    }
    if (typeof raw !== 'string') {
        throw new ActionInputError('글이 아니다')
    }
    return raw
}

function parseInt0(raw: unknown, name: string): number {
    if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0) {
        throw new ActionInputError(`${name} 가 0 이상의 정수가 아니다`)
    }
    return raw
}

// 원본 `document.querySelector('#alert-input')?.value`: 요소가 없으면 undefined, 있으면 글.
function parseInput(raw: unknown): string | undefined {
    if (raw === null || raw === undefined) {
        return undefined
    }
    if (typeof raw !== 'string') {
        throw new ActionInputError('글이 아니다')
    }
    return raw
}

// 이 동작들을 레지스트리에 등록한다. 서버 전체에서 한 번.
export function registerAlertCompActions(registry: ActionRegistry, deps: AlertCompActionDeps): void {
    // 원본 AlertComp.svelte 의 alertStore.set({type:'none', msg}) 단추들(192-1046행 전체). 인자 for 는 그 단추가 속한 알림 종류이다:
    // 브라우저가 묵은 화면에서 보낸 클릭이 다른 알림에 답으로 들어가지 않게, 지금 알림의 종류와 다르면 무시한다.
    // msg 는 인자에 있으면 그것을, 없으면 입력값(자식 컴포넌트의 close(d) 처럼 값이 그때 정해지는 경우)을 쓴다.
    // 인자 n(선택)은 그 단추가 속한 알림창의 번호이다. n 이 있으면 session.alertNumber() 와 다를 때 무시한다. n 이 없으면 위의 종류 비교만 한다(AlertComp.ts 가 알림 단추마다 그 알림창의 번호를 실어 보낸다. 번호가 없는 요청은 종류만 비교한다).
    registry.register({
        name: ALERT_ACTION.answer,
        touchesDatabase: false,
        parseArgs: parseAnswerArgs,
        parseInput: parseStringOrNull,
        run({ session, args, input }) {
            const alertStore = session.stores.alertStore
            if (isStaleAlert(session, args.n) || alertStore.get().type !== args.for) {
                return
            }
            alertStore.set({ type: 'none', msg: args.msg ?? input ?? '' })
        },
    })

    // 원본 359-367행: msg 는 document.querySelector('#alert-input')?.value
    registry.register({
        name: ALERT_ACTION.inputOk,
        touchesDatabase: false,
        parseArgs: parseNumberOnlyArgs,
        parseInput,
        run({ session, args, input }) {
            const alertStore = session.stores.alertStore
            if (isStaleAlert(session, args.n) || alertStore.get().type !== 'input') {
                return
            }
            // 원본은 요소가 없으면 undefined 를 넣는다(alertInput 이 받는 문자열 자리). 브라우저가 값을 못 읽었으면(null) 같은 undefined 이다.
            alertStore.set({ type: 'none', msg: input as string })
        },
    })

    registry.register({
        name: ALERT_ACTION.toggleDetails,
        touchesDatabase: false,
        parseArgs: () => null,
        run({ session }) {
            const s = alertLocalState(session.local)
            s.showDetails.set(!s.showDetails.get())
        },
    })

    // 원본 94-110행. 클립보드 쓰기는 브라우저가 한다(요소의 data-client="copy-text"). 서버는 복사됨 표시만 맡는다.
    registry.register({
        name: ALERT_ACTION.copy,
        touchesDatabase: false,
        parseArgs: (raw) => {
            if (!isObject(raw) || typeof raw.key !== 'string') {
                throw new ActionInputError('copy 인자가 틀렸다')
            }
            return { key: raw.key }
        },
        async run({ session, args }) {
            const s = alertLocalState(session.local)
            s.copiedKey.set(args.key)
            await deps.sleep(1500)
            if (s.copiedKey.get() === args.key) {
                s.copiedKey.set(null)
            }
        },
    })

    registry.register({
        name: ALERT_ACTION.setMenuIndex,
        touchesDatabase: false,
        parseArgs: (raw) => {
            if (!isObject(raw)) {
                throw new ActionInputError('setMenuIndex 인자가 틀렸다')
            }
            return { index: parseInt0(raw.index, 'index') }
        },
        run({ session, args }) {
            alertLocalState(session.local).generationInfoMenuIndex.set(args.index)
        },
    })

    // 원본 569·582행: <TextAreaInput bind:value={chunk.text} />. 입력값이 chunk.text 가 된다.
    registry.register({
        name: ALERT_ACTION.setHypaChunk,
        parseArgs: (raw) => {
            if (!isObject(raw) || (raw.kind !== 'chunks' && raw.kind !== 'mainChunks')) {
                throw new ActionInputError('setHypaChunk 인자가 틀렸다')
            }
            return { kind: raw.kind as 'chunks' | 'mainChunks', index: parseInt0(raw.index, 'index') }
        },
        parseInput: (raw) => {
            if (typeof raw !== 'string') {
                throw new ActionInputError('글이 아니다')
            }
            return raw
        },
        run({ session, args, input, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const char = db.characters[session.stores.selectedCharID.get()] as unknown as {
                chatPage: number
                chats: { hypaV2Data: { chunks: { text: string }[], mainChunks: { text: string }[] } }[]
            }
            const chunk = char.chats[char.chatPage].hypaV2Data[args.kind][args.index]
            chunk.text = input
            // 이 동작이 고치는 것은 DB 의 characters 안이다.
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 771-782행의 종류 단추: cardExportType 을 바꾸고(Character Card V3 단추는 cardExportType2 도 'charxJpeg' 로)
    registry.register({
        name: ALERT_ACTION.setCardExportType,
        touchesDatabase: false,
        parseArgs: (raw) => {
            if (!isObject(raw) || typeof raw.type !== 'string' || (raw.type2 !== undefined && typeof raw.type2 !== 'string')) {
                throw new ActionInputError('setCardExportType 인자가 틀렸다')
            }
            return { type: raw.type, type2: raw.type2 as string | undefined }
        },
        run({ session, args }) {
            const s = alertLocalState(session.local)
            s.cardExportType.set(args.type)
            if (args.type2 !== undefined) {
                s.cardExportType2.set(args.type2)
            }
        },
    })

    // 원본 787행: <SelectInput bind:value={cardExportType2}>
    registry.register({
        name: ALERT_ACTION.setCardExportType2,
        touchesDatabase: false,
        parseArgs: () => null,
        parseInput: (raw) => {
            if (typeof raw !== 'string') {
                throw new ActionInputError('글이 아니다')
            }
            return raw
        },
        run({ session, input }) {
            alertLocalState(session.local).cardExportType2.set(input)
        },
    })

    // 원본 734-742행
    registry.register({
        name: ALERT_ACTION.cardExportCancel,
        touchesDatabase: false,
        parseArgs: parseNumberOnlyArgs,
        run({ session, args }) {
            if (isStaleAlert(session, args.n) || session.stores.alertStore.get().type !== 'cardexport') {
                return
            }
            const s = alertLocalState(session.local)
            session.stores.alertStore.set({
                type: 'none',
                msg: JSON.stringify({ type: 'cancel', type2: s.cardExportType2.get() }),
            })
        },
    })

    // 원본 794-802행
    registry.register({
        name: ALERT_ACTION.cardExportOk,
        touchesDatabase: false,
        parseArgs: parseNumberOnlyArgs,
        run({ session, args }) {
            if (isStaleAlert(session, args.n) || session.stores.alertStore.get().type !== 'cardexport') {
                return
            }
            const s = alertLocalState(session.local)
            session.stores.alertStore.set({
                type: 'none',
                msg: JSON.stringify({ type: s.cardExportType.get(), type2: s.cardExportType2.get() }),
            })
        },
    })

    // 원본 858-877행(onmouseenter 와 onclick 이 같다): branchHover 가 비어 있을 때만 채운다.
    registry.register({
        name: ALERT_ACTION.branchHoverSet,
        touchesDatabase: false,
        parseArgs: (raw) => {
            if (!isObject(raw)) {
                throw new ActionInputError('branchHoverSet 인자가 틀렸다')
            }
            if (typeof raw.x !== 'number' || typeof raw.y !== 'number') {
                throw new ActionInputError('x, y 가 숫자가 아니다')
            }
            return { x: raw.x, y: raw.y, chatId: parseInt0(raw.chatId, 'chatId') }
        },
        run({ session, args }) {
            const s = alertLocalState(session.local)
            if (s.branchHover.get() === null) {
                const char = deps.getCurrentCharacter(session)
                s.branchHover.set({
                    x: args.x,
                    y: args.y,
                    content: char.chats[args.chatId].message[args.y - 1].data,
                })
            }
        },
    })

    registry.register({
        name: ALERT_ACTION.branchHoverClear,
        touchesDatabase: false,
        parseArgs: () => null,
        run({ session }) {
            alertLocalState(session.local).branchHover.set(null)
        },
    })

    // 원본 911-918행. 로그 수는 원본이 렌더 때의 logs.length 를 쓴다. 동작 시점의 수로 같다.
    registry.register({
        name: ALERT_ACTION.toggleAllLogs,
        touchesDatabase: false,
        parseArgs: () => null,
        run({ session }) {
            const s = alertLocalState(session.local)
            if (s.allExpanded.get()) {
                s.expandedLogs.set(new Set())
            } else {
                s.expandedLogs.set(new Set(Array.from({ length: deps.getFetchLogCount() }, (_, i) => i)))
            }
            s.allExpanded.set(!s.allExpanded.get())
        },
    })

    // 원본 938-946행
    registry.register({
        name: ALERT_ACTION.toggleLog,
        touchesDatabase: false,
        parseArgs: (raw) => {
            if (!isObject(raw)) {
                throw new ActionInputError('toggleLog 인자가 틀렸다')
            }
            return { index: parseInt0(raw.index, 'index') }
        },
        run({ session, args }) {
            const s = alertLocalState(session.local)
            const newSet = new Set(s.expandedLogs.get())
            if (s.expandedLogs.get().has(args.index)) {
                newSet.delete(args.index)
            } else {
                newSet.add(args.index)
            }
            s.expandedLogs.set(newSet)
        },
    })

    // 원본 Help.svelte:1-4 (alertMd(language.help[key]))
    registry.register({
        name: ALERT_ACTION.helpShow,
        touchesDatabase: false,
        parseArgs: (raw) => {
            if (!isObject(raw) || typeof raw.key !== 'string') {
                throw new ActionInputError('helpShow 인자가 틀렸다')
            }
            return { key: raw.key }
        },
        run({ session, args }) {
            const table = deps.getLanguage().help as unknown as Record<string, string>
            session.dialog.alertMd(table[args.key])
        },
    })
}

export interface AlertCompEffectDeps {
    logger: Logger
    // 원본: reference/src/ts/sourcemap.ts (translateStackTrace)
    translateStackTrace: (stackTrace: string) => Promise<{ stackTrace: string, didTranslate: boolean }>
}

// 원본 AlertComp.svelte 의 $effect.pre(120-143행)와 $effect(145-149행), loadTranslatedTrace(151-167행).
// 세션을 만들 때 한 번 붙인다. 돌려받은 함수를 부르면 뗀다.
// 원본에서 컴포넌트는 App 이 type !== 'none' 일 때만 화면에 있다. 사라졌다 다시 나타나면 $state 가 처음 값으로 새로 만들어지므로,
// 이전 type 이 'none' 이었으면 이 컴포넌트의 지역 상태를 전부 지우고 시작한다.
export function attachAlertCompEffects(session: Session, deps: AlertCompEffectDeps): () => void {
    const stores = session.stores
    let previousType = stores.alertStore.get().type

    const pre = (alert: alertData) => {
        const s = alertLocalState(session.local)
        s.showDetails.set(false)
        s.translatedStackTrace.set('')
        s.stackTraceTranslationFailed.set(false)
        s.isTranslating.set(false)
        // 원본의 `input = ''` 은 읽는 곳이 없는 변수라 상태로 두지 않았다.
        if (alert.type !== 'branches') {
            s.branchHover.set(null)
        }
        if (alert.type !== 'cardexport') {
            s.cardExportType.set('realm')
            s.cardExportType2.set('')
            s.cardLicense.set('')
        }
        if (alert.type !== 'requestlogs') {
            s.expandedLogs.set(new Set())
            s.allExpanded.set(false)
        }
    }

    const loadTranslatedTrace = async (stackTrace: string) => {
        const s = alertLocalState(session.local)
        if (s.isTranslating.get() || s.translatedStackTrace.get() || s.stackTraceTranslationFailed.get() || !stackTrace) {
            return
        }
        s.isTranslating.set(true)
        try {
            const result = await deps.translateStackTrace(stackTrace)
            if (result.didTranslate) {
                s.translatedStackTrace.set(result.stackTrace)
            } else {
                s.stackTraceTranslationFailed.set(true)
            }
        } catch (e) {
            deps.logger.error('Failed to translate stack trace:', e)
            s.stackTraceTranslationFailed.set(true)
        } finally {
            s.isTranslating.set(false)
        }
    }

    const run = (alert: alertData) => {
        if (previousType === 'none' && alert.type !== 'none') {
            session.local.release(ALERT_COMP)
        }
        previousType = alert.type
        pre(alert)
        const s = alertLocalState(session.local)
        if (alert.type === 'error' && alert.stackTrace && !s.translatedStackTrace.get() && !s.stackTraceTranslationFailed.get() && !s.isTranslating.get()) {
            void loadTranslatedTrace(alert.stackTrace)
        }
    }

    const off = stores.alertStore.onChange(run)
    return off
}
