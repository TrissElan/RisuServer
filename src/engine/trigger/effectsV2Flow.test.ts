import { describe, expect, it } from 'vitest'
import type { triggerEffect } from '../../domain/script'
import { makeChat, runEffects } from './trigger.testkit'

// 기대값은 원본 reference/src/ts/process/triggers.ts:1577-1829, 2387-2391, 2805-2807 을 읽고 손으로 구했다.
type Cond = '='|'!='|'>'|'<'|'>='|'<='|'≒'|'∋'|'∈'|'∌'|'∉'|'≡'
const set = (name: string, value: string, indent = 0, operator: '='|'+='|'-='|'*='|'/='|'%=' = '='): triggerEffect =>
    ({ type: 'v2SetVar', operator, var: name, valueType: 'value', value, indent })
const state = (r: { result?: { chat: { scriptstate?: Record<string, unknown> } } | null }, key: string) => r.result!.chat.scriptstate?.['$' + key]

// if 가 참이면 r=T, 거짓이면 else 가 r=F
async function evalIf(condition: Cond, source: string, target: string, language?: string) {
    const r = await runEffects([
        { type: 'v2IfAdvanced', condition, sourceType: 'value', source, targetType: 'value', target, indent: 0 },
        set('r', 'T', 1),
        { type: 'v2EndIndent', indent: 1 },
        { type: 'v2Else', indent: 0 },
        set('r', 'F', 1),
        { type: 'v2EndIndent', indent: 1 },
    ], language ? { ctx: { clientInfo: { screenWidth: 0, screenHeight: 0, language, timeZone: 'UTC' } } } : {})
    return state(r, 'r')
}

describe('v2SetVar', () => {
    it('연산자 여섯 개', async () => {
        const r = await runEffects([
            set('n', '10'), set('n', '5', 0, '+='), set('a', '15'),
            set('n', '3', 0, '-='), set('b', '12'),
            set('n', '2', 0, '*='), set('c', '24'),
            set('n', '5', 0, '/='), set('d', '4.8'),
            set('n', '4', 0, '%='),
        ])
        expect(state(r, 'n')).toBe('0.7999999999999998')
        expect(state(r, 'a')).toBe('15')
    })
    it('원래 값이 숫자가 아니면 0, valueType var 는 변수를 읽는다', async () => {
        const r = await runEffects([
            set('s', 'abc'),
            set('s', '2', 0, '+='),
            { type: 'v2SetVar', operator: '=', var: 'copy', valueType: 'var', value: 's', indent: 0 },
        ])
        expect(state(r, 's')).toBe('2')
        expect(state(r, 'copy')).toBe('2')
    })
    it('% 는 Number % Number', async () => {
        const r = await runEffects([set('n', '10'), set('n', '3', 0, '%=')])
        expect(state(r, 'n')).toBe('1')
    })
})

describe('v2DeclareLocalVar', () => {
    it('전역 변수보다 앞선다', async () => {
        const r = await runEffects([
            set('x', 'g'),
            { type: 'v2DeclareLocalVar', var: 'x', valueType: 'value', value: 'l', indent: 0 },
            { type: 'v2SetVar', operator: '=', var: 'y', valueType: 'var', value: 'x', indent: 0 },
        ])
        expect(state(r, 'y')).toBe('l')
        expect(state(r, 'x')).toBe('g')
    })
})

describe('v2If, v2IfAdvanced 조건', () => {
    it('= 는 둘 다 숫자면 숫자로 비교한다(1.0 = 1)', async () => {
        expect(await evalIf('=', '1.0', '1')).toBe('T')
        expect(await evalIf('=', 'a', 'a')).toBe('T')
        expect(await evalIf('=', 'a', 'b')).toBe('F')
        expect(await evalIf('=', '1.0', 'x')).toBe('F')
    })
    it('!= 도 숫자면 숫자로 비교한다', async () => {
        expect(await evalIf('!=', '1.0', '1')).toBe('F')
        expect(await evalIf('!=', 'a', 'b')).toBe('T')
    })
    it('> < >= <= 는 Number 로 비교한다', async () => {
        expect(await evalIf('>', '10', '9')).toBe('T')
        expect(await evalIf('<', '10', '9')).toBe('F')
        expect(await evalIf('>=', '9', '9')).toBe('T')
        expect(await evalIf('<=', '10', '9')).toBe('F')
        expect(await evalIf('>', 'a', '1')).toBe('F')
    })
    it('∈ ∋ 는 JSON 으로 읽고 includes, 실패하면 거짓', async () => {
        expect(await evalIf('∈', 'a', '["a","b"]')).toBe('T')
        expect(await evalIf('∈', 'c', '["a","b"]')).toBe('F')
        expect(await evalIf('∈', 'a', 'not json')).toBe('F')
        expect(await evalIf('∋', '["a","b"]', 'b')).toBe('T')
        expect(await evalIf('∋', 'not json', 'b')).toBe('F')
    })
    it('∉ ∌ 는 JSON 으로 읽고 !includes, 실패하면 참', async () => {
        expect(await evalIf('∉', 'c', '["a","b"]')).toBe('T')
        expect(await evalIf('∉', 'a', '["a","b"]')).toBe('F')
        expect(await evalIf('∉', 'a', 'not json')).toBe('T')
        expect(await evalIf('∌', '["a"]', 'a')).toBe('F')
        expect(await evalIf('∌', 'not json', 'a')).toBe('T')
    })
    it('≒ 는 숫자면 차이 0.0001 미만, 아니면 공백 지운 소문자 비교', async () => {
        expect(await evalIf('≒', '1', '1.00001')).toBe('T')
        expect(await evalIf('≒', '1', '1.001')).toBe('F')
        expect(await evalIf('≒', 'A B', 'ab')).toBe('T')
        expect(await evalIf('≒', 'ab', 'abc')).toBe('F')
    })
    it('≒ 의 소문자는 브라우저 언어를 따른다(tr 에서 I 는 ı)', async () => {
        expect(await evalIf('≒', 'I', 'i', 'en-US')).toBe('T')
        expect(await evalIf('≒', 'I', 'i', 'tr')).toBe('F')
        expect(await evalIf('≒', 'I', 'ı', 'tr')).toBe('T')
    })
    it('≡ 는 target 이 true/false/그 밖에 따라 다르다', async () => {
        expect(await evalIf('≡', '1', 'true')).toBe('T')
        expect(await evalIf('≡', 'true', 'true')).toBe('T')
        expect(await evalIf('≡', '0', 'true')).toBe('F')
        expect(await evalIf('≡', '0', 'false')).toBe('T')
        expect(await evalIf('≡', '1', 'false')).toBe('F')
        expect(await evalIf('≡', 'x', 'x')).toBe('T')
        expect(await evalIf('≡', 'x', 'y')).toBe('F')
    })
    it('v2If 의 source 는 항상 변수 이름이고 target 은 targetType 을 따른다', async () => {
        const r = await runEffects([
            set('v', '7'),
            { type: 'v2If', condition: '=', targetType: 'value', target: '7', source: 'v', indent: 0 },
            set('r', 'T', 1),
            { type: 'v2EndIndent', indent: 1 },
        ])
        expect(state(r, 'r')).toBe('T')
    })
    it('v2IfAdvanced 의 sourceType var 는 변수를 읽고 targetType var 도 같다', async () => {
        const r = await runEffects([
            set('a', '5'), set('b', '5'),
            { type: 'v2IfAdvanced', condition: '=', sourceType: 'var', source: 'a', targetType: 'var', target: 'b', indent: 0 },
            set('r', 'T', 1),
            { type: 'v2EndIndent', indent: 1 },
        ])
        expect(state(r, 'r')).toBe('T')
    })
})

describe('if / else 이동', () => {
    it('거짓이면 else 본문을 실행하고, 참이면 else 를 건너뛴다', async () => {
        expect(await evalIf('=', 'a', 'b')).toBe('F')
        expect(await evalIf('=', 'a', 'a')).toBe('T')
    })
    it('중첩 if: 바깥 참, 안쪽 거짓이면 안쪽 else 가 실행되고 뒤 효과가 이어진다', async () => {
        const r = await runEffects([
            { type: 'v2IfAdvanced', condition: '=', sourceType: 'value', source: 'a', targetType: 'value', target: 'a', indent: 0 },
            { type: 'v2IfAdvanced', condition: '=', sourceType: 'value', source: 'a', targetType: 'value', target: 'b', indent: 1 },
            set('r', 'inner-true', 2),
            { type: 'v2EndIndent', indent: 2 },
            { type: 'v2Else', indent: 1 },
            set('r', 'inner-else', 2),
            { type: 'v2EndIndent', indent: 2 },
            { type: 'v2EndIndent', indent: 1 },
            set('after', '1'),
        ])
        expect(state(r, 'r')).toBe('inner-else')
        expect(state(r, 'after')).toBe('1')
    })
    it('바깥 거짓이면 안쪽 전체를 건너뛴다(indent 가 같은 EndIndent 까지)', async () => {
        const r = await runEffects([
            { type: 'v2IfAdvanced', condition: '=', sourceType: 'value', source: 'a', targetType: 'value', target: 'b', indent: 0 },
            { type: 'v2IfAdvanced', condition: '=', sourceType: 'value', source: 'a', targetType: 'value', target: 'a', indent: 1 },
            set('r', 'inner', 2),
            { type: 'v2EndIndent', indent: 2 },
            { type: 'v2EndIndent', indent: 1 },
            set('after', '1'),
        ])
        expect(state(r, 'r')).toBeUndefined()
        expect(state(r, 'after')).toBe('1')
    })
    it('else 가 없으면 거짓일 때 EndIndent 다음 효과가 이어진다', async () => {
        const r = await runEffects([
            { type: 'v2IfAdvanced', condition: '=', sourceType: 'value', source: 'a', targetType: 'value', target: 'b', indent: 0 },
            set('r', 'T', 1),
            { type: 'v2EndIndent', indent: 1 },
            set('after', '1'),
        ])
        expect(state(r, 'r')).toBeUndefined()
        expect(state(r, 'after')).toBe('1')
    })
    it('EndIndent 는 그 indent 의 지역 변수를 지운다', async () => {
        const r = await runEffects([
            { type: 'v2IfAdvanced', condition: '=', sourceType: 'value', source: '1', targetType: 'value', target: '1', indent: 0 },
            { type: 'v2DeclareLocalVar', var: 'x', valueType: 'value', value: '5', indent: 1 },
            { type: 'v2SetVar', operator: '=', var: 'inside', valueType: 'var', value: 'x', indent: 1 },
            { type: 'v2EndIndent', indent: 1 },
            { type: 'v2SetVar', operator: '=', var: 'outside', valueType: 'var', value: 'x', indent: 0 },
        ])
        expect(state(r, 'inside')).toBe('5')
        expect(state(r, 'outside')).toBe('null')
    })
})

describe('반복', () => {
    it('v2Loop + v2BreakLoop', async () => {
        const r = await runEffects([
            { type: 'v2Loop', indent: 0 },
            set('n', '1', 1, '+='),
            { type: 'v2IfAdvanced', condition: '>=', sourceType: 'var', source: 'n', targetType: 'value', target: '3', indent: 1 },
            { type: 'v2BreakLoop', indent: 2 },
            { type: 'v2EndIndent', indent: 2 },
            { type: 'v2EndIndent', indent: 1, endOfLoop: true },
            set('done', '1'),
        ])
        expect(state(r, 'n')).toBe('3')
        expect(state(r, 'done')).toBe('1')
    })
    it('v2LoopNTimes 는 횟수만큼 반복한다', async () => {
        const r = await runEffects([
            { type: 'v2LoopNTimes', value: '3', valueType: 'value', indent: 0 },
            set('total', '1', 1, '+='),
            { type: 'v2EndIndent', indent: 1, endOfLoop: true },
        ])
        expect(state(r, 'total')).toBe('3')
    })
    it('v2LoopNTimes 의 값이 변수이면 끝날 때마다 다시 읽는다', async () => {
        const r = await runEffects([
            { type: 'v2LoopNTimes', value: 'cnt', valueType: 'var', indent: 0 },
            set('total', '1', 1, '+='),
            set('cnt', '2', 1),
            { type: 'v2EndIndent', indent: 1, endOfLoop: true },
        ], { chat: makeChat({ scriptstate: { $cnt: '5' } }) })
        expect(state(r, 'total')).toBe('2')
    })
    it('값이 숫자가 아니면 0 으로 보고 한 번만 실행한다', async () => {
        const r = await runEffects([
            { type: 'v2LoopNTimes', value: 'abc', valueType: 'value', indent: 0 },
            set('total', '1', 1, '+='),
            { type: 'v2EndIndent', indent: 1, endOfLoop: true },
        ])
        expect(state(r, 'total')).toBe('1')
    })
    it('반복 끝을 100 번 넘게 지나면 ctx.sleep(1) 을 부른다', async () => {
        const slept: number[] = []
        const loop = (n: string): triggerEffect[] => [
            { type: 'v2LoopNTimes', value: n, valueType: 'value', indent: 0 },
            { type: 'v2EndIndent', indent: 1, endOfLoop: true },
        ]
        await runEffects(loop('100'), { ctx: { sleep: async (ms) => { slept.push(ms) } } })
        expect(slept).toEqual([])
        await runEffects(loop('150'), { ctx: { sleep: async (ms) => { slept.push(ms) } } })
        expect(slept).toEqual([1])
    })
})

describe('v2StopTrigger', () => {
    it('이 트리거의 나머지 효과를 건너뛴다', async () => {
        const r = await runEffects([set('a', '1'), { type: 'v2StopTrigger', indent: 0 }, set('b', '1')])
        expect(state(r, 'a')).toBe('1')
        expect(state(r, 'b')).toBeUndefined()
    })
})

describe('v2RunTrigger', () => {
    it('자기 자신을 부르면 재귀 횟수 10 에서 멈춘다(모두 11번 실행)', async () => {
        const r = await runEffects([set('cnt', '1', 0, '+='), { type: 'v2RunTrigger', target: 't', indent: 0 }])
        expect(state(r, 'cnt')).toBe('11')
    })
    it('target 은 해석하지 않고 그대로 이름으로 쓴다', async () => {
        const { calls } = await runEffects([{ type: 'v2RunTrigger', target: 'NOPARSE-NAME', indent: 0 }])
        expect(calls.parsed).not.toContain('NOPARSE-NAME')
    })
    it('lowLevelAccess 이면 횟수 제한이 없다(제한을 넘어도 계속 부른다)', async () => {
        const r = await runEffects([
            set('cnt', '1', 0, '+='),
            { type: 'v2IfAdvanced', condition: '<', sourceType: 'var', source: 'cnt', targetType: 'value', target: '15', indent: 0 },
            { type: 'v2RunTrigger', target: 't', indent: 1 },
            { type: 'v2EndIndent', indent: 1 },
        ], { lowLevelAccess: true })
        expect(state(r, 'cnt')).toBe('15')
    })
})

describe('v2ConsoleLog, v2Wait, v2Header, v2Comment', () => {
    it('v2ConsoleLog 는 logger.info 로 값을 남긴다', async () => {
        const { calls } = await runEffects([
            set('v', 'hello'),
            { type: 'v2ConsoleLog', sourceType: 'value', source: 'lit', indent: 0 },
            { type: 'v2ConsoleLog', sourceType: 'var', source: 'v', indent: 0 },
        ])
        expect(calls.log.filter((l) => l[0] === 'info')).toEqual([['info', 'lit'], ['info', 'hello']])
    })
    it('v2Wait 는 ctx.sleep(값*1000)', async () => {
        const slept: number[] = []
        await runEffects([
            { type: 'v2Wait', value: '2', valueType: 'value', indent: 0 },
            { type: 'v2Wait', value: '0.5', valueType: 'value', indent: 0 },
        ], { ctx: { sleep: async (ms) => { slept.push(ms) } } })
        expect(slept).toEqual([2000, 500])
    })
    it('v2Header 와 v2Comment 는 아무것도 하지 않는다', async () => {
        const { result, calls } = await runEffects([
            { type: 'v2Header', indent: 0 },
            { type: 'v2Comment', value: 'x', indent: 0 },
        ])
        expect(result!.chat.scriptstate).toBeUndefined()
        expect(calls.parsed).toEqual([])
    })
})
