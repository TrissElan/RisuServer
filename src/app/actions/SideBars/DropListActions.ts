// 원본: reference/src/lib/SideBars/DropList.svelte
//
// 원본 핸들러 → 동작
//   위 단추 onclick (13-28행)   → moveUp
//   아래 단추 onclick (29-44행) → moveDown
//
// 원본은 $bindable 인 list 를 그 자리에서 바꾼다(첫 항목에서 위를 누르면 둘째와, 마지막에서 아래를 누르면 앞 항목과 바꾼다).
// 서버판은 부모가 목록을 들고 있으므로, 같은 규칙으로 새 목록을 만들어 부모의 bind 동작에 넘긴다.
// 이 동작 자체는 DB 를 고치지 않는다. 부모의 bind 동작이 DB 를 고칠 수 있으므로 touchesDatabase 는 기본(참)으로 둔다.
import type { Logger } from '../../../ports/logger'
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import { isRecord, parseActionRef } from '../core/args'
import type { ActionRef } from '../core/callRef'
import { callActionRef } from '../core/callRef'

export const DROP_LIST = 'lib/SideBars/DropList.svelte'
export const DROP_LIST_ACTION = {
    moveUp: `${DROP_LIST}#moveUp`,
    moveDown: `${DROP_LIST}#moveDown`,
} as const

export interface DropListActionDeps {
    logger: Logger
}

interface MoveArgs {
    index: number
    list: string[]
    bind: ActionRef | null
}

function parseMoveArgs(raw: unknown): MoveArgs {
    if (!isRecord(raw) || typeof raw.index !== 'number' || !Number.isInteger(raw.index) || raw.index < 0) {
        throw new ActionInputError('번호가 틀렸다')
    }
    if (!Array.isArray(raw.list) || !raw.list.every((v) => typeof v === 'string')) {
        throw new ActionInputError('목록이 틀렸다')
    }
    return { index: raw.index, list: raw.list as string[], bind: parseActionRef(raw.bind) }
}

// 원본의 맞바꾸기 그대로. 범위를 벗어난 자리는 원본처럼 undefined 가 된다(목록이 하나뿐일 때).
function swap(list: string[], a: number, b: number): string[] {
    const next = list.slice()
    const temp = next[a]
    next[a] = next[b]
    next[b] = temp
    return next
}

export function registerDropListActions(registry: ActionRegistry, deps: DropListActionDeps): void {
    // 원본 13-28행
    registry.register<MoveArgs, null>({
        name: DROP_LIST_ACTION.moveUp,
        parseArgs: parseMoveArgs,
        parseInput: () => null,
        async run({ session, args }) {
            const { index, list } = args
            const next = index !== 0 ? swap(list, index, index - 1) : swap(list, index, index + 1)
            await callActionRef(registry, deps.logger, session, 'DropList', args.bind, next)
        },
    })

    // 원본 29-44행
    registry.register<MoveArgs, null>({
        name: DROP_LIST_ACTION.moveDown,
        parseArgs: parseMoveArgs,
        parseInput: () => null,
        async run({ session, args }) {
            const { index, list } = args
            const next = index !== list.length - 1 ? swap(list, index, index + 1) : swap(list, index, index - 1)
            await callActionRef(registry, deps.logger, session, 'DropList', args.bind, next)
        },
    })
}
