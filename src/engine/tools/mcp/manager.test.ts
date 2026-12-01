import { describe, expect, test } from 'vitest'
import type { Logger } from '../../../ports/logger'
import type { UrlOpener } from '../../../ports/urlOpener'
import { DiceClient } from '../internal/dice'
import { createInternalClientFactories } from '../internal/factories'
import { jsonResponse, makeDb, makeHttp, makeIds, makeStore, makeUserDialog, text } from '../tools.testkit'
import { MCPClientLike } from './clientLike'
import { createMcpManager, EXCLUDED_INTERNAL_MCPS, type McpManagerDeps } from './manager'
import { createPluginMcpRegistry } from './pluginTools'

// 기대값은 원본 reference/src/ts/process/mcp/mcp.ts:23-344 를 따라가 손으로 구했다.
class FakeClient extends MCPClientLike {
    destroyed = 0
    constructor(url: string, private toolName: string, private reply = 'reply') {
        super(url)
        this.serverInfo.serverInfo.name = `Fake ${toolName}`
    }
    async getToolList() { return [{ name: this.toolName, description: 'd', inputSchema: {} }] }
    async callTool(name: string, args: any) { return [{ type: 'text' as const, text: `${this.reply}:${name}:${JSON.stringify(args)}` }] }
    destroy() { this.destroyed += 1 }
}

function makeLogger() {
    const errors: unknown[][] = []
    const logger: Logger = { debug() {}, info() {}, warn() {}, error: (...a) => { errors.push(a) } }
    return { logger, errors }
}

function setup(over: Partial<McpManagerDeps> & { modules?: string[], inputAnswers?: string[] } = {}) {
    const state = { modules: over.modules ?? [] as string[] }
    const { http, calls } = makeHttp(() => jsonResponse({}))
    const opened: string[] = []
    const urlOpener: UrlOpener = { openURL: (u) => { opened.push(u) } }
    const userDialog = makeUserDialog(over.inputAnswers)
    const log = makeLogger()
    const db = makeDb()
    const deps: McpManagerDeps = {
        http,
        ids: makeIds(),
        userDialog,
        urlOpener,
        store: makeStore(),
        logger: log.logger,
        getDatabase: () => db,
        getModuleMcps: () => state.modules,
        internalClients: {
            ...createInternalClientFactories({
                aiAccess: { requestChatData: async () => ({ type: 'success', result: 'x' }) },
                dice: { random: { random: () => 0 } },
                googleSearch: { http, userDialog, store: makeStore() },
                graphMem: { chatVars: { getChatVar: () => 'null', setChatVar: () => true }, createEmbedder: () => ({ embedDocuments: async () => {}, similaritySearch: async () => [] }) },
            }),
            'internal:risuai': () => new FakeClient('internal:risuai', 'risuTool', 'R'),
        },
        pluginMcps: createPluginMcpRegistry(),
        ...over,
    }
    return { manager: createMcpManager(deps), state, deps, calls, db, userDialog: deps.userDialog as typeof userDialog, log, opened }
}

describe('tool list', () => {
    test('collects tools of every configured module with the url they came from', async () => {
        const { manager, state } = setup({ modules: ['internal:dice', 'internal:aiaccess'] })
        const tools = await manager.getTools()
        expect(tools.map((t) => [t.name, t.mcpURL])).toEqual([['rollDice', 'internal:dice'], ['runLLM', 'internal:aiaccess']])
        expect(state.modules.length).toBe(2)
    })

    test('the file tool bundle (internal:fs) never appears, is never created and is never called', async () => {
        const created: string[] = []
        const { manager } = setup({
            modules: ['internal:fs', 'internal:dice'],
            internalClients: {
                'internal:dice': () => { created.push('dice'); return new DiceClient({ random: { random: () => 0 } }) },
                'internal:fs': () => { created.push('fs'); return new FakeClient('internal:fs', 'readFile') },
                'internal:risuai': () => { created.push('risuai'); return new FakeClient('internal:risuai', 'risuTool', 'R') },
            },
        })
        expect((await manager.getTools()).map((t) => t.name)).toEqual(['rollDice'])
        expect(Object.keys(await manager.getMCPMeta())).toEqual(['internal:dice'])
        expect(await manager.callTool('readFile', {})).toEqual([{ type: 'text', text: 'Tool readFile not found on any MCP' }])
        // mcpUrls 순서는 ['internal:fs', 'internal:dice', 'internal:risuai'] (mcp.ts:23-39). fs 는 만들지 않고 건너뛴다.
        // risuai 는 호출 전용이라 initialize 마다 다시 만든다(getTools, getMCPMeta, callTool 세 번). dice 는 한 번.
        expect(created).toEqual(['dice', 'risuai', 'risuai', 'risuai'])
        expect(EXCLUDED_INTERNAL_MCPS).toContain('internal:fs')
    })

    test('the factories made by createInternalClientFactories have no internal:fs', () => {
        const { deps } = setup()
        expect(Object.keys(deps.internalClients).sort()).toEqual(['internal:aiaccess', 'internal:dice', 'internal:googlesearch', 'internal:graphmem', 'internal:risuai'])
    })

    test('additional urls are added once and removed again on the next call without them', async () => {
        const dice = new FakeClient('internal:dice', 'rollDice')
        const { manager } = setup({ internalClients: { 'internal:dice': () => dice, 'internal:risuai': () => new FakeClient('internal:risuai', 'risuTool', 'R') } })
        expect((await manager.getMCPTools(['internal:dice', 'internal:dice'])).map((t) => t.mcpURL)).toEqual(['internal:dice'])
        expect(dice.destroyed).toBe(0)
        expect(await manager.getMCPTools()).toEqual([])
        expect(dice.destroyed).toBe(1)
    })

    test('an unknown internal url fails like the original (no client to handshake)', async () => {
        const { manager } = setup({ modules: ['internal:zzz'] })
        await expect(manager.getTools()).rejects.toThrow(TypeError)
    })
})

describe('call tool', () => {
    test('finds the module that owns the tool and passes the arguments', async () => {
        const a = new FakeClient('internal:a', 'toolA', 'A')
        const b = new FakeClient('internal:b', 'toolB', 'B')
        const { manager } = setup({ modules: ['internal:a', 'internal:b'], internalClients: { 'internal:a': () => a, 'internal:b': () => b, 'internal:risuai': () => new FakeClient('internal:risuai', 'risuTool', 'R') } })
        expect(await manager.callTool('toolB', { x: 1 })).toEqual([{ type: 'text', text: 'B:toolB:{"x":1}' }])
        expect(await manager.callMCPTool('toolA', {})).toEqual([{ type: 'text', text: 'A:toolA:{}' }])
    })

    test('unknown tool', async () => {
        const { manager } = setup({ modules: ['internal:dice'] })
        expect(await manager.callTool('nope', {})).toEqual([{ type: 'text', text: 'Tool nope not found on any MCP' }])
    })

    test('internal:risuai is call-only: not in the tool list but callable, even when no module lists it', async () => {
        const risu = new FakeClient('internal:risuai', 'getCharacters', 'R')
        const { manager } = setup({ modules: ['internal:dice'], internalClients: { 'internal:dice': () => new FakeClient('internal:dice', 'rollDice'), 'internal:risuai': () => risu } })
        expect((await manager.getTools()).map((t) => t.name)).toEqual(['rollDice'])
        expect(await manager.callTool('getCharacters', {})).toEqual([{ type: 'text', text: 'R:getCharacters:{}' }])
    })

    test('internal:risuai listed by a module is an ordinary module', async () => {
        const risu = new FakeClient('internal:risuai', 'getCharacters')
        const { manager } = setup({ modules: ['internal:risuai'], internalClients: { 'internal:risuai': () => risu } })
        expect((await manager.getTools()).map((t) => [t.name, t.mcpURL])).toEqual([['getCharacters', 'internal:risuai']])
    })

    test('internal:risuai is required by the type', () => {
        // @ts-expect-error internal:risuai 가 없으면 타입 오류다
        const bad: McpManagerDeps['internalClients'] = { 'internal:dice': () => new FakeClient('internal:dice', 'rollDice') }
        void bad
    })

    test('with no modules internal:risuai is still created and handshaken on every getTools, but not listed', async () => {
        // 원본은 callOnlyMCPs 로 옮긴 뒤 MCPs 에서 지우므로 다음 initialize 에서 다시 만든다(mcp.ts:41,52-56,227-231).
        let made = 0
        const { manager } = setup({
            modules: [],
            internalClients: { 'internal:risuai': () => { made += 1; return new FakeClient('internal:risuai', 'risuTool', 'R') } },
        })
        expect(await manager.getTools()).toEqual([])
        expect(made).toBe(1)
        expect(await manager.getTools()).toEqual([])
        expect(made).toBe(2)
        expect(await manager.callTool('risuTool', {})).toEqual([{ type: 'text', text: 'R:risuTool:{}' }])
    })
})

describe('plugin tools', () => {
    test('a registered plugin module is listed and callable', async () => {
        const pluginMcps = createPluginMcpRegistry()
        await pluginMcps.registerMCPModule(
            { identifier: 'plugin:p', name: 'P', version: '1', description: 'pd' },
            async () => [{ name: 'pt', description: 'd', inputSchema: {} }],
            async (n, a) => [{ type: 'text', text: `${n}:${JSON.stringify(a)}` }],
        )
        const { manager } = setup({ modules: ['plugin:p'], pluginMcps })
        expect((await manager.getTools()).map((t) => [t.name, t.mcpURL])).toEqual([['pt', 'plugin:p']])
        expect(await manager.callTool('pt', { k: 2 })).toEqual([{ type: 'text', text: 'pt:{"k":2}' }])
        expect((await manager.getMCPMeta())['plugin:p'].serverInfo).toEqual({ name: 'P', version: '1' })
    })

    test('a plugin module that is not registered is logged and skipped (it falls to the url check)', async () => {
        const { manager, log } = setup({ modules: ['plugin:missing'] })
        expect(await manager.getTools()).toEqual([])
        expect(log.errors.length).toBe(1)
        expect(log.errors[0][0]).toBe('MCP: Failed to initialize MCP at plugin:missing:')
        expect(String(log.errors[0][1])).toBe('Error: Invalid MCP URL')
    })
})

describe('stdio and url modules', () => {
    test('stdio with a command is not supported in the server version', async () => {
        const { manager } = setup({ modules: ['stdio:{"command":"x","args":["y"]}'] })
        await expect(manager.getTools()).rejects.toThrow('Failed to parse MCP JSON: Error: stdio MCPs are only supported in Local Version')
    })

    test('stdio json without url or command', async () => {
        const { manager } = setup({ modules: ['stdio:{}'] })
        await expect(manager.getTools()).rejects.toThrow('Failed to parse MCP JSON: Error: MCP JSON does not contain a valid URL')
    })

    test('stdio that is not json', async () => {
        const { manager } = setup({ modules: ['stdio:nope'] })
        await expect(manager.getTools()).rejects.toThrow(/^Failed to parse MCP JSON: SyntaxError/)
    })

    test('a non-http url is logged and skipped', async () => {
        const { manager, log } = setup({ modules: ['ftp://x'] })
        expect(await manager.getTools()).toEqual([])
        expect(String(log.errors[0][1])).toBe('Error: Invalid MCP URL')
    })

    test('stdio json with a url connects to that url but is keyed by the stdio string', async () => {
        const mcp = 'stdio:{"url":"https://example.test/mcp"}'
        const { http, calls } = makeHttp(({ json }) => {
            if (json.method === 'initialize') {
                return jsonResponse({ jsonrpc: '2.0', id: json.id, result: { protocolVersion: '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'Remote', version: '9' } } })
            }
            if (json.method === 'tools/list') {
                return jsonResponse({ jsonrpc: '2.0', id: json.id, result: { tools: [{ name: 'remoteTool', description: 'd', inputSchema: {} }] } })
            }
            return new Response(null, { status: 202 })
        })
        const { manager } = setup({ modules: [mcp], http })
        const tools = await manager.getTools()
        expect(tools.map((t) => [t.name, t.mcpURL])).toEqual([['remoteTool', mcp]])
        expect(calls[0].url).toBe('https://example.test/mcp')
    })

    test('a remote server that fails the handshake is logged and left out', async () => {
        const { http } = makeHttp(() => new Response('x', { status: 200, headers: { 'Content-Type': 'text/plain' } }))
        const { manager, log } = setup({ modules: ['https://example.test/mcp'], http })
        expect(await manager.getTools()).toEqual([])
        expect(log.errors[0][1]).toBe('MCP Handshake Failed')
    })
})

describe('import MCP module', () => {
    test('imports an internal module with its info lorebook entry', async () => {
        const { manager, userDialog, db } = setup({ inputAnswers: ['internal:dice'] })
        await manager.importMCPModule()
        expect(userDialog.inputs[0].msg).toBe('Please enter the URL of the MCP module to import:')
        const choices = userDialog.inputs[0].datalist!.map((c) => c[0])
        expect(choices).not.toContain('internal:fs')
        expect(choices).toContain('internal:dice')
        expect(choices.length).toBe(10)
        expect(db.modules.length).toBe(1)
        expect(db.modules[0]).toEqual({
            name: 'Dice',
            description: 'MCP from internal:dice',
            mcp: { url: 'internal:dice' },
            id: expect.any(String),
            lorebook: [{
                comment: 'MCP Info',
                content: "@@mcp\n\n<MCP Info>Name:Dice\nVersion:1.0.0\nInst:A tool to roll dice in various formats. like '2d6+3' or 'd20'.</MCP Info>",
                key: '',
                alwaysActive: true,
                secondkey: '',
                insertorder: 0,
                mode: 'normal',
                selective: false,
            }],
        })
        expect(userDialog.normals).toEqual(['MCP module imported successfully!\nName: Dice'])
    })

    test('rejects an address that is not allowed', async () => {
        const { manager, userDialog, db } = setup({ inputAnswers: ['ftp://x'] })
        await manager.importMCPModule()
        expect(userDialog.errors).toEqual(['Invalid URL'])
        expect(db.modules).toEqual([])
    })

    test('internal:fs cannot be imported', async () => {
        const { manager, userDialog, db } = setup({ inputAnswers: ['internal:fs'] })
        await manager.importMCPModule()
        expect(userDialog.errors).toEqual(['MCP module not found or invalid URL'])
        expect(db.modules).toEqual([])
    })

    test('an error while looking up the server is shown', async () => {
        const { manager, userDialog } = setup({ inputAnswers: ['internal:zzz'] })
        await manager.importMCPModule()
        expect(userDialog.errors.length).toBe(1)
        expect(userDialog.errors[0]).toBeInstanceOf(TypeError)
    })
})

describe('tool call records through the manager', () => {
    test('encode then decode', async () => {
        const { manager } = setup()
        const marker = await manager.encodeToolCall({ call: { id: '', name: 'n', arg: {} }, response: [{ type: 'text', text: 'r' }] })
        const id = marker.slice('<tool_call>'.length, marker.indexOf('\uF100'))
        expect((await manager.decodeToolCall(`${id}\uF100n`))?.response).toEqual([{ type: 'text', text: 'r' }])
        expect(text((await manager.decodeToolCall(`${id}\uF100n`))!.response)).toEqual(['r'])
    })
})
