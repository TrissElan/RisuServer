import { describe, expect, it } from 'vitest'
import type { triggerEffect } from '../../domain/script'
import { makeChat, runEffects } from './trigger.testkit'

// 기대값은 원본 reference/src/ts/process/triggers.ts:1945-1965, 2036-2118, 2303-2308, 2609-2621, 2751-2804 를 읽고 손으로 구했다.
const state = (r: { result?: { chat: { scriptstate?: Record<string, unknown> } } | null }, key: string) => r.result!.chat.scriptstate?.['$' + key]
const V = (value: string) => ({ valueType: 'value' as const, value })

describe('v2ExtractRegex', () => {
    const extract = (value: string, regex: string, result: string, flags = '') => runEffects([
        { type: 'v2ExtractRegex', ...V(value), regex, regexType: 'value', flags, flagsType: 'value', result, resultType: 'value', outputVar: 'o', indent: 0 },
    ])
    it('$n, $&, $$ 를 바꾸고 없는 그룹은 빈 글자', async () => {
        expect(state(await extract('abc123', '([a-z]+)(\\d+)', '$2-$1-$&-$$-$9'), 'o')).toBe('123-abc-abc123-$-')
    })
    it('맞는 것이 없으면 $n 과 $& 를 지운다', async () => {
        expect(state(await extract('abc', 'zzz', '$2-$1-$&-$$-$9'), 'o')).toBe('---$-')
    })
    it('잘못된 정규식은 예외가 그대로 나간다', async () => {
        await expect(extract('a', '(', 'x')).rejects.toThrow()
    })
    it('값, 정규식, flags, 결과 형식을 이 차례로 해석한 뒤 출력 변수를 해석한다', async () => {
        const { calls } = await extract('VAL', 'REG', 'RES', '')
        expect(calls.parsed.slice(0, 4)).toEqual(['VAL', 'REG', '', 'RES'])
        expect(calls.parsed[4]).toBe('o')
    })
})

describe('v2Random', () => {
    it('ctx.random 을 한 번 쓰고 floor(r*(max-min+1)+min)', async () => {
        let calls = 0
        const r = await runEffects([
            { type: 'v2Random', min: '1', minType: 'value', max: '10', maxType: 'value', outputVar: 'o', indent: 0 },
        ], { ctx: { random: { random: () => { calls++; return 0.5 } } } })
        expect(state(r, 'o')).toBe('6')
        expect(calls).toBe(1)
    })
    it('min, max 가 변수일 수 있고 숫자가 아니면 NaN 글자', async () => {
        const r = await runEffects([
            { type: 'v2Random', min: 'lo', minType: 'var', max: 'x', maxType: 'value', outputVar: 'o', indent: 0 },
        ], { chat: makeChat({ scriptstate: { $lo: '3' } }) })
        expect(state(r, 'o')).toBe('NaN')
    })
})

describe('글자 다루기', () => {
    it('v2GetCharAt: 범위 밖이면 null', async () => {
        const r = await runEffects([
            { type: 'v2GetCharAt', source: 'abc', sourceType: 'value', index: '1', indexType: 'value', outputVar: 'a', indent: 0 },
            { type: 'v2GetCharAt', source: 'abc', sourceType: 'value', index: '9', indexType: 'value', outputVar: 'b', indent: 0 },
        ])
        expect(state(r, 'a')).toBe('b')
        expect(state(r, 'b')).toBe('null')
    })
    it('v2GetCharCount', async () => {
        const r = await runEffects([{ type: 'v2GetCharCount', source: 'abcd', sourceType: 'value', outputVar: 'o', indent: 0 }])
        expect(state(r, 'o')).toBe('4')
    })
    it('v2ToLowerCase, v2ToUpperCase 는 로케일 없이 바꾼다(tr 이어도 I 는 i)', async () => {
        const r = await runEffects([
            { type: 'v2ToLowerCase', source: 'ABI', sourceType: 'value', outputVar: 'lo', indent: 0 },
            { type: 'v2ToUpperCase', source: 'abi', sourceType: 'value', outputVar: 'up', indent: 0 },
        ], { ctx: { clientInfo: { screenWidth: 0, screenHeight: 0, language: 'tr', timeZone: 'UTC' } } })
        expect(state(r, 'lo')).toBe('abi')
        expect(state(r, 'up')).toBe('ABI')
    })
    it('v2SetCharAt: 글자 단위로 바꾼다', async () => {
        const r = await runEffects([
            { type: 'v2SetCharAt', source: 'abc', sourceType: 'value', index: '1', indexType: 'value', ...V('XY'), outputVar: 'o', indent: 0 },
        ])
        expect(state(r, 'o')).toBe('aXYc')
    })
    it('v2ConcatString', async () => {
        const r = await runEffects([
            { type: 'v2SetVar', operator: '=', var: 'v', ...V('B'), indent: 0 },
            { type: 'v2ConcatString', source1: 'A', source1Type: 'value', source2: 'v', source2Type: 'var', outputVar: 'o', indent: 0 },
        ])
        expect(state(r, 'o')).toBe('AB')
    })
})

describe('v2SplitString', () => {
    const split = (delimiterType: 'value'|'var'|'regex', delimiter: string, source: string) => runEffects([
        { type: 'v2SplitString', source, sourceType: 'value', delimiter, delimiterType, outputVar: 'o', indent: 0 },
    ], { chat: makeChat({ scriptstate: { $d: ',' } }) })
    it('값 구분자', async () => {
        expect(state(await split('value', ',', 'a,b,c'), 'o')).toBe('["a","b","c"]')
    })
    it('변수 구분자', async () => {
        expect(state(await split('var', 'd', 'a,b'), 'o')).toBe('["a","b"]')
    })
    it('regex: /패턴/플래그 형식', async () => {
        expect(state(await split('regex', '/[,;]/', 'a,b;c'), 'o')).toBe('["a","b","c"]')
    })
    it('regex: 형식이 아니면 그대로 정규식', async () => {
        expect(state(await split('regex', '\\s+', 'a  b c'), 'o')).toBe('["a","b","c"]')
    })
    it('regex: 잘못된 정규식이면 [source]', async () => {
        expect(state(await split('regex', '(', 'a(b'), 'o')).toBe('["a(b"]')
    })
})

describe('v2JoinArrayVar', () => {
    const join = (arr: string, delimiter: string) => runEffects([
        { type: 'v2JoinArrayVar', var: arr, varType: 'value', delimiter, delimiterType: 'value', outputVar: 'o', indent: 0 },
    ])
    it('배열을 구분자로 잇는다', async () => {
        expect(state(await join('["a","b"]', '-'), 'o')).toBe('a-b')
    })
    it('JSON 이 아니면 빈 글자', async () => {
        expect(state(await join('nope', '-'), 'o')).toBe('')
    })
})

describe('v2RegexTest', () => {
    const test = (value: string, regex: string, flags = '') => runEffects([
        { type: 'v2RegexTest', ...V(value), regex, regexType: 'value', flags, flagsType: 'value', outputVar: 'o', indent: 0 },
    ])
    it('맞으면 1, 아니면 0', async () => {
        expect(state(await test('abc', 'b'), 'o')).toBe('1')
        expect(state(await test('abc', 'z'), 'o')).toBe('0')
        expect(state(await test('ABC', 'b', 'i'), 'o')).toBe('1')
    })
    it('잘못된 정규식이면 0', async () => {
        expect(state(await test('abc', '('), 'o')).toBe('0')
    })
})

describe('v2Calculate', () => {
    it('$변수를 숫자로 바꾼 뒤에 calcString 을 부른다', async () => {
        const seen: string[] = []
        const r = await runEffects([
            { type: 'v2Calculate', expression: '$a+$b*$c+$none', expressionType: 'value', outputVar: 'o', indent: 0 },
        ], {
            chat: makeChat({ scriptstate: { $a: '3', $b: 'x', $c: '1.50' } }),
            ctx: { calcString: (t) => { seen.push(t); return 7 } },
        })
        expect(seen).toEqual(['3+0*1.5+0'])
        expect(state(r, 'o')).toBe('7')
    })
    it('calcString 이 던지면 0', async () => {
        const r = await runEffects([
            { type: 'v2Calculate', expression: '1', expressionType: 'value', outputVar: 'o', indent: 0 },
        ], { ctx: { calcString: () => { throw new Error('bad') } } })
        expect(state(r, 'o')).toBe('0')
    })
})

describe('v2ReplaceString', () => {
    const replace = (source: string, regex: string, result: string, replacement: string, flags = '') => runEffects([
        { type: 'v2ReplaceString', source, sourceType: 'value', regex, regexType: 'value', result, resultType: 'value', replacement, replacementType: 'value', flags, flagsType: 'value', outputVar: 'o', indent: 0 },
    ] as triggerEffect[])
    it('$0 단독이면 매치 전체를 replacement 로 바꾼다', async () => {
        expect(state(await replace('abc abc', 'b', '$0', 'X', 'g'), 'o')).toBe('aXc aXc')
    })
    it('$1 단독이면 매치 안의 그 그룹만 replacement 로 바꾼다', async () => {
        expect(state(await replace('abc', '(b)(c)', '$1', 'X'), 'o')).toBe('aXc')
    })
    it('없는 그룹을 $3 단독으로 부르면 형식 문자열 처리로 넘어가 빈 글자', async () => {
        expect(state(await replace('abc', '(b)(c)', '$3', 'X'), 'o')).toBe('a')
    })
    it('형식 문자열의 $n, $&, $$', async () => {
        expect(state(await replace('abc', '(b)(c)', '[$1|$0|$&|$$|$5]', 'X'), 'o')).toBe('a[b|bc|bc|$|]')
    })
    it('잘못된 정규식이면 source 를 그대로 낸다', async () => {
        expect(state(await replace('abc', '(', '$0', 'X'), 'o')).toBe('abc')
    })
})
