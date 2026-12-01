// 선택 입력(원본 reference/src/lib/UI/GUI/OptionalInput.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   체크 칸 onChange (25-40행: 값이 없으면 numberMode 0 / boolMode false / 아니면 "" 로, 있으면 null 로)    → toggleNull
//   True·False 단추 onclick={valToggle} (18-20행: value = !value)                                        → valToggle
// 글 칸과 숫자 칸의 bind:value 는 부모의 bind 동작을 그 칸에 그대로 넘겨 칸이 직접 부른다(TextInput, NumberInput).
import type { Logger } from '../../../../ports/logger'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import { callActionRef } from '../../core/callRef'
import { isRecord, parseActionRef } from '../../core/args'
import type { ActionRef } from '../../core/callRef'

export const OPTIONAL_INPUT_ACTION = {
    toggleNull: 'lib/UI/GUI/OptionalInput.svelte#toggleNull',
    valToggle: 'lib/UI/GUI/OptionalInput.svelte#valToggle',
} as const

interface ToggleNullArgs {
    bind: ActionRef | null
    numberMode: boolean
    boolMode: boolean
    // 그릴 때의 값이 없는 값(null 이나 undefined)이었는지
    isNull: boolean
}

function parseToggleNullArgs(raw: unknown): ToggleNullArgs {
    if (!isRecord(raw) || typeof raw.numberMode !== 'boolean' || typeof raw.boolMode !== 'boolean' || typeof raw.isNull !== 'boolean') {
        throw new ActionInputError('인자가 틀렸다')
    }
    return { bind: parseActionRef(raw.bind), numberMode: raw.numberMode, boolMode: raw.boolMode, isNull: raw.isNull }
}

interface ValToggleArgs {
    bind: ActionRef | null
    value: boolean
}

function parseValToggleArgs(raw: unknown): ValToggleArgs {
    if (!isRecord(raw) || typeof raw.value !== 'boolean') {
        throw new ActionInputError('인자가 틀렸다')
    }
    return { bind: parseActionRef(raw.bind), value: raw.value }
}

export function registerOptionalInputActions(registry: ActionRegistry, deps: { logger: Logger }): void {
    registry.register<ToggleNullArgs, boolean>({
        name: OPTIONAL_INPUT_ACTION.toggleNull,
        parseArgs: parseToggleNullArgs,
        async run({ session, args }) {
            let value: string | number | boolean | null
            if (args.isNull) {
                value = args.numberMode ? 0 : args.boolMode ? false : ''
            } else {
                value = null
            }
            await callActionRef(registry, deps.logger, session, 'OptionalInput', args.bind, value)
        },
    })

    registry.register<ValToggleArgs, null>({
        name: OPTIONAL_INPUT_ACTION.valToggle,
        parseArgs: parseValToggleArgs,
        async run({ session, args }) {
            await callActionRef(registry, deps.logger, session, 'OptionalInput', args.bind, !args.value)
        },
    })
}
