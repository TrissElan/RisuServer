import { describe, expect, it } from 'vitest'
import type { triggerCondition, triggerscript } from '../../domain/script'
import { checkTriggerConditions } from './conditions'
import { makeChat, makeTestRun, makeTestTriggerContext } from './trigger.testkit'

// 기대값은 원본 reference/src/ts/process/triggers.ts:1250-1326 을 따라 손으로 구했다.
const trigger = (conditions: triggerCondition[]): triggerscript => ({ comment: '', type: 'manual', conditions, effect: [] })

function check(conditions: triggerCondition[], chat = makeChat(), defaults: [string, string][] = []) {
    const { ctx, calls } = makeTestTriggerContext()
    const run = makeTestRun(ctx, { chat, defaultVariables: defaults })
    return { result: checkTriggerConditions(run, trigger(conditions)), calls }
}

describe('var / value / chatindex 조건', () => {
    const ops: [string, string, string, boolean][] = [
        ['=', 'a', 'a', true], ['=', 'a', 'b', false],
        ['!=', 'a', 'b', true], ['!=', 'a', 'a', false],
        ['>', '5', '3', true], ['>', '3', '3', false], ['>', '2', '3', false],
        ['<', '2', '3', true], ['<', '3', '3', false], ['<', '4', '3', false],
        ['>=', '3', '3', true], ['>=', '2', '3', false],
        ['<=', '3', '3', true], ['<=', '4', '3', false],
        ['null', 'null', '', true], ['null', 'x', '', false],
        ['true', 'true', '', true], ['true', '1', '', true], ['true', '0', '', false], ['true', 'yes', '', false],
    ]
    for (const [operator, left, right, expected] of ops) {
        it(`value 조건 ${left} ${operator} ${right} 는 ${expected}`, () => {
            const { result } = check([{ type: 'value', var: left, value: right, operator: operator as never }])
            expect(result).toBe(expected)
        })
    }
    it('var 조건은 변수 값을 읽는다(없으면 null)', () => {
        const chat = makeChat({ scriptstate: { $hp: 10 } })
        expect(check([{ type: 'var', var: 'hp', value: '10', operator: '=' }], chat).result).toBe(true)
        expect(check([{ type: 'var', var: 'mp', value: '', operator: 'null' }], chat).result).toBe(true)
        expect(check([{ type: 'var', var: 'mp', value: '', operator: 'null' }], chat, [['mp', 'x']]).result).toBe(false)
    })
    it('chatindex 조건은 메시지 개수', () => {
        const chat = makeChat({ message: [{ role: 'user', data: 'a' }, { role: 'char', data: 'b' }] })
        expect(check([{ type: 'chatindex', value: '2', operator: '=' }], chat).result).toBe(true)
        expect(check([{ type: 'chatindex', value: '2', operator: '>' }], chat).result).toBe(false)
    })
    it('알 수 없는 operator 는 통과', () => {
        expect(check([{ type: 'value', var: 'a', value: 'b', operator: '??' as never }]).result).toBe(true)
    })
    it('값과 변수 값을 모두 CBS 로 해석한다', () => {
        const { calls } = check([{ type: 'value', var: 'L', value: 'R', operator: '=' }])
        expect(calls.parsed).toEqual(['R', 'L'])
    })
})

describe('exists 조건', () => {
    const chat = makeChat({
        message: [
            { role: 'user', data: 'old line' },
            { role: 'char', data: 'Hello World' },
            { role: 'user', data: 'last' },
        ],
    })
    it('strict 는 공백으로 나눈 낱말이 정확히 같아야 한다', () => {
        expect(check([{ type: 'exists', value: 'World', type2: 'strict', depth: 3 }], chat).result).toBe(true)
        expect(check([{ type: 'exists', value: 'world', type2: 'strict', depth: 3 }], chat).result).toBe(false)
        expect(check([{ type: 'exists', value: 'Wor', type2: 'strict', depth: 3 }], chat).result).toBe(false)
    })
    it('loose 는 대소문자를 가리지 않고 부분 일치', () => {
        expect(check([{ type: 'exists', value: 'wor', type2: 'loose', depth: 3 }], chat).result).toBe(true)
        expect(check([{ type: 'exists', value: 'zzz', type2: 'loose', depth: 3 }], chat).result).toBe(false)
    })
    it('regex 는 정규식, 잘못된 정규식은 예외', () => {
        expect(check([{ type: 'exists', value: 'W.rld', type2: 'regex', depth: 3 }], chat).result).toBe(true)
        expect(check([{ type: 'exists', value: '^Hello$', type2: 'regex', depth: 3 }], chat).result).toBe(false)
        expect(() => check([{ type: 'exists', value: '(', type2: 'regex', depth: 3 }], chat)).toThrow()
    })
    it('depth 만큼 끝에서 잘라 본다', () => {
        expect(check([{ type: 'exists', value: 'old', type2: 'loose', depth: 3 }], chat).result).toBe(true)
        expect(check([{ type: 'exists', value: 'old', type2: 'loose', depth: 2 }], chat).result).toBe(false)
    })
    it('type2 가 셋 다 아니면 pass 를 바꾸지 않는다', () => {
        expect(check([{ type: 'exists', value: 'zzz', type2: 'other' as never, depth: 3 }], chat).result).toBe(true)
    })
    it('value 를 두 번 해석한다', () => {
        const { calls } = check([{ type: 'exists', value: 'v', type2: 'loose', depth: 1 }], chat)
        expect(calls.parsed).toEqual(['v', 'v'])
    })
})

describe('여러 조건', () => {
    it('하나라도 실패하면 뒤 조건은 보지 않고 false', () => {
        const { result, calls } = check([
            { type: 'value', var: 'a', value: 'b', operator: '=' },
            { type: 'value', var: 'c', value: 'c', operator: '=' },
        ])
        expect(result).toBe(false)
        expect(calls.parsed).toEqual(['b', 'a'])
    })
    it('모두 통과하면 true, 조건이 없어도 true', () => {
        expect(check([{ type: 'value', var: 'a', value: 'a', operator: '=' }, { type: 'value', var: '1', value: '1', operator: 'true' }]).result).toBe(true)
        expect(check([]).result).toBe(true)
    })
})
