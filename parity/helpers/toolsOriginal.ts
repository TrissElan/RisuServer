// AI 도구 교차 확인의 원본 쪽. 원본 mcp.ts(initializeMCPs, getMCPTools, getMCPMeta, callMCPTool, importMCPModule, encodeToolCall, decodeToolCall)를 그대로 실행한다.
// 안쪽의 내부 묶음(aiaccess, dice, googlesearch, graphmem, risuaccess)과 외부 MCP 연결(mcplib.ts)도 원본 그대로다.
// 가짜로 바꾸는 것은 바깥 세계뿐이다: 알림·입력창(ui.ts), 전역 fetch(llmProvidersNet.ts), 난수, AI 요청(requestChatData), 임베딩(HypaProcesser 의 두 메서드), 창 열기.
import { vi } from 'vitest'
import { alertHistory, answers, installAlertFake, queueAnswer } from './ui'
import { prepareOriginalDb } from './originalDb'
import { installNet } from './llmProvidersNet'
import { makeSequence } from './trigger'
import { parityIds } from './ids'
import { dbPick, nextToolsSerial, plain, resolveResponders } from './toolsScenario'
import type { StepResult, ToolsOutcome, ToolsScenario } from './toolsScenario'
import { toolsDb } from '../fixtures/tools'

const KEPT = ['ask', 'input', 'error', 'normal']

// 'input' 창이 받은 선택 목록. ui.ts 는 msg 만 기록하므로 따로 받는다(원본 alertInput: alert.ts:261-273).
let inputLists: any[] = []
let listenerInstalled = false
async function installInputListSpy(): Promise<void> {
  if (listenerInstalled) return
  listenerInstalled = true
  const { alertStore } = await import('src/ts/stores.svelte')
  alertStore.subscribe((v: any) => {
    if (v.type === 'input') {
      // AGENTS.md "제외하는 기능": 파일 도구 묶음(internal:fs)은 이 프로젝트의 선택 목록에 없다. 그 한 항목만 원본 목록에서 뺀다(mcp.ts:293).
      const datalist = Array.isArray(v.datalist) ? v.datalist.filter((d: any) => d[0] !== 'internal:fs') : v.datalist
      inputLists.push(plain({ msg: v.msg, datalist, defaultValue: v.defaultValue }))
    }
  })
}

async function clearConnections(): Promise<void> {
  const mcp: any = await import('src/ts/process/mcp/mcp')
  for (const reg of [mcp.MCPs, mcp.callOnlyMCPs]) {
    for (const key of Object.keys(reg)) delete reg[key]
  }
}

// 원본 getModules 의 캐시(modules.ts:402-421)를 비운다: 사례마다 다른 id 목록으로 한 번 불러 둔다.
async function flushModuleCache(serial: number): Promise<void> {
  await prepareOriginalDb({ enabledModules: [`__flush-${serial}`] })
  const modules: any = await import('src/ts/process/modules')
  modules.getModules()
}

export async function runOriginalTools(s: ToolsScenario): Promise<{ outcome: ToolsOutcome; startDb: any }> {
  await installAlertFake()
  await installInputListSpy()
  inputLists = []
  localStorage.clear()
  parityIds.reset()
  await clearConnections()
  await flushModuleCache(nextToolsSerial())

  await prepareOriginalDb({ ...toolsDb(), ...(s.db ?? {}) })
  const stores = await import('src/ts/stores.svelte')
  stores.selectedCharID.set(0)
  const dbm = await import('src/ts/storage/database.svelte')
  const startDb = plain(dbm.getDatabase({ snapshot: true }))

  const mcp: any = await import('src/ts/process/mcp/mcp')
  const llmCalls: any[] = []
  const embedCalls: any[] = []
  const opened: string[] = []
  const spies: { mockRestore(): void }[] = []
  const seq = makeSequence(s.random)
  spies.push(vi.spyOn(Math, 'random').mockImplementation(seq))
  spies.push(vi.spyOn(console, 'log').mockImplementation(() => {}))
  spies.push(vi.spyOn(console, 'error').mockImplementation(() => {}))
  spies.push(vi.spyOn(console, 'warn').mockImplementation(() => {}))
  spies.push(vi.spyOn(window, 'open').mockImplementation(((u: any) => { opened.push(String(u)); return null }) as any))

  const reqMod: any = await import('src/ts/process/request/request')
  let llmN = 0
  spies.push(vi.spyOn(reqMod, 'requestChatData').mockImplementation((async (arg: any, model: string) => {
    llmCalls.push(plain({ formated: arg.formated, bias: arg.bias, model, keys: Object.keys(arg).sort() }))
    if (!s.llm) throw new Error('AI 요청 가짜가 준비되지 않았다')
    return s.llm({ formated: arg.formated, bias: arg.bias, model }, llmN++)
  }) as any))

  const hypa: any = await import('src/ts/process/memory/hypamemory')
  if (!s.realEmbedder) {
    spies.push(vi.spyOn(hypa.HypaProcesser.prototype, 'embedDocuments').mockImplementation((async (texts: string[]) => {
      embedCalls.push(['embedDocuments', plain(texts)])
      return []
    }) as any))
    spies.push(vi.spyOn(hypa.HypaProcesser.prototype, 'similaritySearch').mockImplementation((async (query: string) => {
      embedCalls.push(['similaritySearch', query])
      return s.similar ? s.similar(query) : []
    }) as any))
  }

  const pluginMod: any = await import('src/ts/process/mcp/pluginmcp')
  pluginMod.registeredCustomPluginMCPs.clear()
  for (const p of s.plugins ?? []) {
    await pluginMod.registerMCPModule(
      { identifier: p.identifier, name: p.name, version: p.version, description: p.description },
      async () => structuredClone(p.tools),
      async (toolName: string, content: any) => [{ type: 'text', text: p.reply + ':' + toolName + ':' + JSON.stringify(content) }],
    )
  }
  const net = installNet(resolveResponders(s.responders), undefined, 'original')
  answers.length = 0
  for (const a of s.answers ?? []) queueAnswer(a)
  const mark = alertHistory.length

  const results: StepResult[] = []
  try {
    for (const step of s.steps) {
      try {
        let ok: any
        if (step.kind === 'list') ok = await mcp.getMCPTools(step.extra)
        else if (step.kind === 'meta') ok = await mcp.getMCPMeta(step.extra)
        else if (step.kind === 'call') ok = await mcp.callMCPTool(step.name, structuredClone(step.args))
        else if (step.kind === 'import') ok = await mcp.importMCPModule()
        else if (step.kind === 'encode') ok = await mcp.encodeToolCall(structuredClone(step.call))
        else if (step.kind === 'decode') ok = await mcp.decodeToolCall(step.text)
        else { await clearConnections(); ok = null }
        results.push({ ok: plain(ok) ?? null })
      } catch (e: any) {
        results.push({ thrown: `${e?.name}: ${e?.message ?? e}` })
      }
    }
  } finally {
    net.restore()
    for (const sp of spies.reverse()) sp.mockRestore()
  }

  const outcome: ToolsOutcome = {
    results,
    alerts: alertHistory.slice(mark).filter((a) => KEPT.includes(a.type)).map((a) => (a.answer === undefined ? { type: a.type, msg: a.msg } : { type: a.type, msg: a.msg, answer: a.answer })),
    inputLists: [...inputLists],
    requests: net.requests,
    llmCalls,
    embedCalls,
    opened,
    db: dbPick(dbm.getDatabase({ snapshot: true })),
    leftoverAnswers: answers.length,
  }
  pluginMod.registeredCustomPluginMCPs.clear()
  await clearConnections()
  return { outcome, startDb }
}
