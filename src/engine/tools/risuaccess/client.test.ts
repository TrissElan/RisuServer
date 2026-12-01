import { describe, expect, test } from 'vitest'
import { createMcpManager } from '../mcp/manager'
import { createPluginMcpRegistry } from '../mcp/pluginTools'
import { jsonResponse, makeDb, makeHttp, makeIds, makeStore, makeUserDialog } from '../tools.testkit'
import { RisuAccessClient } from './client'
import { makeChar, makeHarness, makeModule, reply } from './risuaccess.testkit'

// 도구 이름 27개: reference/src/ts/process/mcp/risuaccess/{characters,modules,chats}.ts 의 `name: 'risu-...'` 를 grep 으로 뽑은 것.
// 클라이언트는 characters, chats, modules 순서로 모은다(원본 client.ts:73).
const CHARACTER_TOOLS = [
  'risu-get-character-info', 'risu-list-character-lorebooks', 'risu-get-character-lorebook', 'risu-set-character-info',
  'risu-set-character-lorebook', 'risu-delete-character-lorebook', 'risu-get-character-regex-scripts',
  'risu-set-character-regex-scripts', 'risu-delete-character-regex-scripts', 'risu-get-character-additional-assets',
  'risu-get-character-lua-script', 'risu-set-character-lua-script', 'risu-delete-character-additional-assets', 'risu-list-characters',
]
const MODULE_TOOLS = [
  'risu-list-modules', 'risu-get-module-info', 'risu-set-module-info', 'risu-list-module-lorebooks', 'risu-get-module-lorebook',
  'risu-set-module-lorebook', 'risu-delete-module-lorebook', 'risu-get-module-regex-scripts', 'risu-set-module-regex-script',
  'risu-delete-module-regex-script', 'risu-get-module-lua-script', 'risu-set-module-lua-script',
]
const CHAT_TOOLS = ['risu-get-chat-history']

function setup(answers?: boolean[]) {
  const h = makeHarness({ characters: [makeChar('c1', 'Alice')], modules: [makeModule('M')] }, answers)
  return { ...h, client: new RisuAccessClient(h.deps) }
}

describe('RisuAccessClient', () => {
  test('server info', () => {
    const { client } = setup()
    expect(client.url).toBe('internal:risuai')
    expect(client.serverInfo.serverInfo).toEqual({ name: 'Risuai Access MCP', version: '1.0.0' })
    const text = client.serverInfo.instructions!
    expect(text.startsWith("Risuai Access MCP provides access to Risuai's features and tools, which is the software currently running on. Use the available tools to interact with Risuai's functionalities.\n<About Risuai Features>\nCharacters are the AI personas")).toBe(true)
    expect(text.endsWith("No html, body, :root access.\n")).toBe(true)
    expect(text).toContain("- 'out': The replacement text for the matches. It can use $1, $2, or $<name> (for named capture groups)")
  })

  test('has all 27 tools, in character, chat, module order', async () => {
    const { client } = setup()
    const names = (await client.getToolList()).map((t) => t.name)
    expect(names).toEqual([...CHARACTER_TOOLS, ...CHAT_TOOLS, ...MODULE_TOOLS])
    expect(names.length).toBe(27)
    expect(new Set(names).size).toBe(27)
  })

  test('every tool has a description and an object schema whose required fields exist in properties', async () => {
    const { client } = setup()
    for (const t of await client.getToolList()) {
      expect(t.description.length).toBeGreaterThan(0)
      expect(t.inputSchema.type).toBe('object')
      for (const r of t.inputSchema.required ?? []) expect(Object.keys(t.inputSchema.properties)).toContain(r)
    }
  })

  test('schema spot checks copied from the original', async () => {
    const { client } = setup()
    const tools = Object.fromEntries((await client.getToolList()).map((t) => [t.name, t]))
    expect(tools['risu-get-character-info'].description).toBe('Get basic information about a Risuai character.')
    expect(tools['risu-get-character-info'].inputSchema.properties.fields.items.enum).toEqual(['alternateGreetings', 'backgroundEmbedding', 'description', 'greeting', 'id', 'name', 'replaceGlobalNote'])
    expect(tools['risu-get-character-info'].inputSchema.required).toEqual(['id'])
    expect(tools['risu-list-modules'].inputSchema.properties.count).toEqual({ default: 100, description: 'The maximum number of modules to return.', maximum: 100, type: 'integer' })
    expect(tools['risu-get-chat-history'].inputSchema.properties.count.default).toBe(20)
    expect(tools['risu-set-module-regex-script'].inputSchema.properties.type.enum).toEqual(['editdisplay', 'editinput', 'editoutput', 'editprocess'])
  })

  test('routes calls to the right handler', async () => {
    const { client } = setup()
    expect(await client.callTool('risu-list-characters', {})).toEqual(reply([{ id: 'c1', name: 'Alice', type: 'character' }]))
    expect(await client.callTool('risu-list-modules', {})).toEqual(reply([{ id: 'M', name: 'M', description: 'MDescription', enabled: false }]))
    expect(await client.callTool('risu-get-chat-history', { id: 'c1' })).toEqual(reply([]))
  })

  test('unknown tool', async () => {
    const { client } = setup()
    expect(await client.callTool('risu-nope', {})).toEqual(reply('Tool risu-nope not found.'))
  })

  test('an exception inside a handler comes back as an "Error: ..." text', async () => {
    const { client } = setup()
    // fields 가 빠지면 원본도 `for (const field of fields)` 에서 TypeError 가 난다
    const r = await client.callTool('risu-get-character-info', { id: 'c1' })
    expect(r).toHaveLength(1)
    expect((r[0] as any).text).toMatch(/^Error: .*iterable/)
  })

  test('write tools go through the confirm dialog; denial is reported to the caller', async () => {
    const { client, prompts, db } = setup([false, true])
    expect(await client.callTool('risu-set-character-info', { id: 'c1', data: { name: 'B' } })).toEqual(reply('Access denied by user.'))
    expect(await client.callTool('risu-set-character-info', { id: 'c1', data: { name: 'B' } })).toEqual(reply('Successfully updated character B'))
    expect(prompts.length).toBe(2)
    expect((db.characters[0] as any).name).toBe('B')
  })

  test('reads never ask', async () => {
    const { client, prompts } = setup()
    await client.callTool('risu-list-characters', {})
    await client.callTool('risu-get-character-info', { id: 'c1', fields: ['name'] })
    await client.callTool('risu-get-module-info', { id: 'M' })
    expect(prompts).toEqual([])
  })

  test('the MCP manager can call it as internal:risuai (call-only, not in the listed tools)', async () => {
    const { deps, db } = setup()
    const { http } = makeHttp(() => jsonResponse({}))
    const manager = createMcpManager({
      http,
      ids: makeIds(),
      userDialog: makeUserDialog(),
      urlOpener: { openURL: () => {} },
      store: makeStore(),
      getDatabase: () => makeDb(),
      getModuleMcps: () => [],
      internalClients: { 'internal:risuai': () => new RisuAccessClient(deps) },
      pluginMcps: createPluginMcpRegistry(),
    })
    // 원본: mcp.ts:19-21 callOnlyMCPUrls. 목록에는 안 나오고 부를 수는 있다.
    expect(await manager.getTools()).toEqual([])
    expect(await manager.callTool('risu-list-characters', {})).toEqual(reply([{ id: 'c1', name: 'Alice', type: 'character' }]))
    expect(db.characters.length).toBe(1)
  })
})
