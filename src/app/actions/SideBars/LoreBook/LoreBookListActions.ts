// 로어북 목록(원본 reference/src/lib/SideBars/LoreBook/LoreBookList.svelte)의 이벤트 핸들러에 해당하는 동작과, 이 목록이 들고 있는 상태.
//
// 원본 핸들러 → 동작
//   LoreBookData 의 onOpen/onClose (316-343행: openedRefs 에 항목을 넣거나 뺀다)                 → open, close
//   LoreBookData 의 onRemove (374-403, 425-454, 476-505행: 항목을 지우고 폴더면 자식까지 지운다)  → remove
//   SortableJS onEnd (124-295행: 끌어 놓은 자리로 배열을 다시 만든다)                              → drop, dropContainer
//
// 끌어서 순서 바꾸기(SortableJS). 원본은 sortablejs 가 끄는 동안 DOM 의 요소를 직접 옮기고, onEnd 가 끝난 뒤의 DOM 순서(data-risu-idx)를 읽는다.
// 서버판은 끌기를 요소의 dragstart·dragover·drop 으로 받고(브라우저 일은 data-client 말투), 놓은 자리를 요소의 위치(data-measure="self")와 clientY 로 가른다.
// 원본의 onEnd 가 배열을 다시 만드는 식(4-1~4-4)은 applyLoreBookMove 에 그대로 옮겼다.
// 원본의 SortableJS 시각 표시(chosenClass·ghostClass)는 HTML5 끌기로는 나오지 않는다(보고에 적었다).
//
// 배열의 출처(source). 원본은 props(externalLoreBooks)나 DBState.db 의 캐릭터·전역 로어북을 읽는다. 서버판은 그 자리를 서술자로 받아 DB 에서 다시 찾는다.
//   { kind: 'character', submenu: 0 }  → db.characters[selectedCharID].globalLore
//   { kind: 'character', submenu: 1 }  → db.characters[selectedCharID].chats[chatPage].localLore
//   { kind: 'module', id }             → db.modules[id].lorebook (원본 ModuleMenu 의 externalLoreBooks)
//   { kind: 'global' }                 → db.loreBook[loreBookPage].data (원본 globalMode. 화면은 아무것도 그리지 않는다)
import type { Database } from '../../../../domain/database'
import type { loreBook } from '../../../../domain/lorebook'
import type { Logger } from '../../../../ports/logger'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import type { LocalStateAccess } from '../../../session/localState'
import type { Session } from '../../../session/session'
import { isRecord, parseBoolean, parseInputMeasures, parseNone, requireMeasure } from '../../core/args'

export const LOREBOOK_LIST = 'lib/SideBars/LoreBook/LoreBookList.svelte'

export const LOREBOOK_LIST_ACTION = {
    open: `${LOREBOOK_LIST}#open`,
    close: `${LOREBOOK_LIST}#close`,
    remove: `${LOREBOOK_LIST}#remove`,
    drop: `${LOREBOOK_LIST}#drop`,
    dropContainer: `${LOREBOOK_LIST}#dropContainer`,
} as const

// 끄는 것이 로어북 항목의 끌기임을 알리는 끌기 데이터 종류. 원본에는 없다(sortablejs 는 'Text' 만 넣는다). 다른 끌기(글, 파일)와 가리려고 서버판이 더했다.
export const LOREBOOK_DRAG_TYPE = 'application/x-risu-lorebook-drag'

// 배열의 출처. 화면과 동작이 함께 쓴다.
export type LoreBookSource =
    | { kind: 'character', submenu: 0 | 1 }
    | { kind: 'module', id: string }
    | { kind: 'global' }

// 원본: reference/src/lib/SideBars/LoreBook/LoreBookList.svelte:302-343 의 $state openedRefs(열린 항목의 집합).
// 서버판은 객체 참조 대신 배열 순번을 들고 있는다. 목록 하나(부모 목록과 폴더의 자식 목록)마다 따로이다.
export function loreBookListLocalState(local: LocalStateAccess, instance: string) {
    return {
        openedIndices: local.store<number[]>(LOREBOOK_LIST, 'openedIndices', () => [], instance),
    }
}

// 목록 하나를 가리키는 이름. 같은 배열이라도 부모 목록(showFolder='')과 폴더의 자식 목록(showFolder=폴더 key)은 다른 목록이다.
export function loreBookListInstance(source: LoreBookSource, showFolder: string): string {
    return JSON.stringify([source, showFolder])
}

// 원본: reference/src/lib/SideBars/LoreBook/LoreBookList.svelte:171-186 (currentArray 를 고르는 식)
export function resolveLoreBookArray(db: Database, session: Session, source: LoreBookSource): loreBook[] | null {
    if (source.kind === 'module') {
        return db.modules.find((m) => m.id === source.id)?.lorebook ?? null
    }
    if (source.kind === 'global') {
        return db.loreBook?.[db.loreBookPage]?.data ?? null
    }
    const char = db.characters[session.stores.selectedCharID.get()]
    if (!char) {
        return null
    }
    if (source.submenu === 1) {
        return char.chats?.[char.chatPage]?.localLore ?? null
    }
    return char.globalLore ?? null
}

// 원본이 배열을 바꾼 뒤 알리던 DB 필드. 캐릭터의 로어북은 characters, 모듈의 것은 modules, 전역 로어북은 loreBook 이다.
export function sourceField(source: LoreBookSource): string {
    if (source.kind === 'module') {
        return 'modules'
    }
    if (source.kind === 'global') {
        return 'loreBook'
    }
    return 'characters'
}

// 원본: reference/src/lib/SideBars/LoreBook/LoreBookList.svelte:197-277 (4-1~4-3-2. 배열을 다시 만드는 식)
// 끌어 놓은 항목을 oldIndex 에서 빼 newIndex 에 넣고, 폴더 바로 뒤에 그 폴더의 항목을 모은다. 할 일이 없으면 null.
export function applyLoreBookMove(array: loreBook[], sourceFolder: string, targetFolder: string, oldIndex: number, newIndex: number): loreBook[] | null {
    const movedItem = array[oldIndex]
    if (!movedItem) {
        return null
    }
    const newArray = [...array]
    const updatedMovedItem = { ...movedItem }
    let moveFolder = false
    if (sourceFolder !== targetFolder) {
        if (targetFolder) {
            updatedMovedItem.folder = targetFolder
        } else {
            delete updatedMovedItem.folder
        }
        moveFolder = true
    }
    let finalNewIndex = newIndex
    if (moveFolder && oldIndex < newIndex) {
        finalNewIndex -= 1
    }
    newArray.splice(oldIndex, 1)
    let adjustedFinalIndex = finalNewIndex
    if (adjustedFinalIndex > newArray.length) {
        adjustedFinalIndex = newArray.length
    }
    newArray.splice(adjustedFinalIndex, 0, updatedMovedItem)
    // 폴더 바로 뒤에 그 폴더의 항목을 모은다(원본 4-3-2).
    const sortedArray: loreBook[] = []
    const processedItems = new Set<loreBook>()
    for (const item of newArray) {
        if (processedItems.has(item)) {
            continue
        }
        sortedArray.push(item)
        processedItems.add(item)
        if (item.mode === 'folder') {
            for (const subItem of newArray) {
                if (processedItems.has(subItem)) {
                    continue
                }
                if (subItem.folder === item.key) {
                    sortedArray.push(subItem)
                    processedItems.add(subItem)
                }
            }
        }
    }
    newArray.splice(0, newArray.length, ...sortedArray)
    return newArray
}

// 지운 순번들을 빼고 남은 열린 순번을 새 배열 순번으로 옮긴다.
function remapAfterRemove(opened: number[], removed: number[]): number[] {
    const result: number[] = []
    for (const idx of opened) {
        if (removed.includes(idx)) {
            continue
        }
        let shift = 0
        for (const r of removed) {
            if (r < idx) {
                shift++
            }
        }
        result.push(idx - shift)
    }
    return result
}

// 다시 만든 배열에서 같은 객체의 새 순번으로 열린 순번을 옮긴다. 끌린 항목은 복사본이라 열린 집합에서 빠진다(끌기는 상세가 열려 있으면 꺼져 있어 문제되지 않는다).
function remapAfterMove(opened: number[], oldArray: loreBook[], newArray: loreBook[]): number[] {
    const result: number[] = []
    for (const idx of opened) {
        const obj = oldArray[idx]
        if (!obj) {
            continue
        }
        const newIdx = newArray.indexOf(obj)
        if (newIdx >= 0) {
            result.push(newIdx)
        }
    }
    return result
}

export interface LoreBookListActionDeps {
    logger: Logger
    getDatabase: () => Database
}

function parseIndex(raw: unknown): number {
    if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0) {
        throw new ActionInputError('index 가 0 이상의 정수가 아니다')
    }
    return raw
}

function parseShowFolder(raw: unknown): string {
    return typeof raw === 'string' ? raw : ''
}

function parseSource(raw: unknown): LoreBookSource {
    if (!isRecord(raw)) {
        throw new ActionInputError('source 가 객체가 아니다')
    }
    if (raw.kind === 'module') {
        if (typeof raw.id !== 'string') {
            throw new ActionInputError('module id 가 글자가 아니다')
        }
        return { kind: 'module', id: raw.id }
    }
    if (raw.kind === 'global') {
        return { kind: 'global' }
    }
    if (raw.kind === 'character') {
        if (raw.submenu !== 0 && raw.submenu !== 1) {
            throw new ActionInputError('submenu 가 0 또는 1 이 아니다')
        }
        return { kind: 'character', submenu: raw.submenu }
    }
    throw new ActionInputError('source.kind 가 틀렸다')
}

interface IndexSourceArgs {
    index: number
    source: LoreBookSource
    showFolder: string
}

function parseIndexSourceArgs(raw: unknown): IndexSourceArgs {
    if (!isRecord(raw)) {
        throw new ActionInputError('인자가 틀렸다')
    }
    return { index: parseIndex(raw.index), source: parseSource(raw.source), showFolder: parseShowFolder(raw.showFolder) }
}

interface ContainerArgs {
    source: LoreBookSource
    showFolder: string
}

function parseContainerArgs(raw: unknown): ContainerArgs {
    if (!isRecord(raw)) {
        throw new ActionInputError('인자가 틀렸다')
    }
    return { source: parseSource(raw.source), showFolder: parseShowFolder(raw.showFolder) }
}

// 끌기 데이터(원본에는 없다. PromptDataItem 의 markPromptDrag 와 같은 JSON 모양). 끌린 항목의 배열 순번과 목록 이름을 담는다.
interface DragData {
    idx: number
    idgroup: string
}

function parseDragData(raw: unknown): DragData | null {
    if (typeof raw !== 'string') {
        return null
    }
    try {
        const parsed = JSON.parse(raw) as unknown
        if (!isRecord(parsed) || typeof parsed.idx !== 'number' || !Number.isInteger(parsed.idx) || parsed.idx < 0) {
            return null
        }
        return { idx: parsed.idx, idgroup: typeof parsed.idgroup === 'string' ? parsed.idgroup : '' }
    } catch {
        return null
    }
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

interface DropInput {
    types: string[]
    clientY: number
    dragData: string | null
    rectTop: number
    rectHeight: number
}

function parseDropInput(raw: unknown): DropInput {
    const types = parseTypes(raw)
    const fields = (raw as { fields: Record<string, unknown> }).fields
    const clientY = fields.clientY
    if (typeof clientY !== 'number' || !Number.isFinite(clientY)) {
        throw new ActionInputError('clientY 가 숫자가 아니다')
    }
    const dragData = typeof fields.dragData === 'string' ? fields.dragData : null
    const self = requireMeasure(parseInputMeasures(raw), 'self')
    return { types, clientY, dragData, rectTop: self.top, rectHeight: self.height }
}

interface DropContainerInput {
    types: string[]
    dragData: string | null
}

function parseDropContainerInput(raw: unknown): DropContainerInput {
    const types = parseTypes(raw)
    const fields = (raw as { fields: Record<string, unknown> }).fields
    const dragData = typeof fields.dragData === 'string' ? fields.dragData : null
    return { types, dragData }
}

// 원본: reference/src/lib/SideBars/LoreBook/LoreBookList.svelte:316-343, 374-403, 425-454, 476-505, 124-295 (핸들러 전부)
export function registerLoreBookListActions(registry: ActionRegistry, deps: LoreBookListActionDeps): void {
    const A = LOREBOOK_LIST_ACTION

    // 원본 316-330행 (onOpen). 열린 항목 집합에 이 순번을 넣는다.
    registry.register<IndexSourceArgs, boolean>({
        name: A.open,
        parseArgs: parseIndexSourceArgs,
        parseInput: parseBoolean,
        touchesDatabase: false,
        run({ session, args }) {
            const state = loreBookListLocalState(session.local, loreBookListInstance(args.source, args.showFolder))
            const opened = state.openedIndices.get()
            if (!opened.includes(args.index)) {
                state.openedIndices.set([...opened, args.index])
            }
        },
    })

    // 원본 331-343행 (onClose). 열린 항목 집합에서 이 순번을 뺀다.
    registry.register<IndexSourceArgs, boolean>({
        name: A.close,
        parseArgs: parseIndexSourceArgs,
        parseInput: parseBoolean,
        touchesDatabase: false,
        run({ session, args }) {
            const state = loreBookListLocalState(session.local, loreBookListInstance(args.source, args.showFolder))
            const opened = state.openedIndices.get()
            if (opened.includes(args.index)) {
                state.openedIndices.set(opened.filter((i) => i !== args.index))
            }
        },
    })

    // 원본 374-403, 425-454, 476-505행 (onRemove). 폴더면 자식까지 지운다.
    registry.register<IndexSourceArgs, null>({
        name: A.remove,
        parseArgs: parseIndexSourceArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const array = resolveLoreBookArray(db, session, args.source)
            if (!array || args.index >= array.length) {
                return
            }
            const book = array[args.index]
            const state = loreBookListLocalState(session.local, loreBookListInstance(args.source, args.showFolder))
            const opened = state.openedIndices.get()
            const withoutSelf = opened.filter((i) => i !== args.index)
            if (book.mode === 'folder') {
                const childIndices = array.map((item, i) => (item.folder === book.key ? i : -1)).filter((i) => i >= 0)
                const withoutChildren = withoutSelf.filter((i) => !childIndices.includes(i))
                const newArray = array.filter((item) => item !== book && item.folder !== book.key)
                state.openedIndices.set(remapAfterRemove(withoutChildren, [args.index, ...childIndices]))
                array.splice(0, array.length, ...newArray)
            } else {
                array.splice(args.index, 1)
                state.openedIndices.set(remapAfterRemove(withoutSelf, [args.index]))
            }
            notifyDatabaseChanged(sourceField(args.source))
        },
    })

    // 원본 124-295행 (SortableJS onEnd). 항목 위에 놓았을 때. 놓은 자리가 항목의 위쪽 절반이면 그 항목 앞에, 아래쪽 절반이면 뒤에 넣는다.
    registry.register<IndexSourceArgs, DropInput>({
        name: A.drop,
        parseArgs: parseIndexSourceArgs,
        parseInput: parseDropInput,
        run({ session, args, input, notifyDatabaseChanged }) {
            if (!input.types.includes(LOREBOOK_DRAG_TYPE)) {
                return
            }
            const drag = parseDragData(input.dragData)
            if (!drag) {
                return
            }
            const db = deps.getDatabase()
            const array = resolveLoreBookArray(db, session, args.source)
            if (!array) {
                return
            }
            const oldIndex = drag.idx
            if (oldIndex >= array.length || args.index >= array.length) {
                return
            }
            // 자기 자신 위에 놓으면 원본처럼 아무것도 하지 않는다(evt.oldIndex === evt.newIndex && evt.from === evt.to).
            if (oldIndex === args.index) {
                return
            }
            const after = input.clientY >= input.rectTop + input.rectHeight / 2
            const sourceFolder = array[oldIndex].folder ?? ''
            const targetFolder = args.showFolder
            // 원본의 newIndex: 같은 목록 안이면 옮긴 뒤의 최종 순번, 다른 목록이면 놓는 목록의 자식 순번(빼기 전)이다.
            const newIndex = sourceFolder !== targetFolder
                ? (after ? args.index + 1 : args.index)
                : (after ? args.index - (oldIndex < args.index ? 1 : 0) + 1 : args.index - (oldIndex < args.index ? 1 : 0))
            const newArray = applyLoreBookMove(array, sourceFolder, targetFolder, oldIndex, newIndex)
            if (!newArray) {
                return
            }
            const state = loreBookListLocalState(session.local, loreBookListInstance(args.source, args.showFolder))
            state.openedIndices.set(remapAfterMove(state.openedIndices.get(), array, newArray))
            array.splice(0, array.length, ...newArray)
            notifyDatabaseChanged(sourceField(args.source))
        },
    })

    // 원본 124-295행 (SortableJS onEnd). 목록의 빈 자리에 놓았을 때. 배열의 끝에 넣는다(원본의 newIndex 는 컨테이너의 자식 수 = 배열 길이).
    registry.register<ContainerArgs, DropContainerInput>({
        name: A.dropContainer,
        parseArgs: parseContainerArgs,
        parseInput: parseDropContainerInput,
        run({ session, args, input, notifyDatabaseChanged }) {
            if (!input.types.includes(LOREBOOK_DRAG_TYPE)) {
                return
            }
            const drag = parseDragData(input.dragData)
            if (!drag) {
                return
            }
            const db = deps.getDatabase()
            const array = resolveLoreBookArray(db, session, args.source)
            if (!array) {
                return
            }
            const oldIndex = drag.idx
            if (oldIndex >= array.length) {
                return
            }
            const sourceFolder = array[oldIndex].folder ?? ''
            const targetFolder = args.showFolder
            const newArray = applyLoreBookMove(array, sourceFolder, targetFolder, oldIndex, array.length)
            if (!newArray) {
                return
            }
            const state = loreBookListLocalState(session.local, loreBookListInstance(args.source, args.showFolder))
            state.openedIndices.set(remapAfterMove(state.openedIndices.get(), array, newArray))
            array.splice(0, array.length, ...newArray)
            notifyDatabaseChanged(sourceField(args.source))
        },
    })
}
