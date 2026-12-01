// 구간 선택 단추 묶음(원본 reference/src/lib/UI/GUI/SegmentedControl.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   단추 onclick={() => handleSelect(opt)} (91행. value = opt.value)   → select
// bind:value 의 새 값(opt.value)은 단추가 인자로 싣고, 이 동작이 부모의 bind 동작에 입력으로 준다.
// 원본의 updateIndicator 와 $effect(활성 단추 밑의 밝은 칸을 getBoundingClientRect 로 옮기기)는 브라우저의 일이다(view/UI/GUI/SegmentedControl.ts 머리 주석).
import type { Logger } from '../../../../ports/logger'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import { callActionRef } from '../../core/callRef'
import { isRecord, parseActionRef } from '../../core/args'
import type { ActionRef } from '../../core/callRef'

export const SEGMENTED_CONTROL_ACTION = {
    select: 'lib/UI/GUI/SegmentedControl.svelte#select',
} as const

interface SelectArgs {
    bind: ActionRef | null
    value: string | number
}

function parseSelectArgs(raw: unknown): SelectArgs {
    if (!isRecord(raw) || (typeof raw.value !== 'string' && typeof raw.value !== 'number')) {
        throw new ActionInputError('인자가 틀렸다')
    }
    return { bind: parseActionRef(raw.bind), value: raw.value }
}

export function registerSegmentedControlActions(registry: ActionRegistry, deps: { logger: Logger }): void {
    registry.register<SelectArgs, null>({
        name: SEGMENTED_CONTROL_ACTION.select,
        parseArgs: parseSelectArgs,
        async run({ session, args }) {
            await callActionRef(registry, deps.logger, session, 'SegmentedControl', args.bind, args.value)
        },
    })
}
