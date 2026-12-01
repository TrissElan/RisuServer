import { describe, expect, test } from 'vitest'
import type { toolCallData } from '../../contracts/tools'
import { makeIds, makeStore } from '../tools.testkit'
import { createToolCallCodec } from './toolCallStore'

// 기대값은 원본 reference/src/ts/process/mcp/mcp.ts:360-383 을 따라가 손으로 구했다.
function setup() {
    const store = makeStore()
    const ids = makeIds('call')
    return { store, ids, codec: createToolCallCodec({ store, ids }) }
}

const data = (id: string): toolCallData => ({
    call: { id, name: 'rollDice', arg: { notation: 'd6' } },
    response: [{ type: 'text', text: 'Rolled d6: 3' }],
})

describe('tool call codec', () => {
    test('encode keeps an existing id and returns the marker', async () => {
        const { codec, store } = setup()
        const marker = await codec.encodeToolCall(data('abc'))
        expect(marker).toBe('<tool_call>abc\uf100rollDice</tool_call>\n\n')
        expect(store.map.size).toBe(1)
    })

    test('encode makes an id when it is empty and writes it back into the call', async () => {
        const { codec, ids } = setup()
        const call = data('')
        const marker = await codec.encodeToolCall(call)
        expect(call.call.id).toBe('call-1')
        expect(ids.used).toEqual(['call-1'])
        expect(marker).toBe('<tool_call>call-1\uf100rollDice</tool_call>\n\n')
    })

    test('decode finds the stored call by the id before the separator', async () => {
        const { codec } = setup()
        await codec.encodeToolCall(data('abc'))
        expect(await codec.decodeToolCall('abc\uf100rollDice')).toEqual(data('abc'))
        expect(await codec.decodeToolCall('  abc\uf100rollDice  ')).toEqual(data('abc'))
        expect(await codec.decodeToolCall('abc\uf100rollDice</tool_call>')).toEqual(data('abc'))
    })

    test('decode returns undefined for an empty id or an unknown id', async () => {
        const { codec } = setup()
        expect(await codec.decodeToolCall('')).toBeUndefined()
        expect(await codec.decodeToolCall('\uf100name')).toBeUndefined()
        expect(await codec.decodeToolCall('zzz\uf100name')).toBeUndefined()
    })

    // 원본의 저장소는 IndexedDB 구조화 복제(mcp.ts:355-364)이므로 기대값은 structuredClone(넣은 값)이다.
    describe('values that a JSON round trip would change (structured clone)', () => {
        const tool = (id: string, arg: unknown, response: unknown): toolCallData => ({ call: { id, name: 't', arg }, response: response as any })

        test('arg undefined keeps the key', async () => {
            const { codec } = setup()
            const call = tool('u1', undefined, [{ type: 'text', text: 'r' }])
            await codec.encodeToolCall(call)
            const back = (await codec.decodeToolCall('u1\uf100t'))!
            expect('arg' in back.call).toBe(true)
            expect(back.call.arg).toBeUndefined()
            expect(back).toStrictEqual(structuredClone(call))
        })

        test.each([
            ['NaN', () => NaN],
            ['Infinity', () => Infinity],
            ['Date', () => new Date(1700000000123)],
            ['Uint8Array', () => new Uint8Array([1, 2, 255])],
            ['Map', () => new Map<any, any>([['a', 1], ['b', { c: undefined }]])],
            ['Set', () => new Set([1, 'x'])],
            ['array with undefined', () => [undefined, 1]],
            ['deep undefined property', () => ({ a: { b: undefined, c: 1 } })],
        ])('response text %s comes back as the structured clone', async (_name, make) => {
            const { codec } = setup()
            const call = tool('v1', { k: 1 }, [{ type: 'text', text: make() }])
            await codec.encodeToolCall(call)
            const back = (await codec.decodeToolCall('v1\uf100t'))!
            expect(back).toStrictEqual(structuredClone(call))
        })

        test('Uint8Array keeps its prototype', async () => {
            const { codec } = setup()
            await codec.encodeToolCall(tool('p1', {}, [{ type: 'text', text: new Uint8Array([7]) }]))
            const back = (await codec.decodeToolCall('p1\uf100t'))!
            expect(Object.getPrototypeOf((back.response[0] as any).text)).toBe(Uint8Array.prototype)
        })

        test('changing the object after saving does not change what comes back', async () => {
            const { codec } = setup()
            const call = tool('m1', { a: [1] }, [{ type: 'text', text: 'r' }])
            const expected = structuredClone(call)
            await codec.encodeToolCall(call)
            ;(call.response[0] as any).text = 'changed'
            call.call.arg.a.push(2)
            expect(await codec.decodeToolCall('m1\uf100t')).toStrictEqual(expected)
        })

        test('decoding twice gives different objects', async () => {
            const { codec } = setup()
            await codec.encodeToolCall(tool('d1', { a: 1 }, [{ type: 'text', text: 'r' }]))
            const x = (await codec.decodeToolCall('d1\uf100t'))!
            const y = (await codec.decodeToolCall('d1\uf100t'))!
            expect(x).not.toBe(y)
            x.call.arg.a = 99
            expect(y.call.arg.a).toBe(1)
        })

        test('a call that holds a function is rejected with DataCloneError, nothing is stored, the id is already filled', async () => {
            const { codec, store, ids } = setup()
            const call = tool('', { f: () => 1 }, [{ type: 'text', text: 'r' }])
            await expect(codec.encodeToolCall(call)).rejects.toMatchObject({ name: 'DataCloneError' })
            expect(store.map.size).toBe(0)
            expect(call.call.id).toBe('call-1')
            expect(ids.used).toEqual(['call-1'])
            expect(await codec.decodeToolCall('call-1\uf100t')).toBeUndefined()
        })

        test('another codec instance with the same store decodes it', async () => {
            const { codec, store, ids } = setup()
            const call = tool('o1', undefined, [{ type: 'text', text: new Date(5) }])
            await codec.encodeToolCall(call)
            const other = createToolCallCodec({ store, ids })
            expect(await other.decodeToolCall('o1\uf100t')).toStrictEqual(structuredClone(call))
        })
    })

    test('decode of text that still has the opening tag is empty like the original (slice(n, 0))', async () => {
        const { codec } = setup()
        await codec.encodeToolCall(data('abc'))
        expect(await codec.decodeToolCall('<tool_call>abc\uf100rollDice</tool_call>')).toBeUndefined()
    })
})
