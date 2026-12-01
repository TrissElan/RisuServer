// 동작 인자·입력 검사 도우미. 화면 폴더마다 따로 두던 parseNone, parseText 등을 한 곳에 모은 것이다.
// 인자가 틀리면 ActionInputError 를 던진다(세션이 그 동작을 거절한다).
import { ActionInputError } from '../../session/actions'
import type { ActionValue } from '../../session/actions'
import type { ActionRef } from './callRef'

export function isRecord(raw: unknown): raw is Record<string, unknown> {
    return typeof raw === 'object' && raw !== null && !Array.isArray(raw)
}

// 인자나 입력이 없어야 하는 동작의 검사. null 과 undefined 만 받는다.
export function parseNone(raw: unknown): null {
    if (raw !== null && raw !== undefined) {
        throw new ActionInputError('입력이 없어야 한다')
    }
    return null
}

export function parseText(raw: unknown): string {
    if (typeof raw !== 'string') {
        throw new ActionInputError('글이 아니다')
    }
    return raw
}

export function parseBoolean(raw: unknown): boolean {
    if (typeof raw !== 'boolean') {
        throw new ActionInputError('참/거짓이 아니다')
    }
    return raw
}

export function parseNullableNumber(raw: unknown, name: string): number | null {
    if (raw === null || raw === undefined) {
        return null
    }
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
        throw new ActionInputError(`${name} 가 숫자가 아니다`)
    }
    return raw
}

// 동작 참조 인자를 검사한다. 없으면(null, undefined) null.
export function parseActionRef(raw: unknown): ActionRef | null {
    if (raw === null || raw === undefined) {
        return null
    }
    if (!isRecord(raw) || typeof raw.name !== 'string') {
        throw new ActionInputError('동작 참조가 틀렸다')
    }
    return { name: raw.name, args: raw.args as ActionValue | undefined }
}

// 크기 재기(data-measure) 값의 검사. 브라우저가 입력값 { value, fields?, measures? } 의 measures 에 싣어 보낸 것이다(규약: src/view/core/actionAttrs.ts 의 data-measure).
// 키 이름은 actionAttrs.ts 의 ELEMENT_MEASURE_KEYS·WINDOW_MEASURE_KEYS 와 같다(src/view/core/core.test.ts 가 대조한다).
// 원본에는 없다. 원본이 브라우저에서 getBoundingClientRect·clientWidth 등을 직접 읽던 자리를 서버 동작이 이 값으로 대신한다.
export const ELEMENT_MEASURE_KEYS = [
    'clientWidth', 'clientHeight', 'scrollWidth', 'scrollHeight', 'scrollTop', 'scrollLeft',
    'offsetWidth', 'offsetHeight', 'offsetTop', 'offsetLeft', 'left', 'top', 'right', 'bottom', 'width', 'height',
] as const
export const WINDOW_MEASURE_KEYS = ['innerWidth', 'innerHeight', 'scrollX', 'scrollY'] as const

export type ElementMeasure = { readonly [K in (typeof ELEMENT_MEASURE_KEYS)[number]]: number }
export type WindowMeasure = { readonly [K in (typeof WINDOW_MEASURE_KEYS)[number]]: number }
// 대상('self', '#<id>', 'window') -> 잰 값. 없는 요소는 null.
export type MeasureTable = { readonly [target: string]: ElementMeasure | WindowMeasure | null }

const MEASURE_TARGET_PATTERN = /^(self|window|#[^\s,]+)$/
const MAX_MEASURE_TARGETS = 16

function parseMeasureKeys<K extends string>(raw: unknown, keys: readonly K[], target: string): { [P in K]: number } {
    if (!isRecord(raw)) {
        throw new ActionInputError(`${target} 의 잰 값이 객체가 아니다`)
    }
    const present = Object.keys(raw)
    if (present.length !== keys.length) {
        throw new ActionInputError(`${target} 의 잰 값 이름이 맞지 않는다`)
    }
    const out = Object.create(null) as { [P in K]: number }
    for (const key of keys) {
        const value = raw[key]
        if (typeof value !== 'number' || !Number.isFinite(value)) {
            throw new ActionInputError(`${target}.${key} 가 숫자가 아니다`)
        }
        out[key] = value
    }
    return out
}

// measures 값(대상 -> 잰 값) 하나를 검사한다. 없으면(null, undefined) 빈 표.
export function parseMeasures(raw: unknown): MeasureTable {
    if (raw === null || raw === undefined) {
        return {}
    }
    if (!isRecord(raw)) {
        throw new ActionInputError('measures 가 객체가 아니다')
    }
    const targets = Object.keys(raw)
    if (targets.length > MAX_MEASURE_TARGETS) {
        throw new ActionInputError('잴 대상이 너무 많다')
    }
    const out: { [target: string]: ElementMeasure | WindowMeasure | null } = Object.create(null)
    for (const target of targets) {
        if (!MEASURE_TARGET_PATTERN.test(target) || target.length > 200) {
            throw new ActionInputError(`잴 대상 이름이 틀렸다: ${target}`)
        }
        const value = raw[target]
        if (value === null) {
            out[target] = null
        } else if (target === 'window') {
            out[target] = parseMeasureKeys(value, WINDOW_MEASURE_KEYS, target)
        } else {
            out[target] = parseMeasureKeys(value, ELEMENT_MEASURE_KEYS, target)
        }
    }
    return out
}

// 동작이 받은 입력값 전체(parseInput 에 들어오는 raw)에서 measures 를 꺼내 검사한다. 입력값이 객체가 아니거나 measures 가 없으면 빈 표.
export function parseInputMeasures(rawInput: unknown): MeasureTable {
    if (!isRecord(rawInput)) {
        return {}
    }
    return parseMeasures(rawInput.measures)
}

// 표에서 요소 하나의 값을 꺼낸다. 대상이 표에 없거나 요소가 없었으면(null) 던진다.
export function requireMeasure(table: MeasureTable, target: string): ElementMeasure {
    const value = Object.hasOwn(table, target) ? table[target] : undefined
    if (value === undefined || value === null || target === 'window') {
        throw new ActionInputError(`${target} 의 잰 값이 없다`)
    }
    return value as ElementMeasure
}

export function requireWindowMeasure(table: MeasureTable): WindowMeasure {
    const value = Object.hasOwn(table, 'window') ? table.window : undefined
    if (value === undefined || value === null) {
        throw new ActionInputError('window 의 잰 값이 없다')
    }
    return value as WindowMeasure
}
