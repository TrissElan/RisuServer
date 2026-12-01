// 체크 칸(원본 reference/src/lib/UI/GUI/CheckInput.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   input 의 bind:checked={check}, onchange={() => onChange(check)} (43-45행)   → change
// 원본은 같은 change 이벤트에서 bind 로 check 를 먼저 고치고 이어서 onChange(check) 를 부른다. 서버판은 체크 여부(참/거짓)를 입력으로 받아
// 부모의 bind 동작과 onChange 동작을 이 순서로 부른다(둘 다 같은 참/거짓을 입력으로 받는다).
import type { Logger } from '../../../../ports/logger'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import { callActionRef } from '../../core/callRef'
import { isRecord, parseActionRef, parseBoolean } from '../../core/args'
import type { ActionRef } from '../../core/callRef'

export const CHECK_INPUT_ACTION = {
    change: 'lib/UI/GUI/CheckInput.svelte#change',
} as const

interface ChangeArgs {
    bind: ActionRef | null
    onChange: ActionRef | null
}

function parseChangeArgs(raw: unknown): ChangeArgs {
    if (!isRecord(raw)) {
        throw new ActionInputError('인자가 틀렸다')
    }
    return { bind: parseActionRef(raw.bind), onChange: parseActionRef(raw.onChange) }
}

export function registerCheckInputActions(registry: ActionRegistry, deps: { logger: Logger }): void {
    registry.register<ChangeArgs, boolean>({
        name: CHECK_INPUT_ACTION.change,
        parseArgs: parseChangeArgs,
        parseInput: parseBoolean,
        async run({ session, args, input }) {
            await callActionRef(registry, deps.logger, session, 'CheckInput', args.bind, input)
            await callActionRef(registry, deps.logger, session, 'CheckInput', args.onChange, input)
        },
    })
}
