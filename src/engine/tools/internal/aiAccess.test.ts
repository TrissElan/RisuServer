import { describe, expect, test } from 'vitest'
import type { requestDataArgument, requestDataResponse } from '../../contracts/llmRequest'
import { AIAccessClient } from './aiAccess'

// 기대값은 원본 reference/src/ts/process/mcp/aiaccess.ts:53-82 를 따라가 손으로 구했다.
function setup(response: requestDataResponse) {
    const calls: { arg: requestDataArgument, model: string }[] = []
    const client = new AIAccessClient({
        requestChatData: async (arg, model) => {
            calls.push({ arg, model })
            return response
        },
    })
    return { client, calls }
}

describe('AIAccessClient', () => {
    test('server info', () => {
        const { client } = setup({ type: 'success', result: '' })
        expect(client.url).toBe('internal:aiaccess')
        expect(client.serverInfo.serverInfo.name).toBe('AI Access Client')
        expect(client.serverInfo.instructions).toBe('Client for accessing AI services and tools.')
    })

    test('tool list has runLLM with the original schema', async () => {
        const { client } = setup({ type: 'success', result: '' })
        const tools = await client.getToolList()
        expect(tools.map((t) => t.name)).toEqual(['runLLM'])
        expect(tools[0].inputSchema.required).toEqual(['model', 'messages'])
        expect(tools[0].inputSchema.properties.model.enum).toEqual(['normal', 'lite'])
        expect(tools[0].inputSchema.properties.messages.items.required).toEqual(['role', 'content'])
    })

    test('normal model uses "model", messages keep only role and content, bias is empty', async () => {
        const { client, calls } = setup({ type: 'success', result: 'hi' })
        const r = await client.callTool('runLLM', {
            model: 'normal',
            messages: [{ role: 'user', content: 'a', extra: 1 }, { role: 'system', content: 'b' }],
        })
        expect(calls).toEqual([{
            arg: { formated: [{ role: 'user', content: 'a' }, { role: 'system', content: 'b' }], bias: {} },
            model: 'model',
        }])
        expect(r).toEqual([{ type: 'text', text: '{"success":true,"message":"hi"}' }])
    })

    test('lite model uses "otherAx"', async () => {
        const { client, calls } = setup({ type: 'success', result: 'x' })
        await client.callTool('runLLM', { model: 'lite', messages: [] })
        expect(calls[0].model).toBe('otherAx')
    })

    test('a failed request reports success false with the result text', async () => {
        const { client } = setup({ type: 'fail', result: 'boom' })
        const r = await client.callTool('runLLM', { model: 'normal', messages: [] })
        expect(r).toEqual([{ type: 'text', text: '{"success":false,"message":"boom"}' }])
    })

    test('invalid arguments', async () => {
        const { client, calls } = setup({ type: 'success', result: '' })
        const expected = [{ type: 'text', text: 'Invalid arguments for runLLM. Please provide a valid model and messages.' }]
        expect(await client.callTool('runLLM', { messages: [] })).toEqual(expected)
        expect(await client.callTool('runLLM', { model: 'normal' })).toEqual(expected)
        expect(await client.callTool('runLLM', { model: 'normal', messages: 'x' })).toEqual(expected)
        expect(calls).toEqual([])
    })

    test('unknown method', async () => {
        const { client } = setup({ type: 'success', result: '' })
        expect(await client.callTool('zzz', {})).toEqual([{ type: 'text', text: 'Method zzz not found.' }])
    })
})
