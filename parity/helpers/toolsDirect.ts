// mcp.ts 를 거치지 않고 내부 묶음 클래스를 직접 불러 알 수 없는 도구 이름과 기반 클래스의 동작을 비교한다.
// 원본 mcp.ts 는 목록에 있는 이름만 부르므로, 이 분기는 클래스를 직접 불러야 닿는다.
import { DiceClient as ProjectDice } from '../../src/engine/tools/internal/dice'
import { AIAccessClient as ProjectAi } from '../../src/engine/tools/internal/aiAccess'
import { GoogleSearchClient as ProjectGoogle } from '../../src/engine/tools/internal/googleSearch'
import { GraphMemClient as ProjectGraph } from '../../src/engine/tools/internal/graphMem'
import { MCPClientLike as ProjectBase } from '../../src/engine/tools/mcp/clientLike'
import { plain } from './toolsScenario'

async function probe(client: any): Promise<any> {
  const out: any = { url: client.url, serverInfo: plain(client.serverInfo) }
  for (const name of ['bogus', '']) {
    try {
      out[`call:${name}`] = plain(await client.callTool(name, {}))
    } catch (e: any) {
      out[`call:${name}`] = { thrown: `${e?.name}: ${e?.message}` }
    }
  }
  try {
    out.list = plain(await client.getToolList()).map((t: any) => t.name)
  } catch (e: any) {
    out.list = { thrown: `${e?.name}: ${e?.message}` }
  }
  client.destroy()
  return out
}

export async function runDirectClients(): Promise<{ original: Record<string, any>; project: Record<string, any> }> {
  const ai: any = await import('src/ts/process/mcp/aiaccess')
  const dice: any = await import('src/ts/process/mcp/dice')
  const google: any = await import('src/ts/process/mcp/googlesearchclient')
  const graph: any = await import('src/ts/process/mcp/graphmem')
  const base: any = await import('src/ts/process/mcp/internalmcp')
  const original = {
    aiaccess: await probe(new ai.AIAccessClient()),
    dice: await probe(new dice.DiceClient()),
    googlesearch: await probe(new google.GoogleSearchClient()),
    graphmem: await probe(new graph.GraphMemClient()),
    base: await probe(new base.MCPClientLike('internal:base')),
  }
  const deps: any = {
    aiAccess: { requestChatData: async () => ({ type: 'success', result: '' }) },
    dice: { random: { random: () => 0 } },
    google: { http: {}, userDialog: {}, store: {} },
    graph: { chatVars: { getChatVar: () => 'null', setChatVar: () => true }, createEmbedder: () => ({ embedDocuments: async () => {}, similaritySearch: async () => [] }) },
  }
  const project = {
    aiaccess: await probe(new ProjectAi(deps.aiAccess)),
    dice: await probe(new ProjectDice(deps.dice)),
    googlesearch: await probe(new ProjectGoogle(deps.google)),
    graphmem: await probe(new ProjectGraph(deps.graph)),
    base: await probe(new ProjectBase('internal:base')),
  }
  return { original, project }
}

// 플러그인 등록부: 원본 registerMCPModule, unregisterMCPModule(pluginmcp.ts:36-58)과 이 프로젝트의 createPluginMcpRegistry 를 같은 순서로 불러 비교한다.
export async function runPluginRegistry(): Promise<{ original: any; project: any }> {
  const { createPluginMcpRegistry } = await import('../../src/engine/tools/mcp/pluginTools')
  const orig: any = await import('src/ts/process/mcp/pluginmcp')
  orig.registeredCustomPluginMCPs.clear()
  const registry = createPluginMcpRegistry()
  const getTools = async () => [{ name: 't', description: 'd', inputSchema: {} }]
  const callTool = async (n: string, a: any) => [{ type: 'text' as const, text: n + JSON.stringify(a) }]
  const meta = { name: 'N', version: '2.0.0', description: 'D' }

  const drive = async (reg: (id: any, g: any, c: any) => Promise<void>, unreg: (id: string) => Promise<void>, get: (id: string) => any) => {
    const out: any = {}
    try { await reg({ identifier: 'bad', ...meta }, getTools, callTool); out.bad = 'ok' } catch (e: any) { out.bad = `${e?.name}: ${e?.message}` }
    out.badRegistered = !!get('bad')
    await reg({ identifier: 'plugin:a', ...meta }, getTools, callTool)
    const c = get('plugin:a')
    out.serverInfo = plain(c.serverInfo)
    out.url = c.url
    out.tools = plain(await c.getToolList())
    out.call = plain(await c.callTool('t', { x: 1 }))
    out.handshake = plain(await c.checkHandshake())
    await unreg('plugin:a')
    out.afterUnregister = !!get('plugin:a')
    await unreg('plugin:none')
    return out
  }
  const original = await drive((a, g, c) => orig.registerMCPModule(a, g, c), (id) => orig.unregisterMCPModule(id), (id) => orig.registeredCustomPluginMCPs.get(id))
  const project = await drive((a, g, c) => registry.registerMCPModule(a, g, c), (id) => registry.unregisterMCPModule(id), (id) => registry.get(id))
  return { original, project }
}
