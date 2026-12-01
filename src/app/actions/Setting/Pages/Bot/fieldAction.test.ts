import { describe, expect, it } from 'vitest'
import { ActionInputError } from '../../../../session/actions'
import { convertFieldInput, findFieldRule, parseFieldPath, readFieldValue, resolveFieldSlot } from './fieldAction'
import type { FieldRule } from './fieldAction'

// 기대값은 fieldAction.ts 머리 주석의 규칙(경로 모양, 칸의 종류)이다.
const rules: FieldRule[] = [
    { path: 'a', kind: 'text' },
    { path: 'a.b', kind: 'number' },
    { path: 'list.#', kind: 'text' },
    { path: 'list.#.0', kind: 'text' },
    { path: 'map.*', kind: 'boolean' },
    { path: 'color', kind: 'enum', options: ['red', 'blue'] },
    { path: 'fmt', kind: 'intEnum', options: [0, 18] },
    { path: 'opt', kind: 'optNumber' },
]

describe('경로', () => {
    it('글(DB 키)과 0 이상의 정수만 받고, 길이는 1~4', () => {
        expect(parseFieldPath(['a', 1, 'b'])).toEqual(['a', 1, 'b'])
        for (const bad of [[], ['a', 'b', 'c', 'd', 'e'], [''], ['__proto__'], ['a', 'constructor'], ['prototype'], [-1], [1.5], [null], [true], 'a', null, { 0: 'a' }]) {
            expect(() => parseFieldPath(bad)).toThrow(ActionInputError)
        }
    })

    it('# 은 정수, * 는 글, 나머지는 같은 글이어야 맞는다', () => {
        expect(findFieldRule(rules, ['a'])?.kind).toBe('text')
        expect(findFieldRule(rules, ['a', 'b'])?.kind).toBe('number')
        expect(findFieldRule(rules, ['list', 3])?.kind).toBe('text')
        expect(findFieldRule(rules, ['list', 'x'])).toBe(null)
        expect(findFieldRule(rules, ['list', 2, 0])?.path).toBe('list.#.0')
        expect(findFieldRule(rules, ['list', 2, 1])).toBe(null)
        expect(findFieldRule(rules, ['map', 'any key'])?.kind).toBe('boolean')
        expect(findFieldRule(rules, ['map', 3])).toBe(null)
        expect(findFieldRule(rules, ['zzz'])).toBe(null)
        expect(findFieldRule(rules, ['a', 'b', 'c'])).toBe(null)
    })
})

describe('DB 의 자리', () => {
    const db = () => ({ a: { b: 1 }, list: [['x', 1], ['y', 2]], map: {}, nothing: null })

    it('있는 자리를 찾는다. 배열은 범위 안의 번호, 객체는 글 키', () => {
        const d = db()
        expect(readFieldValue(d, ['a', 'b'])).toBe(1)
        expect(readFieldValue(d, ['list', 1, 0])).toBe('y')
        expect(resolveFieldSlot(d, ['map', 'new'])?.key).toBe('new')
        expect(resolveFieldSlot(d, ['a', 'new'])?.key).toBe('new')
    })

    it('중간이 없거나 객체가 아니거나 배열 범위를 벗어나면 null', () => {
        const d = db()
        expect(resolveFieldSlot(d, ['missing', 'b'])).toBe(null)
        expect(resolveFieldSlot(d, ['nothing', 'b'])).toBe(null)
        expect(resolveFieldSlot(d, ['list', 2])).toBe(null)
        expect(resolveFieldSlot(d, ['list', 'x'])).toBe(null)
        expect(resolveFieldSlot(d, ['a', 3])).toBe(null)
        expect(resolveFieldSlot(null, ['a'])).toBe(null)
    })
})

describe('입력을 칸의 값으로', () => {
    const rule = (path: string) => findFieldRule(rules, path.split('.').map((s) => (/^\d+$/.test(s) ? Number(s) : s)))!
    it('글, 숫자(null 가능), 참거짓', () => {
        expect(convertFieldInput(rule('a'), 'x')).toBe('x')
        expect(() => convertFieldInput(rule('a'), 1)).toThrow(ActionInputError)
        expect(convertFieldInput(rule('a.b'), 2.5)).toBe(2.5)
        expect(convertFieldInput(rule('a.b'), null)).toBe(null)
        expect(() => convertFieldInput(rule('a.b'), NaN)).toThrow(ActionInputError)
        expect(() => convertFieldInput(rule('a.b'), '1')).toThrow(ActionInputError)
        expect(convertFieldInput(findFieldRule(rules, ['map', 'k'])!, true)).toBe(true)
        expect(() => convertFieldInput(findFieldRule(rules, ['map', 'k'])!, 'true')).toThrow(ActionInputError)
    })

    it('정해진 글, 정해진 정수(글로 와도 정수로)', () => {
        expect(convertFieldInput(rule('color'), 'red')).toBe('red')
        expect(() => convertFieldInput(rule('color'), 'green')).toThrow(ActionInputError)
        expect(convertFieldInput(rule('fmt'), '18')).toBe(18)
        expect(convertFieldInput(rule('fmt'), 0)).toBe(0)
        expect(() => convertFieldInput(rule('fmt'), '7')).toThrow(ActionInputError)
        expect(() => convertFieldInput(rule('fmt'), '1.5')).toThrow(ActionInputError)
        expect(() => convertFieldInput(rule('fmt'), 'abc')).toThrow(ActionInputError)
    })

    it('null 을 받는 칸', () => {
        expect(convertFieldInput(rule('opt'), null)).toBe(null)
        expect(convertFieldInput(rule('opt'), 3)).toBe(3)
        expect(() => convertFieldInput(rule('opt'), 'x')).toThrow(ActionInputError)
    })
})
