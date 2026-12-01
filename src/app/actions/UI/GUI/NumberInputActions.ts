// 숫자 입력 칸(원본 reference/src/lib/UI/GUI/NumberInput.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   input 의 bind:value (23행의 위. type="number" 이므로 input 이벤트마다 값을 숫자로 바꿔 넣는다)   → input
//   input 의 onchange={onChange} (23행)                                                              → change
// bind:value 는 숫자 칸에서 빈 글을 null, 그 밖의 글을 숫자(+글)로 바꾼다(svelte 의 to_number). 부모의 bind 동작은 그 숫자나 null 을 입력으로 받는다.
// onChange 는 원본에서 이벤트를 받았다(부모가 e.currentTarget.value 를 읽는다). 서버판은 그 값(글)을 입력으로 준다.
import type { Logger } from '../../../../ports/logger'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import { callActionRef } from '../../core/callRef'
import { isRecord, parseActionRef, parseText } from '../../core/args'
import type { ActionRef } from '../../core/callRef'

export const NUMBER_INPUT_ACTION = {
    input: 'lib/UI/GUI/NumberInput.svelte#input',
    change: 'lib/UI/GUI/NumberInput.svelte#change',
} as const

function parseBindArgs(raw: unknown): { bind: ActionRef | null } {
    if (!isRecord(raw)) {
        throw new ActionInputError('인자가 틀렸다')
    }
    return { bind: parseActionRef(raw.bind) }
}

function parseChangeArgs(raw: unknown): { onChange: ActionRef | null } {
    if (!isRecord(raw)) {
        throw new ActionInputError('인자가 틀렸다')
    }
    return { onChange: parseActionRef(raw.onChange) }
}

export function registerNumberInputActions(registry: ActionRegistry, deps: { logger: Logger }): void {
    registry.register<{ bind: ActionRef | null }, string>({
        name: NUMBER_INPUT_ACTION.input,
        parseArgs: parseBindArgs,
        parseInput: parseText,
        async run({ session, args, input }) {
            const value = input === '' ? null : +input
            if (value !== null && !Number.isFinite(value)) {
                // 숫자 칸은 숫자가 아닌 글을 값으로 주지 않는다. 받을 수 없는 값은 부모에 넘기지 않는다.
                return
            }
            await callActionRef(registry, deps.logger, session, 'NumberInput', args.bind, value)
        },
    })

    registry.register<{ onChange: ActionRef | null }, string>({
        name: NUMBER_INPUT_ACTION.change,
        parseArgs: parseChangeArgs,
        parseInput: parseText,
        async run({ session, args, input }) {
            await callActionRef(registry, deps.logger, session, 'NumberInput', args.onChange, input)
        },
    })
}
