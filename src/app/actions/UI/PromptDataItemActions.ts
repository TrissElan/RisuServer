// 프롬프트 템플릿 항목(원본 reference/src/lib/UI/PromptDataItem.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본의 promptItem 은 부모(PromptSettings)가 bind:promptItem={DBState.db.promptTemplate[순번]} 으로 묶은 값이다. 항목 안의 값을 고치면 DB 의 그 항목이 제자리에서 바뀐다.
// 서버판은 요소의 동작 인자에 그 순번(currentIndex)을 싣고, 동작이 DB 의 promptTemplate[순번] 을 고친 뒤 DB 바뀜을 알린다.
// 순번의 항목이 없거나 그 동작이 다룰 수 없는 종류이면(화면과 서버의 상태가 어긋난 채 눌린 경우) 무시한다.
//
// 원본 핸들러 → 동작
//   헤더 onclick (220-229행: 열린 항목 순번 집합에 이 순번을 넣거나 뺀다)               → toggleOpen (부모의 bind 동작 bindOpenedItemIndices 를 새 순번 목록으로 부른다)
//   헤더 ondragstart (202-215행의 draggedIndex = currentIndex)                           → dragStart (bindDraggedIndex)
//   헤더 ondragend (216-219행: draggedIndex, dragOverIndex = -1)                          → dragEnd (bindDraggedIndex, bindDragOverIndex)
//   바깥 칸 ondragover (167-186행: 위·아래 절반으로 dragOverIndex)                         → dragOver (bindDragOverIndex)
//   맨 위 줄과 바깥 칸의 ondrop (139-146행, 188-196행: 항목 끌기이면 onDrop())            → drop
//   이름 칸 bind:value (250행)                                                           → setName
//   종류 칸 bind:value + onchange (252-271행)                                             → setType (같은 change 이벤트의 둘을 한 동작에서 차례로 한다)
//   특별 종류 칸 bind:value (288행)                                                       → setType2
//   프롬프트 글 칸 bind:value (294, 304행)                                                → setText
//   역할 칸 bind:value (296, 310행)                                                       → setRole
//   깊이 칸 bind:value (308행)                                                            → setDepth
//   범위 시작 칸 bind:value (320행)                                                       → setRangeStart
//   범위 끝 칸 bind:value (330행)                                                         → setRangeEnd
//   '채팅 끝까지' 체크 칸 onChange (324-336행: rangeEnd 를 0 또는 'end' 로)                → setUntilChatEnd
//   chatAsOriginalOnSystem 체크 칸 bind:check (338행)                                     → setChatAsOriginalOnSystem
//   '고급' 체크 칸 onChange={chatPromptChange} (341행)                                    → chatPromptChange
//   기본 글 칸 bind:value (345행)                                                         → setDefaultText
//   안쪽 형식 글 칸 bind:value (356행)                                                    → setInnerFormat
//   '사용자 안쪽 형식' 체크 칸 onChange (349-353행, 357-361행)                             → enableInnerFormat, disableInnerFormat
//   블록 역할 칸 onchange (366-370행)                                                     → setRole2
// 삭제·위로·아래로 단추(232-244행)는 부모의 콜백을 부르기만 하므로 요소에 부모의 동작 참조를 바로 단다(동작 없음).
//
// 끌기에서 브라우저가 하는 일(markPromptDrag 의 dataTransfer.setData·effectAllowed, 끌기 중 dropEffect)은 요소의 data-client 말투(drag-set-data, drop-effect)가 한다.
// 항목 끌기인지 가리는 것(isPromptDrag)은 요소의 data-dragtype 조건이 하고(파일을 끌어다 놓는 것은 막지도 멈추지도 않아 App 의 파일 가져오기에 닿는다), 서버도 입력의 종류 목록으로 한 번 더 가린다.
// dragOver 의 위·아래 절반은 요소의 위치와 높이(data-measure="self" 의 top, height)로 가른다.
import type { Database } from '../../../domain/database'
import type { Logger } from '../../../ports/logger'
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import { callActionRef } from '../core/callRef'
import { isRecord, parseActionRef, parseBoolean, parseInputMeasures, parseNullableNumber, parseText, parseNone, requireMeasure } from '../core/args'
import type { ActionRef } from '../core/callRef'
import {
    PROMPT_ITEM_TYPES,
    applyChatPromptChange,
    applyPromptTypeChange,
    dragOverIndexFor,
    hasPromptBlockRole,
    isPromptDrag,
    toggleOpenedIndices,
} from './promptDataItemModel'
import type { EditablePromptItem } from './promptDataItemModel'

export const PROMPT_DATA_ITEM = 'lib/UI/PromptDataItem.svelte'

export const PROMPT_DATA_ITEM_ACTION = {
    toggleOpen: `${PROMPT_DATA_ITEM}#toggleOpen`,
    dragStart: `${PROMPT_DATA_ITEM}#dragStart`,
    dragEnd: `${PROMPT_DATA_ITEM}#dragEnd`,
    dragOver: `${PROMPT_DATA_ITEM}#dragOver`,
    drop: `${PROMPT_DATA_ITEM}#drop`,
    setName: `${PROMPT_DATA_ITEM}#setName`,
    setType: `${PROMPT_DATA_ITEM}#setType`,
    setType2: `${PROMPT_DATA_ITEM}#setType2`,
    setText: `${PROMPT_DATA_ITEM}#setText`,
    setRole: `${PROMPT_DATA_ITEM}#setRole`,
    setDepth: `${PROMPT_DATA_ITEM}#setDepth`,
    setRangeStart: `${PROMPT_DATA_ITEM}#setRangeStart`,
    setRangeEnd: `${PROMPT_DATA_ITEM}#setRangeEnd`,
    setUntilChatEnd: `${PROMPT_DATA_ITEM}#setUntilChatEnd`,
    setChatAsOriginalOnSystem: `${PROMPT_DATA_ITEM}#setChatAsOriginalOnSystem`,
    chatPromptChange: `${PROMPT_DATA_ITEM}#chatPromptChange`,
    setDefaultText: `${PROMPT_DATA_ITEM}#setDefaultText`,
    setInnerFormat: `${PROMPT_DATA_ITEM}#setInnerFormat`,
    enableInnerFormat: `${PROMPT_DATA_ITEM}#enableInnerFormat`,
    disableInnerFormat: `${PROMPT_DATA_ITEM}#disableInnerFormat`,
    setRole2: `${PROMPT_DATA_ITEM}#setRole2`,
} as const

export interface PromptDataItemActionDeps {
    logger: Logger
    getDatabase: () => Database
}

function parseIndex(raw: unknown, name: string): number {
    if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0) {
        throw new ActionInputError(`${name} 가 0 이상의 정수가 아니다`)
    }
    return raw
}

function parseInteger(raw: unknown, name: string): number {
    if (typeof raw !== 'number' || !Number.isInteger(raw)) {
        throw new ActionInputError(`${name} 가 정수가 아니다`)
    }
    return raw
}

interface IndexArgs {
    index: number
}

function parseIndexArgs(raw: unknown): IndexArgs {
    if (!isRecord(raw)) {
        throw new ActionInputError('인자가 틀렸다')
    }
    return { index: parseIndex(raw.index, 'index') }
}

function oneOf<T extends string>(allowed: readonly T[], what: string): (raw: unknown) => T {
    return (raw) => {
        if (typeof raw !== 'string' || !(allowed as readonly string[]).includes(raw)) {
            throw new ActionInputError(`${what} 의 값이 틀렸다`)
        }
        return raw as T
    }
}

// 항목 고치는 동작 하나를 등록한다. allowed 는 이 동작이 다룰 수 있는 항목 종류의 판정이다.
function registerEdit<I>(
    registry: ActionRegistry,
    deps: PromptDataItemActionDeps,
    def: {
        name: string
        parseInput: (raw: unknown) => I
        allowed: (item: EditablePromptItem) => boolean
        apply: (item: EditablePromptItem, input: I) => void
    },
): void {
    registry.register<IndexArgs, I>({
        name: def.name,
        parseArgs: parseIndexArgs,
        parseInput: def.parseInput,
        run({ args, input, notifyDatabaseChanged }) {
            const item = deps.getDatabase().promptTemplate?.[args.index] as unknown as EditablePromptItem | undefined
            if (!item || !def.allowed(item)) {
                return
            }
            def.apply(item, input)
            notifyDatabaseChanged('promptTemplate')
        },
    })
}

const isPlainKind = (item: EditablePromptItem) => item.type === 'plain' || item.type === 'jailbreak' || item.type === 'cot'
const isChat = (item: EditablePromptItem) => item.type === 'chat'
const isCache = (item: EditablePromptItem) => item.type === 'cache'

interface DragFieldsInput {
    types: string[]
}

function parseTypes(raw: unknown): string[] {
    if (!isRecord(raw) || !isRecord(raw.fields)) {
        throw new ActionInputError('끌기 입력이 틀렸다')
    }
    const types = raw.fields.dataTransferTypes
    if (!Array.isArray(types) || !types.every((t) => typeof t === 'string')) {
        throw new ActionInputError('dataTransferTypes 가 글 목록이 아니다')
    }
    return types as string[]
}

// 끌기 이벤트의 입력: { value, fields: { dataTransferTypes } }
function parseDragInput(raw: unknown): DragFieldsInput {
    return { types: parseTypes(raw) }
}

interface DragOverInput extends DragFieldsInput {
    clientY: number
    rectTop: number
    rectHeight: number
}

// dragover 의 입력: { value, fields: { dataTransferTypes, clientY }, measures: { self: { top, height, ... } } }
function parseDragOverInput(raw: unknown): DragOverInput {
    const types = parseTypes(raw)
    const clientY = (raw as { fields: Record<string, unknown> }).fields.clientY
    if (typeof clientY !== 'number' || !Number.isFinite(clientY)) {
        throw new ActionInputError('clientY 가 숫자가 아니다')
    }
    const self = requireMeasure(parseInputMeasures(raw), 'self')
    return { types, clientY, rectTop: self.top, rectHeight: self.height }
}

interface ToggleOpenArgs {
    index: number
    isOpened: boolean
    openedItemIndices: number[]
    bindOpenedItemIndices: ActionRef | null
}

interface DragStartArgs {
    index: number
    bindDraggedIndex: ActionRef | null
}

interface DragEndArgs {
    bindDraggedIndex: ActionRef | null
    bindDragOverIndex: ActionRef | null
}

interface DragOverArgs {
    index: number
    draggedIndex: number
    bindDragOverIndex: ActionRef | null
}

interface DropArgs {
    onDrop: ActionRef | null
}

export function registerPromptDataItemActions(registry: ActionRegistry, deps: PromptDataItemActionDeps): void {
    // 원본 220-229행
    registry.register<ToggleOpenArgs, null>({
        name: PROMPT_DATA_ITEM_ACTION.toggleOpen,
        parseArgs(raw) {
            if (!isRecord(raw) || typeof raw.isOpened !== 'boolean' || !Array.isArray(raw.openedItemIndices)) {
                throw new ActionInputError('인자가 틀렸다')
            }
            return {
                index: parseInteger(raw.index, 'index'),
                isOpened: raw.isOpened,
                openedItemIndices: raw.openedItemIndices.map((n) => parseInteger(n, 'openedItemIndices')),
                bindOpenedItemIndices: parseActionRef(raw.bindOpenedItemIndices),
            }
        },
        parseInput: parseNone,
        async run({ session, args }) {
            await callActionRef(registry, deps.logger, session, 'PromptDataItem', args.bindOpenedItemIndices, toggleOpenedIndices(args.openedItemIndices, args.index, args.isOpened))
        },
    })

    // 원본 202-215행의 draggedIndex = currentIndex
    registry.register<DragStartArgs, null>({
        name: PROMPT_DATA_ITEM_ACTION.dragStart,
        parseArgs(raw) {
            if (!isRecord(raw)) {
                throw new ActionInputError('인자가 틀렸다')
            }
            return { index: parseInteger(raw.index, 'index'), bindDraggedIndex: parseActionRef(raw.bindDraggedIndex) }
        },
        parseInput: parseNone,
        async run({ session, args }) {
            await callActionRef(registry, deps.logger, session, 'PromptDataItem', args.bindDraggedIndex, args.index)
        },
    })

    // 원본 216-219행
    registry.register<DragEndArgs, null>({
        name: PROMPT_DATA_ITEM_ACTION.dragEnd,
        parseArgs(raw) {
            if (!isRecord(raw)) {
                throw new ActionInputError('인자가 틀렸다')
            }
            return { bindDraggedIndex: parseActionRef(raw.bindDraggedIndex), bindDragOverIndex: parseActionRef(raw.bindDragOverIndex) }
        },
        parseInput: parseNone,
        async run({ session, args }) {
            await callActionRef(registry, deps.logger, session, 'PromptDataItem', args.bindDraggedIndex, -1)
            await callActionRef(registry, deps.logger, session, 'PromptDataItem', args.bindDragOverIndex, -1)
        },
    })

    // 원본 167-186행. 항목 끌기가 아니면 아무것도 하지 않고, 끄는 항목이 없거나 자기 자신이면 순번을 바꾸지 않는다.
    // 위·아래 절반은 브라우저가 재어 보낸 요소의 위치와 높이로 가른다.
    registry.register<DragOverArgs, DragOverInput>({
        name: PROMPT_DATA_ITEM_ACTION.dragOver,
        parseArgs(raw) {
            if (!isRecord(raw)) {
                throw new ActionInputError('인자가 틀렸다')
            }
            return { index: parseInteger(raw.index, 'index'), draggedIndex: parseInteger(raw.draggedIndex, 'draggedIndex'), bindDragOverIndex: parseActionRef(raw.bindDragOverIndex) }
        },
        parseInput: parseDragOverInput,
        async run({ session, args, input }) {
            if (!isPromptDrag(input.types)) {
                return
            }
            if (args.draggedIndex === -1 || args.draggedIndex === args.index) {
                return
            }
            const next = dragOverIndexFor({ currentIndex: args.index, clientY: input.clientY, rectTop: input.rectTop, rectHeight: input.rectHeight })
            await callActionRef(registry, deps.logger, session, 'PromptDataItem', args.bindDragOverIndex, next)
        },
    })

    // 원본 139-146행, 188-196행
    registry.register<DropArgs, DragFieldsInput>({
        name: PROMPT_DATA_ITEM_ACTION.drop,
        parseArgs(raw) {
            if (!isRecord(raw)) {
                throw new ActionInputError('인자가 틀렸다')
            }
            return { onDrop: parseActionRef(raw.onDrop) }
        },
        parseInput: parseDragInput,
        async run({ session, args, input }) {
            if (!isPromptDrag(input.types)) {
                return
            }
            await callActionRef(registry, deps.logger, session, 'PromptDataItem', args.onDrop, null)
        },
    })

    // 원본 250행. TextInput 의 bind:value 는 입력한 글 그대로이다.
    registerEdit(registry, deps, {
        name: PROMPT_DATA_ITEM_ACTION.setName,
        parseInput: parseText,
        allowed: () => true,
        apply: (item, value) => { item.name = value },
    })

    // 원본 252-271행. bind:value 가 type 을 먼저 바꾸고, 이어서 onchange 가 종류에 맞게 다른 값을 맞춘다.
    registerEdit<string>(registry, deps, {
        name: PROMPT_DATA_ITEM_ACTION.setType,
        parseInput: oneOf(PROMPT_ITEM_TYPES, '항목 종류'),
        allowed: () => true,
        apply: (item, value) => {
            item.type = value
            applyPromptTypeChange(item)
        },
    })

    // 원본 288행
    registerEdit(registry, deps, {
        name: PROMPT_DATA_ITEM_ACTION.setType2,
        parseInput: oneOf(['normal', 'main', 'globalNote'] as const, '특별 종류'),
        allowed: isPlainKind,
        apply: (item, value) => { item.type2 = value },
    })

    // 원본 294행, 304행
    registerEdit(registry, deps, {
        name: PROMPT_DATA_ITEM_ACTION.setText,
        parseInput: parseText,
        allowed: (item) => isPlainKind(item) || item.type === 'chatML',
        apply: (item, value) => { item.text = value },
    })

    // 원본 296행(user·bot·system), 310행(all·user·assistant·system)
    registerEdit<string>(registry, deps, {
        name: PROMPT_DATA_ITEM_ACTION.setRole,
        parseInput: oneOf(['user', 'bot', 'system', 'assistant', 'all'] as const, '역할'),
        allowed: (item) => isPlainKind(item) || isCache(item),
        apply: (item, value) => {
            const allowed = isCache(item) ? ['all', 'user', 'assistant', 'system'] : ['user', 'bot', 'system']
            if (allowed.includes(value)) {
                item.role = value
            }
        },
    })

    // 원본 308행. 숫자 칸을 비우면 bind 는 null 을 넣는다.
    registerEdit(registry, deps, {
        name: PROMPT_DATA_ITEM_ACTION.setDepth,
        parseInput: (raw) => parseNullableNumber(raw, 'depth'),
        allowed: isCache,
        apply: (item, value) => { item.depth = value },
    })

    // 원본 320행
    registerEdit(registry, deps, {
        name: PROMPT_DATA_ITEM_ACTION.setRangeStart,
        parseInput: (raw) => parseNullableNumber(raw, 'rangeStart'),
        allowed: isChat,
        apply: (item, value) => { item.rangeStart = value },
    })

    // 원본 330행
    registerEdit(registry, deps, {
        name: PROMPT_DATA_ITEM_ACTION.setRangeEnd,
        parseInput: (raw) => parseNullableNumber(raw, 'rangeEnd'),
        allowed: isChat,
        apply: (item, value) => { item.rangeEnd = value },
    })

    // 원본 324-336행. 체크 칸이 지금 켜져 있으면(rangeEnd 가 'end') 끄면서 0 을, 꺼져 있으면 켜면서 'end' 를 넣는다. 어느 쪽인지는 그릴 때 인자에 싣는다.
    registry.register<{ index: number, untilEnd: boolean }, boolean>({
        name: PROMPT_DATA_ITEM_ACTION.setUntilChatEnd,
        parseArgs(raw) {
            if (!isRecord(raw) || typeof raw.untilEnd !== 'boolean') {
                throw new ActionInputError('인자가 틀렸다')
            }
            return { index: parseIndex(raw.index, 'index'), untilEnd: raw.untilEnd }
        },
        parseInput: parseBoolean,
        run({ args, notifyDatabaseChanged }) {
            const item = deps.getDatabase().promptTemplate?.[args.index] as unknown as EditablePromptItem | undefined
            if (!item || !isChat(item)) {
                return
            }
            item.rangeEnd = args.untilEnd ? 'end' : 0
            notifyDatabaseChanged('promptTemplate')
        },
    })

    // 원본 338행
    registerEdit(registry, deps, {
        name: PROMPT_DATA_ITEM_ACTION.setChatAsOriginalOnSystem,
        parseInput: parseBoolean,
        allowed: isChat,
        apply: (item, value) => { item.chatAsOriginalOnSystem = value },
    })

    // 원본 341행(체크 칸이 부르는 값은 쓰지 않는다)
    registerEdit(registry, deps, {
        name: PROMPT_DATA_ITEM_ACTION.chatPromptChange,
        parseInput: parseBoolean,
        allowed: isChat,
        apply: (item) => { applyChatPromptChange(item) },
    })

    // 원본 345행
    registerEdit(registry, deps, {
        name: PROMPT_DATA_ITEM_ACTION.setDefaultText,
        parseInput: parseText,
        allowed: (item) => item.type === 'authornote',
        apply: (item, value) => { item.defaultText = value },
    })

    // 원본 356행
    registerEdit(registry, deps, {
        name: PROMPT_DATA_ITEM_ACTION.setInnerFormat,
        parseInput: parseText,
        allowed: hasPromptBlockRole,
        apply: (item, value) => { item.innerFormat = value },
    })

    // 원본 349-353행
    registerEdit(registry, deps, {
        name: PROMPT_DATA_ITEM_ACTION.enableInnerFormat,
        parseInput: parseBoolean,
        allowed: hasPromptBlockRole,
        apply: (item) => { item.innerFormat = '{{slot}}' },
    })

    // 원본 357-361행(원본은 null 을 넣는다)
    registerEdit(registry, deps, {
        name: PROMPT_DATA_ITEM_ACTION.disableInnerFormat,
        parseInput: parseBoolean,
        allowed: hasPromptBlockRole,
        apply: (item) => { item.innerFormat = null },
    })

    // 원본 366-370행
    registerEdit(registry, deps, {
        name: PROMPT_DATA_ITEM_ACTION.setRole2,
        parseInput: oneOf(['user', 'bot', 'system'] as const, '블록 역할'),
        allowed: hasPromptBlockRole,
        apply: (item, value) => { item.role2 = value },
    })
}
