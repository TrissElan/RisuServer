// 모델 격자(원본 reference/src/lib/UI/ModelGrid.svelte)의 이벤트 핸들러에 해당하는 동작과 지역 상태.
//
// 원본 핸들러 → 동작
//   정렬 기준 단추 onclick (86행: sortField = sf.key)                          → setSortField
//   정렬 방향 단추 onclick (97행: sortDir = sd.key)                            → setSortDir
//   검색 칸 bind:value={searchQuery} (104행)                                   → setSearch
//   고정 항목 단추 onclick (117행: value = pinned.id)                          → pickPinned
//   모델 항목 단추 onclick (136행: value = item.id; onselect?.(id, displayName)) → pickItem
// 원본의 value 는 $bindable 이다. 서버판은 부모의 동작 참조(bind)에 고른 id 를 입력으로 주어 부른다. 모델 설정(DB)을 고치는 것은 그 부모의 동작이다.
// onselect(id, displayName) 는 두 값을 { id, displayName } 한 객체로 묶어 입력으로 준다.
// pickPinned 와 pickItem 은 부모의 동작을 부르므로 DB 를 고칠 수 있다(touchesDatabase 를 끄지 않는다).
import type { Logger } from '../../../../ports/logger'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import type { LocalStateAccess } from '../../../session/localState'
import { callActionRef } from '../../core/callRef'
import { isRecord, parseActionRef, parseText, parseNone } from '../../core/args'
import type { ActionRef } from '../../core/callRef'
import { parseInstance } from './modelArgs'

export const MODEL_GRID = 'lib/UI/ModelGrid.svelte'

export const MODEL_GRID_ACTION = {
    setSortField: `${MODEL_GRID}#setSortField`,
    setSortDir: `${MODEL_GRID}#setSortDir`,
    setSearch: `${MODEL_GRID}#setSearch`,
    pickPinned: `${MODEL_GRID}#pickPinned`,
    pickItem: `${MODEL_GRID}#pickItem`,
} as const

export type ModelGridSortField = 'name' | 'price' | 'provider'
export type ModelGridSortDir = 'asc' | 'desc'

const SORT_FIELDS: readonly ModelGridSortField[] = ['name', 'price', 'provider']
const SORT_DIRS: readonly ModelGridSortDir[] = ['asc', 'desc']

// 원본 ModelGrid.svelte:18-20 의 $state searchQuery, sortField, sortDir
export function modelGridLocalState(local: LocalStateAccess, instance: string) {
    return {
        searchQuery: local.store(MODEL_GRID, 'searchQuery', () => '', instance),
        sortField: local.store<ModelGridSortField>(MODEL_GRID, 'sortField', () => 'price', instance),
        sortDir: local.store<ModelGridSortDir>(MODEL_GRID, 'sortDir', () => 'asc', instance),
    }
}

interface KeyArgs<K> {
    instance: string
    key: K
}

function keyArgs<T extends string>(allowed: readonly T[], what: string): (raw: unknown) => KeyArgs<T> {
    return (raw) => {
        if (!isRecord(raw) || typeof raw.key !== 'string' || !(allowed as readonly string[]).includes(raw.key)) {
            throw new ActionInputError(`${what} 의 값이 틀렸다`)
        }
        return { instance: parseInstance(raw), key: raw.key as T }
    }
}

interface PickPinnedArgs {
    bind: ActionRef | null
    id: string
}

interface PickItemArgs {
    bind: ActionRef | null
    onselect: ActionRef | null
    id: string
    displayName: string
}

export function registerModelGridActions(registry: ActionRegistry, deps: { logger: Logger }): void {
    // 원본 86행
    registry.register<KeyArgs<ModelGridSortField>, null>({
        name: MODEL_GRID_ACTION.setSortField,
        touchesDatabase: false,
        parseArgs: keyArgs(SORT_FIELDS, '정렬 기준'),
        parseInput: parseNone,
        run({ session, args }) {
            modelGridLocalState(session.local, args.instance).sortField.set(args.key)
        },
    })

    // 원본 97행
    registry.register<KeyArgs<ModelGridSortDir>, null>({
        name: MODEL_GRID_ACTION.setSortDir,
        touchesDatabase: false,
        parseArgs: keyArgs(SORT_DIRS, '정렬 방향'),
        parseInput: parseNone,
        run({ session, args }) {
            modelGridLocalState(session.local, args.instance).sortDir.set(args.key)
        },
    })

    // 원본 104행 (TextInput 의 bind:value 는 입력한 글 그대로이다)
    registry.register<{ instance: string }, string>({
        name: MODEL_GRID_ACTION.setSearch,
        touchesDatabase: false,
        parseArgs: (raw) => ({ instance: parseInstance(raw) }),
        parseInput: (raw) => parseText(raw),
        run({ session, args, input }) {
            modelGridLocalState(session.local, args.instance).searchQuery.set(input)
        },
    })

    // 원본 117행
    registry.register<PickPinnedArgs, null>({
        name: MODEL_GRID_ACTION.pickPinned,
        parseArgs(raw) {
            if (!isRecord(raw)) {
                throw new ActionInputError('인자가 틀렸다')
            }
            return { bind: parseActionRef(raw.bind), id: parseText(raw.id) }
        },
        parseInput: parseNone,
        async run({ session, args }) {
            await callActionRef(registry, deps.logger, session, 'ModelGrid', args.bind, args.id)
        },
    })

    // 원본 136행
    registry.register<PickItemArgs, null>({
        name: MODEL_GRID_ACTION.pickItem,
        parseArgs(raw) {
            if (!isRecord(raw)) {
                throw new ActionInputError('인자가 틀렸다')
            }
            return {
                bind: parseActionRef(raw.bind),
                onselect: parseActionRef(raw.onselect),
                id: parseText(raw.id),
                displayName: parseText(raw.displayName),
            }
        },
        parseInput: parseNone,
        async run({ session, args }) {
            // value = item.id
            await callActionRef(registry, deps.logger, session, 'ModelGrid', args.bind, args.id)
            // onselect?.(item.id, item.displayName)
            await callActionRef(registry, deps.logger, session, 'ModelGrid', args.onselect, { id: args.id, displayName: args.displayName })
        },
    })
}
