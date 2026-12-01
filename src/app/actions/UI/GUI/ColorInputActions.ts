// 색 고르기 칸(원본 reference/src/lib/UI/GUI/ColorInput.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   ColorPicker 의 bind:hex={value} 와 onInput={handleInput} (24-28, 33-37행)   → input
//   nullable 일 때 서버판이 더한 비우는 단추(원본 라이브러리 안의 비우기에 해당. 읽지 못해 정확한 모습은 모른다) → clear (bind 와 oninput 에 null 을 준다)
// 원본은 ColorPicker 가 색을 바꿀 때마다 value 를 먼저 고치고 이어서 oninput 을 부른다. 서버판도 같은 input 이벤트에서 부모의 bind 동작과 oninput 동작을 이 순서로 부른다.
// 원본과의 차이(AGENTS.md 원본과 다르게 가는 것 > 바꾸는 기능 > 색 고르기 칸):
//   - 입력은 브라우저 기본 색 고르기(<input type="color">)가 보낸 '#rrggbb' 이다. 그 모양이 아니면 거절한다.
//   - 원래 값에 투명도(여덟 자리 hex 의 끝 두 자리. 네 자리 hex 의 끝 한 자리는 view 가 두 자리로 늘려 보낸다)가 붙어 있었으면 인자 alpha 로 받아 그대로 붙여 부모에게 준다. 기본 색 고르기는 투명도를 못 바꾸기 때문이다.
//   - 원본의 acceptsInput(마운트 직후 라이브러리가 부르는 onInput 을 무시하는 것)은 옮기지 않는다. 기본 색 고르기는 사용자가 바꿀 때만 input 이벤트를 낸다.
import type { Logger } from '../../../../ports/logger'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import { callActionRef } from '../../core/callRef'
import { isRecord, parseActionRef, parseNone, parseText } from '../../core/args'
import type { ActionRef } from '../../core/callRef'

export const COLOR_INPUT_ACTION = {
    input: 'lib/UI/GUI/ColorInput.svelte#input',
    clear: 'lib/UI/GUI/ColorInput.svelte#clear',
} as const

interface ClearArgs {
    bind: ActionRef | null
    oninput: ActionRef | null
}

interface InputArgs {
    bind: ActionRef | null
    oninput: ActionRef | null
    alpha: string | null
}

const HEX6 = /^#[0-9a-fA-F]{6}$/
const HEX2 = /^[0-9a-fA-F]{2}$/

function parseInputArgs(raw: unknown): InputArgs {
    if (!isRecord(raw)) {
        throw new ActionInputError('인자가 틀렸다')
    }
    const alpha = raw.alpha ?? null
    if (alpha !== null && (typeof alpha !== 'string' || !HEX2.test(alpha))) {
        throw new ActionInputError('투명도가 16진수 두 자리가 아니다')
    }
    return { bind: parseActionRef(raw.bind), oninput: parseActionRef(raw.oninput), alpha }
}

function parseHexColor(raw: unknown): string {
    const text = parseText(raw)
    if (!HEX6.test(text)) {
        throw new ActionInputError('색이 #rrggbb 모양이 아니다')
    }
    return text
}

export function registerColorInputActions(registry: ActionRegistry, deps: { logger: Logger }): void {
    registry.register<InputArgs, string>({
        name: COLOR_INPUT_ACTION.input,
        parseArgs: parseInputArgs,
        parseInput: parseHexColor,
        async run({ session, args, input }) {
            const value = args.alpha === null ? input : input + args.alpha
            await callActionRef(registry, deps.logger, session, 'ColorInput', args.bind, value)
            await callActionRef(registry, deps.logger, session, 'ColorInput', args.oninput, null)
        },
    })

    // 비우는 단추. 원본이 비울 때 onInput 을 부르는지는 알 수 없어(라이브러리를 읽지 못했다) input 과 같은 순서로 둔 것이다.
    registry.register<ClearArgs, null>({
        name: COLOR_INPUT_ACTION.clear,
        parseArgs(raw) {
            if (!isRecord(raw)) {
                throw new ActionInputError('인자가 틀렸다')
            }
            return { bind: parseActionRef(raw.bind), oninput: parseActionRef(raw.oninput) }
        },
        parseInput: parseNone,
        async run({ session, args }) {
            await callActionRef(registry, deps.logger, session, 'ColorInput', args.bind, null)
            await callActionRef(registry, deps.logger, session, 'ColorInput', args.oninput, null)
        },
    })
}
