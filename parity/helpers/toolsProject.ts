// AI 도구 교차 확인의 이 프로젝트 쪽. 원본 실행 직전 DB 의 복사본으로 src/engine/tools 의 createMcpManager 를 만들어 같은 단계를 실행한다.
// 진짜 Node HttpClient 를 쓰고, 가짜로 바꾸는 것은 바깥 세계뿐이다: 알림·입력창, 전역 fetch(llmProvidersNet.ts), 난수, AI 요청, 임베딩, 주소 열기, 저장소.
import { createNodeHttpClient } from '../../src/adapters/http/nodeHttpClient'
import { getChatVar, setChatVar } from '../../src/engine/cbs/chatVar'
import { collectModuleMcps } from '../../src/domain/moduleCollect'
import { createModuleSelector } from '../../src/domain/moduleSelection'
import { HypaProcesser } from '../../src/engine/memory/embedding'
import { createInternalClientFactories } from '../../src/engine/tools/internal/factories'
import { createMcpManager } from '../../src/engine/tools/mcp/manager'
import { createPluginMcpRegistry } from '../../src/engine/tools/mcp/pluginTools'
import { RisuAccessClient } from '../../src/engine/tools/risuaccess'
import type { UserDialog } from '../../src/ports/userDialog'
import { installNet } from './llmProvidersNet'
import { makeSequence } from './trigger'
import { parityIds } from './ids'
import { dbPick, plain, resolveResponders } from './toolsScenario'
import type { StepResult, ToolsOutcome, ToolsScenario } from './toolsScenario'

// 원본 modules.ts:403-433 (getModules)이 읽는 것을 db 에서 만든다. 이 프로젝트의 app 계층이 할 일이라 여기서 같은 규칙으로 만든다.
// 원본 util.ts:110-124 (checkPersonaBinded): 채팅에 묶인 페르소나. 없거나 예외면 null.
function personaOf(db: any, chat: any): any {
  try {
    if (!chat.bindedPersona) return null
    return db.personas.find((v: any) => v.id === chat.bindedPersona)
  } catch {
    return null
  }
}

// 사용자에게 묻는 창의 가짜. 쓰는 네 메서드만 있고, 다른 것을 부르면 던진다.
// alertError 의 글 다듬기는 원본 alert.ts:31-74 와 같게 한다(UserDialog 를 구현하는 쪽의 일이다).
function makeDialog(queue: string[], alerts: ToolsOutcome['alerts'], inputLists: any[]): UserDialog {
  const dialog: any = {
    async alertConfirm(msg: string) {
      const a = queue.shift()
      alerts.push(a === undefined ? { type: 'ask', msg } : { type: 'ask', msg, answer: a })
      return a === 'yes'
    },
    async alertInput(msg: string, datalist?: [string, string][], defaultValue?: string) {
      inputLists.push(plain({ msg, datalist: datalist ?? [], defaultValue: defaultValue ?? '' }))
      const a = queue.shift()
      alerts.push(a === undefined ? { type: 'input', msg } : { type: 'input', msg, answer: a })
      return a ?? ''
    },
    alertError(msg: any) {
      if (typeof msg !== 'string') {
        try {
          msg = msg instanceof Error ? msg.message : JSON.stringify(msg)
        } catch {
          msg = `${msg}`
        }
      }
      msg = msg.trim()
      if (msg === '{}') return
      alerts.push({ type: 'error', msg })
    },
    alertNormal(msg: string) {
      alerts.push({ type: 'normal', msg })
    },
  }
  return new Proxy(dialog, {
    get(target, prop) {
      if (prop in target) return target[prop]
      if (prop === 'then') return undefined
      throw new Error(`UserDialog.${String(prop)} 는 이 도구가 부르지 않아야 한다`)
    },
  }) as UserDialog
}

export async function runProjectTools(s: ToolsScenario, startDb: any): Promise<ToolsOutcome> {
  const db: any = JSON.parse(JSON.stringify(startDb))
  parityIds.reset()
  const alerts: ToolsOutcome['alerts'] = []
  const inputLists: any[] = []
  const queue = [...(s.answers ?? [])]
  const userDialog = makeDialog(queue, alerts, inputLists)
  const llmCalls: any[] = []
  const embedCalls: any[] = []
  const opened: string[] = []
  const seq = makeSequence(s.random)
  const net = installNet(resolveResponders(s.responders), undefined, 'project')
  const store = new Map<string, Uint8Array>()
  const blobStore = {
    async get(key: string) { return store.get(key) ?? null },
    async set(key: string, data: Uint8Array) { store.set(key, data) },
    async remove(key: string) { store.delete(key) },
    async keys(prefix?: string) { return [...store.keys()].filter((k) => !prefix || k.startsWith(prefix)) },
  }
  const newMemoryBlobStore = () => {
    const m = new Map<string, Uint8Array>()
    return {
      async get(key: string) { return m.get(key) ?? null },
      async set(key: string, data: Uint8Array) { m.set(key, data) },
      async remove(key: string) { m.delete(key) },
      async keys(prefix?: string) { return [...m.keys()].filter((k) => !prefix || k.startsWith(prefix)) },
    }
  }
  const ids = { uuid: () => parityIds.next() }
  const http = createNodeHttpClient({
    getSettings: () => ({ usePlainFetch: db.usePlainFetch }),
    logger: { debug() {}, info() {}, warn() {}, error() {} } as any,
  })
  let llmN = 0
  const chatCtx = { db, selectedCharID: 0 }
  // 원본 getModules 캐시(modules.ts:401-421)는 모듈 전역이라 clearConnections 가 비우지 않는다. 그래서 한 번만 만들고 reconnect 에서 다시 만들지 않는다.
  const selector = createModuleSelector()
  const moduleSource = () => {
    const char = db.characters[0]
    const chat = char?.chats?.[char.chatPage]
    return { db, currentChat: chat ?? null, character: char ?? null, persona: personaOf(db, chat) }
  }
  const pluginMcps = createPluginMcpRegistry()
  for (const p of s.plugins ?? []) {
    await pluginMcps.registerMCPModule(
      { identifier: p.identifier, name: p.name, version: p.version, description: p.description },
      async () => structuredClone(p.tools),
      async (toolName: string, content: any) => [{ type: 'text', text: p.reply + ':' + toolName + ':' + JSON.stringify(content) }],
    )
  }
  const promptTemplate = (await import('src/lang')).language.mcpAccessPrompt

  const makeManager = () => createMcpManager({
    http,
    ids,
    userDialog,
    urlOpener: { openURL: (u: string) => { opened.push(u) } },
    store: blobStore,
    logger: { debug() {}, info() {}, warn() {}, error() {} } as any,
    getDatabase: () => db,
    getModuleMcps: () => collectModuleMcps(selector.getModules(moduleSource())),
    pluginMcps,
    internalClients: {
      ...createInternalClientFactories({
        aiAccess: {
          requestChatData: async (arg: any, model: string) => {
            llmCalls.push(plain({ formated: arg.formated, bias: arg.bias, model, keys: Object.keys(arg).sort() }))
            if (!s.llm) throw new Error('AI 요청 가짜가 준비되지 않았다')
            return s.llm({ formated: arg.formated, bias: arg.bias, model }, llmN++) as any
          },
        },
        dice: { random: { random: seq } },
        googleSearch: { http, userDialog, store: blobStore },
        graphMem: {
          chatVars: {
            getChatVar: (key: string) => getChatVar(chatCtx as any, key),
            setChatVar: (key: string, value: string) => setChatVar(chatCtx as any, key, value),
          },
          createEmbedder: () => s.realEmbedder
            ? new HypaProcesser({ http, blobStore: newMemoryBlobStore(), clock: { now: () => 0 }, getSettings: () => db, logger: { debug() {}, info() {}, warn() {}, error() {} } as any })
            : {
                async embedDocuments(texts: string[]) {
                  embedCalls.push(['embedDocuments', plain(texts)])
                  return []
                },
                async similaritySearch(query: string) {
                  embedCalls.push(['similaritySearch', query])
                  return s.similar ? s.similar(query) : []
                },
              },
        },
      }),
      'internal:risuai': () => new RisuAccessClient({
        getDatabase: () => db,
        getSelectedCharacter: () => db.characters[0],
        userDialog,
        getAccessPromptTemplate: () => promptTemplate,
      }),
    },
  })

  let manager = makeManager()
  const results: StepResult[] = []
  try {
    for (const step of s.steps) {
      try {
        let ok: any
        if (step.kind === 'list') ok = await manager.getMCPTools(step.extra)
        else if (step.kind === 'meta') ok = await manager.getMCPMeta(step.extra)
        else if (step.kind === 'call') ok = await manager.callMCPTool(step.name, structuredClone(step.args))
        else if (step.kind === 'import') ok = await manager.importMCPModule()
        else if (step.kind === 'encode') ok = await manager.encodeToolCall(structuredClone(step.call))
        else if (step.kind === 'decode') ok = await manager.decodeToolCall(step.text)
        else { manager = makeManager(); ok = null }
        results.push({ ok: plain(ok) ?? null })
      } catch (e: any) {
        results.push({ thrown: `${e?.name}: ${e?.message ?? e}` })
      }
    }
  } finally {
    net.restore()
  }

  return {
    results,
    alerts,
    inputLists,
    requests: net.requests,
    llmCalls,
    embedCalls,
    opened,
    db: dbPick(db),
    leftoverAnswers: queue.length,
  }
}
