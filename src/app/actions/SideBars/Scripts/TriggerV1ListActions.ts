// 트리거 V1 목록(원본 reference/src/lib/SideBars/Scripts/TriggerV1List.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   SortableJS onEnd (25-41행: 끌어 놓은 순서로 배열을 다시 만든다)                 → reorder
//   TriggerData 의 onRemove (87-91행: 그 순번을 지운다)                             → remove
//   더하기 단추 onclick (97-105행: 기본 트리거를 push 한다)                         → add
//   onOpen (46-53행: SortableJS 를 없앤다)                                          → 옮기지 않았다(브라우저 일)
//   onClose (54-59행: 열린 것이 없으면 SortableJS 를 다시 만든다)                   → 옮기지 않았다(브라우저 일)
//
// 원본의 value 는 부모(TriggerList)가 bind:value 로 묶은 DB 의 트리거 배열이다. 서버판은 locator 로 DB 에서 그 배열을 찾는다.
// locator 는 캐릭터의 triggerscript({kind:'character', charIndex}) 또는 모듈의 trigger({kind:'module', moduleId})이다.
// 새 항목의 기본값(필드 이름, 값, 모양)은 원본 핸들러가 넣는 값 그대로이다(카드·모듈 호환).
import type { Database } from '../../../../domain/database'
import type { triggerscript } from '../../../../domain/script'
import type { Logger } from '../../../../ports/logger'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import { isRecord, parseNone } from '../../core/args'

export const TRIGGER_V1_LIST = 'lib/SideBars/Scripts/TriggerV1List.svelte'

export const TRIGGER_V1_LIST_ACTION = {
    reorder: `${TRIGGER_V1_LIST}#reorder`,
    remove: `${TRIGGER_V1_LIST}#remove`,
    add: `${TRIGGER_V1_LIST}#add`,
} as const

// 이 목록이 DB 어디에 있는지. 캐릭터의 triggerscript 또는 모듈의 trigger.
export type TriggerV1ListLocator =
    | { kind: 'character', charIndex: number }
    | { kind: 'module', moduleId: string }

// 목록 하나를 가리키는 이름(영역 id·지역 상태 식별자).
export function triggerV1ListInstance(locator: TriggerV1ListLocator): string {
    return locator.kind === 'character' ? `character:${locator.charIndex}` : `module:${locator.moduleId}`
}

// locator 가 가리키는 DB 의 트리거 배열. 없으면 undefined.
export function resolveTriggerV1List(db: Database | undefined, locator: TriggerV1ListLocator): triggerscript[] | undefined {
    if (!db) {
        return undefined
    }
    if (locator.kind === 'character') {
        const char = db.characters[locator.charIndex]
        if (!char || char.type === 'group') {
            return undefined
        }
        return char.triggerscript
    }
    const module = db.modules.find((m) => m.id === locator.moduleId)
    return module?.trigger
}

// 이 목록이 든 DB 의 최상위 필드 이름(바뀜 알림에 쓴다).
export function triggerV1ListDbField(locator: TriggerV1ListLocator): string {
    return locator.kind === 'character' ? 'characters' : 'modules'
}

export interface TriggerV1ListActionDeps {
    logger: Logger
    getDatabase: () => Database
}

function parseLocator(raw: unknown): TriggerV1ListLocator {
    if (!isRecord(raw)) {
        throw new ActionInputError('locator 가 객체가 아니다')
    }
    if (raw.kind === 'character') {
        if (typeof raw.charIndex !== 'number' || !Number.isInteger(raw.charIndex) || raw.charIndex < 0) {
            throw new ActionInputError('charIndex 가 0 이상의 정수가 아니다')
        }
        return { kind: 'character', charIndex: raw.charIndex }
    }
    if (raw.kind === 'module') {
        if (typeof raw.moduleId !== 'string') {
            throw new ActionInputError('moduleId 가 글이 아니다')
        }
        return { kind: 'module', moduleId: raw.moduleId }
    }
    throw new ActionInputError('locator 의 kind 가 틀렸다')
}

function parseIndex(raw: unknown, name: string): number {
    if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0) {
        throw new ActionInputError(`${name} 가 0 이상의 정수가 아니다`)
    }
    return raw
}

interface LocatorArgs {
    locator: TriggerV1ListLocator
}

function parseLocatorArgs(raw: unknown): LocatorArgs {
    if (!isRecord(raw)) {
        throw new ActionInputError('인자가 틀렸다')
    }
    return { locator: parseLocator(raw.locator) }
}

interface RemoveArgs extends LocatorArgs {
    index: number
}

function parseRemoveArgs(raw: unknown): RemoveArgs {
    const base = parseLocatorArgs(raw)
    return { ...base, index: parseIndex((raw as Record<string, unknown>).index, 'index') }
}

interface ReorderArgs extends LocatorArgs {
    order: number[]
}

// 원본 onEnd 는 DOM 의 data-risu-idx2 순서를 읽어 그 순서로 배열을 다시 만든다. 서버판은 그 순서를 인자로 받는다.
// 브라우저가 보낸 값이므로 순열인지 검사한다(원본에는 없는 검사).
function parseReorderArgs(raw: unknown): ReorderArgs {
    const base = parseLocatorArgs(raw)
    const order = (raw as Record<string, unknown>).order
    if (!Array.isArray(order)) {
        throw new ActionInputError('order 가 배열이 아니다')
    }
    const seen = new Set<number>()
    const parsed = order.map((v) => {
        const n = parseIndex(v, 'order 의 값')
        if (seen.has(n)) {
            throw new ActionInputError('order 에 같은 번호가 두 번 있다')
        }
        seen.add(n)
        return n
    })
    return { ...base, order: parsed }
}

// 원본: reference/src/lib/SideBars/Scripts/TriggerV1List.svelte:25-105 (핸들러 전부)
export function registerTriggerV1ListActions(registry: ActionRegistry, deps: TriggerV1ListActionDeps): void {
    const A = TRIGGER_V1_LIST_ACTION

    // 원본 25-41행
    registry.register<ReorderArgs, null>({
        name: A.reorder,
        touchesDatabase: true,
        parseArgs: parseReorderArgs,
        parseInput: parseNone,
        run({ args, notifyDatabaseChanged }) {
            const list = resolveTriggerV1List(deps.getDatabase(), args.locator)
            if (!list) {
                return
            }
            // 원본: idx.forEach((i) => newValue.push(value[i])); value = newValue
            if (args.order.length !== list.length || args.order.some((i) => i >= list.length)) {
                throw new ActionInputError('order 가 목록의 순열이 아니다')
            }
            const newValue = args.order.map((i) => list[i])
            list.splice(0, list.length, ...newValue)
            notifyDatabaseChanged(triggerV1ListDbField(args.locator))
        },
    })

    // 원본 87-91행
    registry.register<RemoveArgs, null>({
        name: A.remove,
        touchesDatabase: true,
        parseArgs: parseRemoveArgs,
        parseInput: parseNone,
        run({ args, notifyDatabaseChanged }) {
            const list = resolveTriggerV1List(deps.getDatabase(), args.locator)
            if (!list || args.index >= list.length) {
                return
            }
            list.splice(args.index, 1)
            notifyDatabaseChanged(triggerV1ListDbField(args.locator))
        },
    })

    // 원본 97-105행
    registry.register<LocatorArgs, null>({
        name: A.add,
        touchesDatabase: true,
        parseArgs: parseLocatorArgs,
        parseInput: parseNone,
        run({ args, notifyDatabaseChanged }) {
            const list = resolveTriggerV1List(deps.getDatabase(), args.locator)
            if (!list) {
                return
            }
            list.push({ comment: '', type: 'start', conditions: [], effect: [] })
            notifyDatabaseChanged(triggerV1ListDbField(args.locator))
        },
    })
}
