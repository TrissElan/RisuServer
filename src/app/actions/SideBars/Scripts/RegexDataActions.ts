// 정규식 스크립트 편집 줄(원본 reference/src/lib/SideBars/Scripts/RegexData.svelte)의 이벤트 핸들러에 해당하는 동작과 지역 상태.
//
// 원본 핸들러 → 동작
//   머리 단추 onclick (86-96행: open = !open, 열리면 onOpen, 닫히면 onClose)                       → toggleOpen
//   지우기 단추 onclick (97-107행: alertConfirm 뒤 onClose·onRemove)                              → remove
//   이름 칸 bind:value + onchange (112-114행: comment, $ReloadGUIPointer += 1)                    → setField (field='comment')
//   종류 칸 bind:value + onchange (116-125행: type, $ReloadGUIPointer += 1)                       → setField (field='type')
//   IN 칸 bind:value (127행: in)                                                                  → setField (field='in')
//   OUT 칸 bind:value + onInput (129-131행: out, $ReloadGUIPointer += 1)                          → setField (field='out')
//   플래그 단추 onclick (144-146행: toggleFlag)                                                   → toggleFlag
//   순서 칸 onChange (154-156행: changeOrder(parseInt(value)))                                    → changeOrder
//   Custom Flag 체크 bind:check + onChange (161-165행: ableFlag, 비어 있으면 flag='g')             → setAbleFlag
//
// 원본의 value 는 부모(RegexList)가 bind:value={value[i]} 로 묶은 DB 의 스크립트다. 서버판은 요소의 동작 인자에
// 이 스크립트가 DB 어디에 있는지(source)와 그 배열 안의 순번(idx)을 싣고, 동작이 DB 에서 그 스크립트를 찾아 고친 뒤 DB 바뀜을 알린다.
//
// 원본의 $state open 은 항목마다 따로이므로 지역 상태의 항목 식별자를 source+idx 로 준다.
// 플래그의 값(문자열)과 순서 표시(<order N>)는 원본 그대로이다(카드·프리셋 호환).
import type { Database } from '../../../../domain/database'
import type { customscript } from '../../../../domain/script'
import type { Logger } from '../../../../ports/logger'
import type { LanguageTable } from '../../../../shared/lang'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry, ActionValue } from '../../../session/actions'
import type { LocalStateAccess } from '../../../session/localState'
import { callActionRef } from '../../core/callRef'
import type { ActionRef } from '../../core/callRef'
import { isRecord, parseActionRef, parseNone } from '../../core/args'
import { resolveRegexArray, sourceField } from './RegexListActions'
import type { RegexListSource } from './RegexListActions'

export const REGEX_DATA = 'lib/SideBars/Scripts/RegexData.svelte'

export const REGEX_DATA_ACTION = {
    toggleOpen: `${REGEX_DATA}#toggleOpen`,
    remove: `${REGEX_DATA}#remove`,
    setField: `${REGEX_DATA}#setField`,
    reloadGuiOnCommentChange: `${REGEX_DATA}#reloadGuiOnCommentChange`,
    reloadGuiOnOutInput: `${REGEX_DATA}#reloadGuiOnOutInput`,
    toggleFlag: `${REGEX_DATA}#toggleFlag`,
    changeOrder: `${REGEX_DATA}#changeOrder`,
    setAbleFlag: `${REGEX_DATA}#setAbleFlag`,
} as const

// 원본 RegexData.svelte:81 의 $state open. 항목마다 따로이므로 source+idx 를 항목 식별자로 쓴다.
export function regexDataItemKey(source: RegexListSource, idx: number): string {
    return JSON.stringify([source, idx])
}

export function regexDataLocalState(local: LocalStateAccess, source: RegexListSource, idx: number) {
    return {
        open: local.store(REGEX_DATA, 'open', () => false, regexDataItemKey(source, idx)),
    }
}

// source 가 가리키는 배열의 idx 번째 스크립트. 없으면 undefined.
export function resolveRegexScript(db: Database | undefined, session: Parameters<typeof resolveRegexArray>[1], source: RegexListSource, idx: number): customscript | undefined {
    if (!db) {
        return undefined
    }
    return resolveRegexArray(db, session, source)?.[idx]
}

export interface RegexDataActionDeps {
    logger: Logger
    getDatabase: () => Database
    getLanguage: () => LanguageTable
}

// 원본이 SelectInput 의 option 으로 내는 값들(브라우저가 보낼 수 있는 값의 허용 목록).
const SCRIPT_TYPES = ['editinput', 'editoutput', 'editprocess', 'editdisplay', 'edittrans', 'disabled'] as const
// 원본 RegexData.svelte:65-79 의 flags 배열(둘째 값).
const FLAGS = ['g', 'i', 'm', 'u', 's', '<move_top>', '<move_bottom>', '<repeat_back>', '<cbs>', '<no_end_nl>'] as const

type FieldName = 'comment' | 'type' | 'in' | 'out'
const FIELDS: readonly FieldName[] = ['comment', 'type', 'in', 'out']
// 원본이 $ReloadGUIPointer 를 올리던 칸 가운데 bind:value 와 같은 이벤트(change)에서 올리는 것.
// comment 는 onchange, out 은 onInput 이 따로 올리므로 여기에 없다(아래 두 동작).
const RELOAD_FIELDS: readonly FieldName[] = ['type']

function parseSource(raw: unknown): RegexListSource {
    if (!isRecord(raw)) {
        throw new ActionInputError('source 가 객체가 아니다')
    }
    if (raw.kind === 'global') {
        return { kind: 'global' }
    }
    if (raw.kind === 'preset') {
        return { kind: 'preset' }
    }
    if (raw.kind === 'character') {
        return { kind: 'character' }
    }
    if (raw.kind === 'module') {
        if (typeof raw.id !== 'string') {
            throw new ActionInputError('module id 가 글자가 아니다')
        }
        return { kind: 'module', id: raw.id }
    }
    throw new ActionInputError('source.kind 가 틀렸다')
}

function parseIndex(raw: unknown): number {
    if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0) {
        throw new ActionInputError('idx 가 0 이상의 정수가 아니다')
    }
    return raw
}

interface ItemArgs {
    source: RegexListSource
    idx: number
}

function parseItemArgs(raw: unknown): ItemArgs {
    if (!isRecord(raw)) {
        throw new ActionInputError('인자가 틀렸다')
    }
    return { source: parseSource(raw.source), idx: parseIndex(raw.idx) }
}

interface ToggleOpenArgs extends ItemArgs {
    onOpen: ActionRef | null
    onClose: ActionRef | null
}

interface RemoveArgs extends ItemArgs {
    onRemove: ActionRef | null
    onClose: ActionRef | null
}

interface SetFieldArgs extends ItemArgs {
    field: FieldName
}

interface ToggleFlagArgs extends ItemArgs {
    flag: string
}

function parseField(raw: unknown): FieldName {
    if (typeof raw !== 'string' || !(FIELDS as readonly string[]).includes(raw)) {
        throw new ActionInputError('고칠 수 없는 칸이다')
    }
    return raw as FieldName
}

function parseFlag(raw: unknown): string {
    if (typeof raw !== 'string' || !(FLAGS as readonly string[]).includes(raw)) {
        throw new ActionInputError('플래그 값이 틀렸다')
    }
    return raw
}

// 원본 31-36행: 플래그가 들어 있는지. 한 글자 플래그는 <...> 꼬리표를 뺀 글에서 찾는다.
function checkFlagContain(flag: string, matchFlag: string): boolean {
    if (flag.length === 1) {
        matchFlag = matchFlag.replace(/<(.+?)>/g, '')
    }
    return matchFlag.includes(flag)
}

// 원본 38-46행: 플래그를 켜고 끈다.
function toggleFlagValue(current: string, flag: string): string {
    if (checkFlagContain(flag, current)) {
        return current.replace(flag, '')
    }
    return current + flag
}

// 원본 48-54행: <order N> 의 N. 없으면 0.
function getOrder(flag: string): number {
    const order = flag.match(/<order (-?\d+)>/)?.[1]
    if (order === undefined || order === null) {
        return 0
    }
    return parseInt(order)
}

// 원본 56-63행: <order N> 을 바꾸거나 더한다.
function changeOrderValue(current: string, order: number): string {
    if (current.includes('<order')) {
        return current.replace(/<order (-?\d+)>/, `<order ${order}>`)
    }
    return current + `<order ${order}>`
}

// 원본: reference/src/lib/SideBars/Scripts/RegexData.svelte:86-165 (핸들러 전부)
export function registerRegexDataActions(registry: ActionRegistry, deps: RegexDataActionDeps): void {
    const A = REGEX_DATA_ACTION

    // 원본 86-96행
    registry.register<ToggleOpenArgs, null>({
        name: A.toggleOpen,
        touchesDatabase: false,
        parseArgs(raw) {
            const base = parseItemArgs(raw)
            return { ...base, onOpen: parseActionRef((raw as Record<string, unknown>).onOpen), onClose: parseActionRef((raw as Record<string, unknown>).onClose) }
        },
        parseInput: parseNone,
        async run({ session, args }) {
            const open = regexDataLocalState(session.local, args.source, args.idx).open
            open.set(!open.get())
            if (open.get()) {
                await callActionRef(registry, deps.logger, session, 'RegexData', args.onOpen, null)
            } else {
                await callActionRef(registry, deps.logger, session, 'RegexData', args.onClose, null)
            }
        },
    })

    // 원본 97-107행
    registry.register<RemoveArgs, null>({
        name: A.remove,
        parseArgs(raw) {
            const base = parseItemArgs(raw)
            return { ...base, onRemove: parseActionRef((raw as Record<string, unknown>).onRemove), onClose: parseActionRef((raw as Record<string, unknown>).onClose) }
        },
        parseInput: parseNone,
        async run({ session, args }) {
            const script = resolveRegexScript(deps.getDatabase(), session, args.source, args.idx)
            if (!script) {
                return
            }
            const d = await session.dialog.alertConfirm(deps.getLanguage().removeConfirm + script.comment)
            if (!d) {
                return
            }
            const open = regexDataLocalState(session.local, args.source, args.idx).open
            if (!open.get()) {
                await callActionRef(registry, deps.logger, session, 'RegexData', args.onClose, null)
            }
            await callActionRef(registry, deps.logger, session, 'RegexData', args.onRemove, null)
        },
    })

    // 원본 112-131행 (comment·type·in·out 의 bind:value). comment·type·out 은 $ReloadGUIPointer 도 올린다.
    registry.register<SetFieldArgs, ActionValue>({
        name: A.setField,
        parseArgs(raw) {
            const base = parseItemArgs(raw)
            return { ...base, field: parseField((raw as Record<string, unknown>).field) }
        },
        parseInput: (raw) => {
            if (typeof raw !== 'string') {
                throw new ActionInputError('글이 아니다')
            }
            return raw
        },
        run({ session, args, input, notifyDatabaseChanged }) {
            const script = resolveRegexScript(deps.getDatabase(), session, args.source, args.idx)
            if (!script) {
                return
            }
            if (args.field === 'type') {
                if (!(SCRIPT_TYPES as readonly string[]).includes(input as string)) {
                    return
                }
            }
            script[args.field] = input as string
            if (RELOAD_FIELDS.includes(args.field)) {
                session.stores.ReloadGUIPointer.set(session.stores.ReloadGUIPointer.get() + 1)
            }
            notifyDatabaseChanged(sourceField(args.source))
        },
    })

    // 원본 112-114행의 onchange (이름 칸). $ReloadGUIPointer += 1.
    registry.register<null, ActionValue>({
        name: A.reloadGuiOnCommentChange,
        parseArgs: parseNone,
        touchesDatabase: false,
        run({ session }) {
            session.stores.ReloadGUIPointer.set(session.stores.ReloadGUIPointer.get() + 1)
        },
    })

    // 원본 129-131행의 onInput (OUT 칸). $ReloadGUIPointer += 1.
    registry.register<null, ActionValue>({
        name: A.reloadGuiOnOutInput,
        parseArgs: parseNone,
        touchesDatabase: false,
        run({ session }) {
            session.stores.ReloadGUIPointer.set(session.stores.ReloadGUIPointer.get() + 1)
        },
    })

    // 원본 144-146행 (플래그 단추). 플래그를 켜고 끈다.
    registry.register<ToggleFlagArgs, null>({
        name: A.toggleFlag,
        parseArgs(raw) {
            const base = parseItemArgs(raw)
            return { ...base, flag: parseFlag((raw as Record<string, unknown>).flag) }
        },
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const script = resolveRegexScript(deps.getDatabase(), session, args.source, args.idx)
            if (!script) {
                return
            }
            script.flag = toggleFlagValue(script.flag ?? '', args.flag)
            notifyDatabaseChanged(sourceField(args.source))
        },
    })

    // 원본 154-156행 (순서 칸). <order N> 을 바꾸거나 더한다.
    registry.register<ItemArgs, string>({
        name: A.changeOrder,
        parseArgs: parseItemArgs,
        parseInput: (raw) => {
            if (typeof raw !== 'string') {
                throw new ActionInputError('글이 아니다')
            }
            return raw
        },
        run({ session, args, input, notifyDatabaseChanged }) {
            const script = resolveRegexScript(deps.getDatabase(), session, args.source, args.idx)
            if (!script) {
                return
            }
            // 원본 155행: changeOrder(parseInt(e.currentTarget.value)). 빈 칸이면 parseInt 가 NaN 이고 그대로 <order NaN> 이 된다.
            script.flag = changeOrderValue(script.flag ?? '', parseInt(input))
            notifyDatabaseChanged(sourceField(args.source))
        },
    })

    // 원본 161-165행 (Custom Flag 체크). ableFlag 를 넣고, flag 가 비어 있으면 'g' 로 채운다.
    registry.register<ItemArgs, boolean>({
        name: A.setAbleFlag,
        parseArgs: parseItemArgs,
        parseInput: (raw) => {
            if (typeof raw !== 'boolean') {
                throw new ActionInputError('참/거짓이 아니다')
            }
            return raw
        },
        run({ session, args, input, notifyDatabaseChanged }) {
            const script = resolveRegexScript(deps.getDatabase(), session, args.source, args.idx)
            if (!script) {
                return
            }
            script.ableFlag = input
            if (!script.flag) {
                script.flag = 'g'
            }
            notifyDatabaseChanged(sourceField(args.source))
        },
    })
}

// 원본의 getOrder 를 화면이 쓴다(순서 칸의 지금 값).
export { getOrder }
