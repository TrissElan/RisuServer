// 슬라이더 입력(원본 reference/src/lib/UI/GUI/SliderInput.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   끌 수 있게 하는 체크 칸 onChange (16-23행: onchange?.() 를 부르고, 켜면 value = min, 끄면 value = -1000)   → toggle
//   슬라이더 onkeydown={handleKeydown} (57행, 120-144행)                                                    → key
//   슬라이더 onpointerdown·onpointermove 의 changeValue (38-47행, 111-118행)                                  → pointer
//   onpointerup·onpointerleave 의 mouseDown = false (50-56행)                                                → 없음. pointermove 에 '왼쪽 단추가 눌려 있을 때만'(data-buttons=1)을 걸어 mouseDown 을 대신한다.
// bind:value 의 새 값은 이 동작이 부모의 bind 동작에 입력으로 준다.
//
// pointer 동작의 입력: 브라우저가 이벤트의 clientX(fields)와 슬라이더 요소의 left·width(measures.self)를 재어 보낸다. 값 계산은 원본 changeValue 식 그대로 서버가 한다.
// 원본과 다른 점: 원본의 pointerleave 가 끌기를 끝내는 것은 서버판에서 '단추가 눌려 있을 때만 움직임을 본다'로 대신한다. 단추를 누른 채 요소 밖으로 나갔다가 다시 들어오면 원본은 끌기가 끝나 있지만 서버판은 이어진다.
import type { Logger } from '../../../../ports/logger'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import { callActionRef } from '../../core/callRef'
import { isRecord, parseActionRef, parseBoolean, parseInputMeasures, requireMeasure } from '../../core/args'
import type { ActionRef } from '../../core/callRef'

export const SLIDER_INPUT_ACTION = {
    toggle: 'lib/UI/GUI/SliderInput.svelte#toggle',
    key: 'lib/UI/GUI/SliderInput.svelte#key',
    pointer: 'lib/UI/GUI/SliderInput.svelte#pointer',
} as const

// 숫자 인자. 요소에 값이 없으면(원본의 undefined) 인자에서 키가 빠지므로 undefined 로 받는다.
function parseOptionalNumber(raw: unknown, name: string): number | undefined {
    if (raw === undefined) {
        return undefined
    }
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
        throw new ActionInputError(`${name} 가 숫자가 아니다`)
    }
    return raw
}

interface ToggleArgs {
    bind: ActionRef | null
    onchange: ActionRef | null
    min: number | undefined
}

function parseToggleArgs(raw: unknown): ToggleArgs {
    if (!isRecord(raw)) {
        throw new ActionInputError('인자가 틀렸다')
    }
    return { bind: parseActionRef(raw.bind), onchange: parseActionRef(raw.onchange), min: parseOptionalNumber(raw.min, 'min') }
}

interface RangeArgs {
    bind: ActionRef | null
    min: number | undefined
    max: number | undefined
    step: number
    // 그릴 때의 값. undefined 는 값이 없는 것(원본의 undefined), null 은 null 이다.
    value: number | null | undefined
}

function parseRangeArgs(raw: unknown): RangeArgs {
    if (!isRecord(raw)) {
        throw new ActionInputError('인자가 틀렸다')
    }
    const step = parseOptionalNumber(raw.step, 'step')
    if (step === undefined) {
        throw new ActionInputError('step 이 없다')
    }
    let value: number | null | undefined
    if (raw.value === null) {
        value = null
    } else {
        value = parseOptionalNumber(raw.value, 'value')
    }
    return { bind: parseActionRef(raw.bind), min: parseOptionalNumber(raw.min, 'min'), max: parseOptionalNumber(raw.max, 'max'), step, value }
}

interface KeyInput {
    key: string
}

function parseKeyInput(raw: unknown): KeyInput {
    if (!isRecord(raw) || !isRecord(raw.fields) || typeof raw.fields.key !== 'string') {
        throw new ActionInputError('입력이 틀렸다')
    }
    return { key: raw.fields.key }
}

// 원본 112-113행의 x = event.clientX - rect.left, rect.width. 입력은 { fields: { clientX }, measures: { self: { left, width } } }.
function parsePointerInput(raw: unknown): { x: number, width: number } {
    if (!isRecord(raw) || !isRecord(raw.fields) || typeof raw.fields.clientX !== 'number' || !Number.isFinite(raw.fields.clientX)) {
        throw new ActionInputError('입력이 틀렸다')
    }
    const self = requireMeasure(parseInputMeasures(raw), 'self')
    return { x: raw.fields.clientX - self.left, width: self.width }
}

// 원본 SliderInput.svelte:106 의 isDisabledValue
function isDisabledValue(value: number | null | undefined): boolean {
    return value === -1000 || value === undefined
}

// 원본 143행 · 117행의 Math.min(Math.max(newValue, min), max). min·max 가 없으면 원본도 NaN 이다.
function clamp(value: number, min: number | undefined, max: number | undefined): number {
    return Math.min(Math.max(value, min as number), max as number)
}

export function registerSliderInputActions(registry: ActionRegistry, deps: { logger: Logger }): void {
    // 원본 16-23행
    registry.register<ToggleArgs, boolean>({
        name: SLIDER_INPUT_ACTION.toggle,
        parseArgs: parseToggleArgs,
        parseInput: parseBoolean,
        async run({ session, args, input }) {
            await callActionRef(registry, deps.logger, session, 'SliderInput', args.onchange, null)
            await callActionRef(registry, deps.logger, session, 'SliderInput', args.bind, input ? (args.min ?? null) : -1000)
        },
    })

    // 원본 120-144행. 맞는 키(방향키, Home, End)만 브라우저가 보낸다(data-key). 다른 키는 원본처럼 아무것도 하지 않는다.
    registry.register<RangeArgs, KeyInput>({
        name: SLIDER_INPUT_ACTION.key,
        parseArgs: parseRangeArgs,
        parseInput: parseKeyInput,
        async run({ session, args, input }) {
            // 원본: let newValue = isDisabledValue ? min : value (null 은 계산에서 0 이다)
            let newValue = (isDisabledValue(args.value) ? args.min : (args.value ?? 0)) as number
            switch (input.key) {
                case 'ArrowLeft':
                case 'ArrowDown':
                    newValue -= args.step
                    break
                case 'ArrowRight':
                case 'ArrowUp':
                    newValue += args.step
                    break
                case 'Home':
                    newValue = args.min as number
                    break
                case 'End':
                    newValue = args.max as number
                    break
                default:
                    return
            }
            const result = clamp(newValue, args.min, args.max)
            if (!Number.isFinite(result)) {
                // min·max 가 없어 NaN 이 된 값은 JSON 으로 보낼 수 없다.
                return
            }
            await callActionRef(registry, deps.logger, session, 'SliderInput', args.bind, result)
        },
    })

    // 원본 111-118행
    registry.register<RangeArgs, { x: number, width: number }>({
        name: SLIDER_INPUT_ACTION.pointer,
        parseArgs: parseRangeArgs,
        parseInput: parsePointerInput,
        async run({ session, args, input }) {
            let newValue = ((input.x / input.width) * ((args.max as number) - (args.min as number))) + (args.min as number)
            newValue = Math.round(newValue / args.step) * args.step
            const result = clamp(newValue, args.min, args.max)
            if (!Number.isFinite(result)) {
                return
            }
            await callActionRef(registry, deps.logger, session, 'SliderInput', args.bind, result)
        },
    })
}
