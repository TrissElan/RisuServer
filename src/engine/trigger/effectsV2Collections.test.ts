import { describe, expect, it } from 'vitest'
import type { triggerEffect } from '../../domain/script'
import { makeChat, runEffects } from './trigger.testkit'

// 기대값은 원본 reference/src/ts/process/triggers.ts:2160-2302, 2344-2360, 2640-2750 을 읽고 손으로 구했다.
type Result = Awaited<ReturnType<typeof runEffects>>
const state = (r: Result, key: string) => r.result!.chat.scriptstate?.['$' + key]
// 변수 v 에 초기값을 넣고 효과를 실행한다. v 를 안 주면 변수가 없다('null').
const withVar = (effect: triggerEffect, v?: string) => runEffects([effect], v === undefined ? {} : { chat: makeChat({ scriptstate: { $v: v } }) })
const VAL = (value: string) => ({ valueType: 'value' as const, value })
const IDX = (index: string) => ({ indexType: 'value' as const, index })

describe('배열', () => {
    it('v2MakeArrayVar: 빈 배열을 만든다', async () => {
        expect(state(await withVar({ type: 'v2MakeArrayVar', var: 'v', indent: 0 }), 'v')).toBe('[]')
    })
    it('v2MakeArrayVar: 해석한 이름이 [ ] 로 감싸이면 abort 로 끝난다(런트리거 결과 undefined)', async () => {
        const r = await runEffects([
            { type: 'v2SetVar', operator: '=', var: 'a', ...VAL('1'), indent: 0 },
            { type: 'v2MakeArrayVar', var: '[x]', indent: 0 },
            { type: 'v2SetVar', operator: '=', var: 'b', ...VAL('1'), indent: 0 },
        ])
        expect(r.result).toBeUndefined()
        const dbState = r.char.chats[0].scriptstate
        expect(dbState).toEqual({ $a: '1' })
        expect(r.calls.reloadGuiCount.count).toBe(0)
    })
    it('v2GetArrayVarLength', async () => {
        expect(state(await withVar({ type: 'v2GetArrayVarLength', var: 'v', outputVar: 'o', indent: 0 }, '["a","b"]'), 'o')).toBe('2')
        expect(state(await withVar({ type: 'v2GetArrayVarLength', var: 'v', outputVar: 'o', indent: 0 }, 'nope'), 'o')).toBe('0')
    })
    it('v2GetArrayVar: 범위 밖이나 실패는 null, 문자열이 아닌 값은 그대로 넘긴다', async () => {
        const get = (i: string, v: string) => withVar({ type: 'v2GetArrayVar', var: 'v', ...IDX(i), outputVar: 'o', indent: 0 }, v)
        expect(state(await get('1', '["a","b"]'), 'o')).toBe('b')
        expect(state(await get('5', '["a","b"]'), 'o')).toBe('null')
        expect(state(await get('0', 'nope'), 'o')).toBe('null')
        expect(state(await get('0', '[1,2]'), 'o')).toBe(1)
    })
    it('v2PushArrayVar: 끝에 넣고, 배열이 아니면 [] 로 되돌린다', async () => {
        const push = (v?: string) => withVar({ type: 'v2PushArrayVar', var: 'v', ...VAL('x'), indent: 0 }, v)
        expect(state(await push('["a"]'), 'v')).toBe('["a","x"]')
        expect(state(await push('nope'), 'v')).toBe('[]')
        expect(state(await push(), 'v')).toBe('[]')
    })
    it('v2PopArrayVar: 출력 먼저 그 다음 배열, 빈 배열이면 null, 실패하면 배열 [] 과 출력 null', async () => {
        const pop = (v?: string) => withVar({ type: 'v2PopArrayVar', var: 'v', outputVar: 'o', indent: 0 }, v)
        const a = await pop('["a","b"]')
        expect(state(a, 'o')).toBe('b')
        expect(state(a, 'v')).toBe('["a"]')
        const b = await pop('[]')
        expect(state(b, 'o')).toBe('null')
        expect(state(b, 'v')).toBe('[]')
        const c = await pop('nope')
        expect(state(c, 'o')).toBe('null')
        expect(state(c, 'v')).toBe('[]')
    })
    it('v2ShiftArrayVar', async () => {
        const shift = (v?: string) => withVar({ type: 'v2ShiftArrayVar', var: 'v', outputVar: 'o', indent: 0 }, v)
        const a = await shift('["a","b"]')
        expect(state(a, 'o')).toBe('a')
        expect(state(a, 'v')).toBe('["b"]')
        const b = await shift('[]')
        expect(state(b, 'o')).toBe('null')
        const c = await shift('nope')
        expect(state(c, 'o')).toBe('null')
        expect(state(c, 'v')).toBe('[]')
    })
    it('v2UnshiftArrayVar', async () => {
        const unshift = (v?: string) => withVar({ type: 'v2UnshiftArrayVar', var: 'v', ...VAL('x'), indent: 0 }, v)
        expect(state(await unshift('["a"]'), 'v')).toBe('["x","a"]')
        expect(state(await unshift('nope'), 'v')).toBe('[]')
    })
    it('v2SpliceArrayVar: 그 자리에 끼워 넣는다', async () => {
        const splice = (v?: string) => withVar({ type: 'v2SpliceArrayVar', var: 'v', start: '1', startType: 'value', item: 'x', itemType: 'value', indent: 0 }, v)
        expect(state(await splice('["a","b"]'), 'v')).toBe('["a","x","b"]')
        expect(state(await splice('nope'), 'v')).toBe('[]')
    })
    it('v2SliceArrayVar', async () => {
        const slice = (v?: string) => withVar({ type: 'v2SliceArrayVar', var: 'v', start: '1', startType: 'value', end: '3', endType: 'value', outputVar: 'o', indent: 0 }, v)
        expect(state(await slice('["a","b","c","d"]'), 'o')).toBe('["b","c"]')
        expect(state(await slice('nope'), 'o')).toBe('[]')
    })
    it('v2GetIndexOfValueInArrayVar', async () => {
        const idx = (value: string, v?: string) => withVar({ type: 'v2GetIndexOfValueInArrayVar', var: 'v', ...VAL(value), outputVar: 'o', indent: 0 }, v)
        expect(state(await idx('b', '["a","b"]'), 'o')).toBe('1')
        expect(state(await idx('z', '["a","b"]'), 'o')).toBe('-1')
        expect(state(await idx('b', 'nope'), 'o')).toBe('-1')
    })
    it('v2RemoveIndexFromArrayVar', async () => {
        const rm = (v?: string) => withVar({ type: 'v2RemoveIndexFromArrayVar', var: 'v', ...IDX('0'), indent: 0 }, v)
        expect(state(await rm('["a","b"]'), 'v')).toBe('["b"]')
        expect(state(await rm('nope'), 'v')).toBe('[]')
    })
    it('v2SetArrayVar: 그 자리에 쓰고, 길이를 넘으면 null 로 채운다, 실패는 삼킨다, index 가 NaN 이면 끝', async () => {
        const setAt = (i: string, v?: string) => withVar({ type: 'v2SetArrayVar', var: 'v', ...IDX(i), ...VAL('z'), indent: 0 }, v)
        expect(state(await setAt('1', '["a","b"]'), 'v')).toBe('["a","z"]')
        expect(state(await setAt('3', '["a"]'), 'v')).toBe('["a",null,null,"z"]')
        const bad = await setAt('0', 'nope')
        expect(state(bad, 'v')).toBe('nope')
        const nan = await setAt('abc', '["a"]')
        expect(state(nan, 'v')).toBe('["a"]')
    })
})

describe('사전', () => {
    it('v2MakeDictVar: 빈 사전을 만든다', async () => {
        expect(state(await withVar({ type: 'v2MakeDictVar', var: 'v', indent: 0 }), 'v')).toBe('{}')
    })
    it('v2MakeDictVar, v2ClearDict: 해석하지 않은 var 가 { } 로 감싸이면 abort', async () => {
        for (const type of ['v2MakeDictVar', 'v2ClearDict'] as const) {
            const r = await runEffects([
                { type: 'v2SetVar', operator: '=', var: 'a', ...VAL('1'), indent: 0 },
                { type, var: '{x}', indent: 0 },
                { type: 'v2SetVar', operator: '=', var: 'b', ...VAL('1'), indent: 0 },
            ])
            expect(r.result).toBeUndefined()
            expect(r.char.chats[0].scriptstate).toEqual({ $a: '1' })
        }
    })
    it('v2ClearDict: 사전을 비운다', async () => {
        expect(state(await withVar({ type: 'v2ClearDict', var: 'v', indent: 0 }, '{"a":"1"}'), 'v')).toBe('{}')
    })
    it('v2GetDictVar: varType value 는 값이 JSON, var 는 변수, 없는 키와 실패는 null', async () => {
        const get = (varType: 'value'|'var', varText: string, key: string, v?: string) =>
            withVar({ type: 'v2GetDictVar', var: varText, varType, key, keyType: 'value', outputVar: 'o', indent: 0 }, v)
        expect(state(await get('value', '{"a":"1"}', 'a'), 'o')).toBe('1')
        expect(state(await get('var', 'v', 'a', '{"a":"2"}'), 'o')).toBe('2')
        expect(state(await get('value', '{"a":"1"}', 'z'), 'o')).toBe('null')
        expect(state(await get('value', 'nope', 'a'), 'o')).toBe('null')
    })
    it('v2SetDictVar: var 를 읽어 키를 쓰고, 실패하면 새 사전, varType value 는 아무것도 안 한다', async () => {
        const setKey = (varType: 'value'|'var', v?: string) =>
            withVar({ type: 'v2SetDictVar', var: 'v', varType, key: 'k', keyType: 'value', ...VAL('x'), indent: 0 }, v)
        expect(state(await setKey('var', '{"a":"1"}'), 'v')).toBe('{"a":"1","k":"x"}')
        expect(state(await setKey('var', 'nope'), 'v')).toBe('{"k":"x"}')
        expect(state(await setKey('var'), 'v')).toBe('{"k":"x"}')
        expect(state(await setKey('value', '{"a":"1"}'), 'v')).toBe('{"a":"1"}')
    })
    it('v2SetDictVar: 실패 뒤에 값과 키를 다시 해석한다', async () => {
        const r = await withVar({ type: 'v2SetDictVar', var: 'v', varType: 'var', key: 'KEY', keyType: 'value', ...VAL('VAL'), indent: 0 }, 'nope')
        expect(r.calls.parsed.filter((t) => t === 'VAL' || t === 'KEY')).toEqual(['VAL', 'KEY', 'VAL', 'KEY'])
    })
    it('v2DeleteDictKey', async () => {
        const del = (varType: 'value'|'var', v?: string) =>
            withVar({ type: 'v2DeleteDictKey', var: 'v', varType, key: 'a', keyType: 'value', indent: 0 }, v)
        expect(state(await del('var', '{"a":"1","b":"2"}'), 'v')).toBe('{"b":"2"}')
        expect(state(await del('var', 'nope'), 'v')).toBe('{}')
        expect(state(await del('value', '{"a":"1"}'), 'v')).toBe('{"a":"1"}')
        expect(state(await del('value', 'nope'), 'v')).toBe('nope')
    })
    it('v2HasDictKey: 자기 키만 센다', async () => {
        const has = (key: string, v: string) =>
            withVar({ type: 'v2HasDictKey', var: 'v', varType: 'var', key, keyType: 'value', outputVar: 'o', indent: 0 }, v)
        expect(state(await has('a', '{"a":"1"}'), 'o')).toBe('1')
        expect(state(await has('b', '{"a":"1"}'), 'o')).toBe('0')
        expect(state(await has('toString', '{"a":"1"}'), 'o')).toBe('0')
        expect(state(await has('a', 'nope'), 'o')).toBe('0')
    })
    it('v2GetDictSize, v2GetDictKeys, v2GetDictValues', async () => {
        const dict = '{"a":"1","b":2}'
        expect(state(await withVar({ type: 'v2GetDictSize', var: 'v', varType: 'var', outputVar: 'o', indent: 0 }, dict), 'o')).toBe('2')
        expect(state(await withVar({ type: 'v2GetDictKeys', var: 'v', varType: 'var', outputVar: 'o', indent: 0 }, dict), 'o')).toBe('["a","b"]')
        expect(state(await withVar({ type: 'v2GetDictValues', var: 'v', varType: 'var', outputVar: 'o', indent: 0 }, dict), 'o')).toBe('["1",2]')
        expect(state(await withVar({ type: 'v2GetDictSize', var: 'v', varType: 'var', outputVar: 'o', indent: 0 }, 'nope'), 'o')).toBe('0')
        expect(state(await withVar({ type: 'v2GetDictKeys', var: 'v', varType: 'var', outputVar: 'o', indent: 0 }, 'nope'), 'o')).toBe('[]')
        expect(state(await withVar({ type: 'v2GetDictValues', var: 'v', varType: 'var', outputVar: 'o', indent: 0 }, 'nope'), 'o')).toBe('[]')
    })
})
