import { describe, expect, test } from 'vitest'
import { createPluginMcpRegistry } from './pluginTools'

// 기대값은 원본 reference/src/ts/process/mcp/pluginmcp.ts 와 internalmcp.ts 를 따라가 손으로 구했다.
const identity = { identifier: 'plugin:demo', name: 'Demo', version: '2.0', description: 'demo tools' }

describe('plugin MCP registry', () => {
    test('identifier must start with "plugin:"', async () => {
        const reg = createPluginMcpRegistry()
        await expect(reg.registerMCPModule({ ...identity, identifier: 'demo' }, async () => [], async () => [])).rejects.toThrow("MCP module identifier must start with 'plugin:'.")
        expect(reg.get('demo')).toBeUndefined()
    })

    test('registered client exposes server info and forwards the two functions', async () => {
        const reg = createPluginMcpRegistry()
        const calls: [string, unknown][] = []
        await reg.registerMCPModule(
            identity,
            async () => [{ name: 't', description: 'd', inputSchema: {} }],
            async (name, args) => { calls.push([name, args]); return [{ type: 'text', text: 'ok' }] },
        )
        const client = reg.get('plugin:demo')!
        expect(client.url).toBe('plugin:demo')
        expect(client.serverInfo.serverInfo).toEqual({ name: 'Demo', version: '2.0' })
        expect(client.serverInfo.instructions).toBe('demo tools')
        expect(client.serverInfo.capabilities).toEqual({ tools: {} })
        expect(await client.getToolList()).toEqual([{ name: 't', description: 'd', inputSchema: {} }])
        expect(await client.callTool('t', { a: 1 })).toEqual([{ type: 'text', text: 'ok' }])
        expect(calls).toEqual([['t', { a: 1 }]])
    })

    test('registering again replaces and unregister removes', async () => {
        const reg = createPluginMcpRegistry()
        await reg.registerMCPModule(identity, async () => [], async () => [])
        const first = reg.get('plugin:demo')
        await reg.registerMCPModule({ ...identity, name: 'Demo2' }, async () => [], async () => [])
        expect(reg.get('plugin:demo')).not.toBe(first)
        expect(reg.get('plugin:demo')!.serverInfo.serverInfo.name).toBe('Demo2')
        await reg.unregisterMCPModule('plugin:demo')
        expect(reg.get('plugin:demo')).toBeUndefined()
    })

    test('registries do not share state', async () => {
        const a = createPluginMcpRegistry()
        const b = createPluginMcpRegistry()
        await a.registerMCPModule(identity, async () => [], async () => [])
        expect(b.get('plugin:demo')).toBeUndefined()
    })
})
