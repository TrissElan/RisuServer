// AI 요청 핵심·OpenAI 계열 교차 확인의 실행기. 같은 사례(DB, 요청 인자, 바깥 서버 응답)를 원본과 이 프로젝트에 각각 실행하고 결과를 모은다.
// 원본 쪽: reference/src/ts/process/request/request.ts 의 requestChatData 를 그대로 실행한다(재시도, 대체 모델, 플러그인 치환기, 요청 트리거, requestChatDataMain 의 공급자 갈래, OpenAI 계열 요청까지 전부 원본 코드).
// 이 프로젝트 쪽: src/engine/llm/request/createRequestChatData.ts 의 조립 함수에 진짜 OpenAI·Anthropic·Google 요청과 진짜 Node HttpClient 를 꽂아 실행한다. 공급자 갈래(core/*)도 진짜다.
// 가짜로 바꾸는 것은 바깥 세계뿐이다: 전역 fetch(llmCoreNet.ts), 전역 WebSocket, 시각, 식별자, 알림, 도구 호출·저장, 현재 선택된 캐릭터 밖의 트리거 실행(trigger 를 준 사례만), 기다리는 시간, 요청이 가는 플러그인 함수.
import { vi } from 'vitest'
import { Ollama } from 'ollama/dist/browser.mjs'
import { createNodeHttpClient } from '../../src/adapters/http/nodeHttpClient'
import { createBlankChar } from '../../src/domain/characterLookup'
import { createCbsParser } from '../../src/engine/cbs/parser'
import { risuEscape, risuUnescape } from '../../src/engine/cbs/escape'
import { createModelCatalog } from '../../src/engine/llm/catalog/modelCatalog'
import { createAnthropicRequests } from '../../src/engine/llm/request/anthropic'
import { createRequestChatData } from '../../src/engine/llm/request/createRequestChatData'
import { createGoogleRequests } from '../../src/engine/llm/request/google'
import { createOpenAIRequests } from '../../src/engine/llm/request/openai'
import { applyChatTemplate } from '../../src/engine/prompt/chatTemplate'
import { extractJSON, getGeneralJSONSchema, getOpenAIJSONSchema } from '../../src/engine/prompt/jsonSchema'
import { NovelAIBadWordIds, stringlizeNAIChat } from '../../src/engine/prompt/nai'
import { getStopStrings, stringlizeAINChat, unstringlizeAIN, unstringlizeChat } from '../../src/engine/prompt/stringlize'
import { supportsInlayImage } from '../../src/engine/inlay/supportsInlayImage'
import { parityIds } from './ids'
import { installNet, PARITY_CLIENT_IP } from './llmCoreNet'
import type { OuterRequest, Responder } from './llmCoreNet'
import { prepareOriginalDb } from './originalDb'
import { tokenizerFetch } from './tokenizerLibs'
import { createProjectTokenizer } from './tokenizerProject'

// ---- 시나리오 ----
// 플러그인 사례: 호출할 때마다 새 함수를 만들어 양쪽에 넘긴다(기록은 log 에 쌓인다).
export interface PluginSetup {
  before?: ((formated: any[], type: string) => any[] | Promise<any[]>)[]
  after?: ((content: string, type: string) => string | Promise<string>)[]
  providers?: Record<string, (arg: any, abortSignal?: AbortSignal) => Promise<any>>
  // 플러그인이 등록한 모델 정보(원본의 customV3ProviderMetaStore)
  models?: any[]
}

// 웹소켓(Ooba 옛 방식 스트리밍) 사례: 연결 방식과, send 를 받은 뒤 돌려줄 메시지
export interface SocketScript {
  // 'open' 이면 연결 성공, 'error' 면 onerror, 숫자면 그 코드로 onclose
  connect: 'open' | 'error' | number
  // 보내기를 받은 뒤 차례로 돌려줄 메시지(JSON 글)
  messages?: string[]
}

export interface CoreScenario {
  name: string
  // db.aiModel 로 들어가는 모델 id
  model: string
  // 원본 DB 에 덮어쓸 값
  db?: Record<string, any>
  // requestChatData 에 넘길 모델 종류(기본 'model')
  mode?: string
  // requestChatData 에 넘길 인자(requestDataArgument). 복제 가능한 값만 둔다.
  arg: Record<string, any>
  // 바깥 서버가 차례로 돌려줄 응답. 요청이 이보다 많으면 두 쪽 모두 같은 오류로 끝난다.
  responses?: Responder[]
  // 도구 호출 결과(도구 이름 → 결과 목록). 없으면 [{type:'text', text:'RESULT'}]
  toolResults?: Record<string, any[]>
  // 도구 호출 기록 저장소에 미리 들어 있는 것(id → toolCallData)
  toolStore?: Record<string, any>
  // getTools() 가 돌려주는 도구 목록
  tools?: any[]
  // 플러그인(치환기, 공급자, 모델 정보)
  plugins?: (log: any[]) => PluginSetup
  // 요청 트리거 사례: 호출 순서대로 돌려줄 값. 'throw' 면 예외, null 이면 트리거 없음, 객체면 그 값. 주지 않으면 트리거가 없는 캐릭터(원본의 진짜 runTrigger 가 null 을 돌려준다)
  trigger?: (('throw' | null | { displayData?: string }) | ((call: any) => any))[]
  // 현재 캐릭터를 그룹으로
  groupChat?: boolean
  // Ooba 옛 방식 스트리밍용 웹소켓
  socket?: SocketScript
  // 고정 시각(밀리초)
  nowMs?: number
  // 기다리는 시간(setTimeout)을 건너뛴다
  skipWaits?: boolean
  // 끝난 뒤 비교할 DB 필드
  watchDb?: string[]
  // false 면 스트림을 읽지 않는다
  drain?: boolean
  // 'before': 요청 전에 이미 끊긴 신호를 준다. {afterRequest:n}: n 번째 바깥 요청에 응답을 돌려준 직후 끊는다. 'afterReturn': 돌려받은 뒤 스트림을 읽기 전에 끊는다.
  abort?: 'before' | 'afterReturn' | { afterRequest: number }
  // 진짜 토크나이저 대신 쓰는 값 없음: 항상 진짜를 쓴다(원본 tokenizeNum, 이 프로젝트 createTokenizerEngine)
  // 'xcustom:::' 모델 같은 사례에서 원본 DB 의 customModels 는 db 로 준다.
}

export interface Outcome {
  requests: OuterRequest[]
  // 던져졌으면 오류 문구. 아니면 undefined
  thrown?: string
  // requestChatData 의 반환. 스트림은 { chunks, error } 로 풀어 둔다.
  response?: any
  alerts: string[]
  toolCalls: { name: string, args: any }[]
  encoded: any[]
  triggerCalls: any[]
  pluginLog: any[]
  sockets: any[]
  db: Record<string, any>
  // 호출 뒤 인자의 모습(호출한 쪽이 보는 것)
  argAfter?: any
  additionalOutput?: string
}

// 원본: reference/src/ts/process/mcp/mcp.ts:364 (도구 호출 기록의 id 와 이름을 가르는 글자 U+F100)
const TOOL_CALL_SEPARATOR = String.fromCharCode(0xf100)

export const FIXED_NOW = Date.UTC(2025, 5, 15, 10, 20, 30)
const realSetTimeout = globalThis.setTimeout.bind(globalThis)

// ---- 웹소켓 가짜: 원본(전역 WebSocket)과 이 프로젝트(openWebSocket)가 같은 클래스를 쓴다 ----
function makeSocketClass(script: SocketScript | undefined, record: any[]) {
  return class FakeSocket {
    onopen: any = null
    onerror: any = null
    onclose: any = null
    onmessage: any = null
    log: any
    constructor(public url: string) {
      this.log = { url, sent: [] as string[], closed: 0 }
      record.push(this.log)
      const mode = script?.connect ?? 'error'
      Promise.resolve().then(() => {
        if (mode === 'open') this.onopen?.()
        else if (mode === 'error') this.onerror?.()
        else this.onclose?.({ code: mode })
      })
    }
    send(data: string) {
      this.log.sent.push(data)
      const messages = script?.messages ?? []
      Promise.resolve().then(async () => {
        for (const m of messages) {
          await Promise.resolve()
          if (this.log.closed > 0) return
          this.onmessage?.({ data: m })
        }
      })
    }
    close() {
      this.log.closed += 1
    }
  }
}

// ---- 두 쪽이 함께 쓰는 가짜 바깥 것 ----
function makeShared(sc: CoreScenario) {
  const rec = {
    alerts: [] as string[],
    toolCalls: [] as { name: string, args: any }[],
    encoded: [] as any[],
    triggerCalls: [] as any[],
    pluginLog: [] as any[],
    sockets: [] as any[],
  }
  const store = new Map<string, any>(Object.entries(structuredClone(sc.toolStore ?? {})))
  const triggerQueue = sc.trigger ? [...sc.trigger] : undefined
  const fakes = {
    // 원본: reference/src/ts/process/mcp/mcp.ts callTool (도구 서버에 닿는 일이라 가짜)
    callTool: async (name: string, args: any) => {
      rec.toolCalls.push({ name, args })
      return sc.toolResults?.[name] ?? [{ type: 'text', text: 'RESULT' }]
    },
    // 원본: reference/src/ts/process/mcp/mcp.ts:360-364 encodeToolCall (localforage 저장소에 닿는 일이라 가짜. id 를 채우는 방식과 반환 글 모양은 원본과 같다)
    encodeToolCall: async (call: any) => {
      call.call.id = call.call.id || parityIds.next()
      store.set(call.call.id, structuredClone(call))
      rec.encoded.push(structuredClone(call))
      return '<tool_call>' + call.call.id + TOOL_CALL_SEPARATOR + call.call.name + '</tool_call>' + String.fromCharCode(10, 10)
    },
    // 원본: reference/src/ts/process/mcp/mcp.ts:366-381 decodeToolCall (저장소 읽기만 가짜)
    decodeToolCall: async (text: string) => {
      text = text.trim()
      if (text.startsWith('<tool_call>')) {
        text = text.slice('<tool_call>'.length, 0).trim()
      }
      if (text.endsWith('</tool_call>')) {
        text = text.slice(0, -'</tool_call>'.length).trim()
      }
      const [callId] = text.split(TOOL_CALL_SEPARATOR)
      if (!callId) return undefined
      const call = store.get(callId)
      if (!call) return undefined
      // 원본 localforage 의 getItem 은 저장된 값의 복사본을 돌려준다.
      return structuredClone(call)
    },
    getTools: async () => structuredClone(sc.tools ?? []),
    // 요청 트리거(원본: reference/src/ts/process/triggers.ts runTrigger). trigger 를 준 사례만 쓴다.
    runTrigger: async (char: any, mode: string, arg: any) => {
      rec.triggerCalls.push({ charType: char?.type, charName: char?.name, mode, displayMode: arg?.displayMode, displayData: arg?.displayData, hasChat: !!arg?.chat })
      const next = triggerQueue!.shift()
      if (typeof next === 'function') return next(arg)
      if (next === 'throw') throw new Error('트리거 오류')
      return next ?? null
    },
  }
  return { rec, fakes, hasTrigger: !!triggerQueue }
}

async function drainStream(stream: ReadableStream<any>): Promise<{ chunks: any[], error?: string }> {
  const chunks: any[] = []
  const reader = stream.getReader()
  const timeout = new Promise<'TIMEOUT'>((resolve) => realSetTimeout(() => resolve('TIMEOUT'), 4000))
  while (true) {
    try {
      const r: any = await Promise.race([reader.read(), timeout])
      if (r === 'TIMEOUT') return { chunks, error: 'TIMEOUT' }
      if (r.done) return { chunks }
      chunks.push(r.value)
    } catch (e) {
      return { chunks, error: String(e) }
    }
  }
}

async function normalizeResponse(res: any, sc: CoreScenario): Promise<any> {
  if (res && typeof res === 'object' && res.result instanceof ReadableStream) {
    const out: any = { ...res }
    out.result = sc.drain === false ? 'STREAM' : await drainStream(res.result)
    return out
  }
  return res
}

// 처리하지 않은 reject 는 vitest 가 시험 전체를 실패로 만든다. 원본은 스트림 연결이 끊길 때 pipeTo 의 reject 를 받는 곳이 없다.
// 두 쪽의 결과(요청, 반환, 스트림 조각)를 비교하는 것이 목적이라 실행하는 동안만 vitest 의 처리기를 떼어 두고 끝나면 돌려놓는다.
async function withQuietProcess<T>(fn: () => Promise<T>): Promise<T> {
  const saved = process.listeners('unhandledRejection')
  process.removeAllListeners('unhandledRejection')
  process.on('unhandledRejection', () => undefined)
  const spies = [
    vi.spyOn(console, 'log').mockImplementation(() => undefined),
    vi.spyOn(console, 'error').mockImplementation(() => undefined),
    vi.spyOn(console, 'warn').mockImplementation(() => undefined),
    vi.spyOn(console, 'info').mockImplementation(() => undefined),
  ]
  try {
    return await fn()
  } finally {
    await new Promise((r) => realSetTimeout(r, 30))
    for (const s of spies) s.mockRestore()
    process.removeAllListeners('unhandledRejection')
    for (const l of saved) process.on('unhandledRejection', l as any)
  }
}

function fixClocks(sc: CoreScenario): () => void {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(sc.nowMs ?? FIXED_NOW)
  const uuidSpy = vi.spyOn((globalThis as any).crypto, 'randomUUID').mockImplementation((() => parityIds.next()) as any)
  const waitSpy = sc.skipWaits
    ? vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: any, _ms?: number, ...rest: any[]) => realSetTimeout(fn, 0, ...rest)) as any)
    : undefined
  return () => {
    waitSpy?.mockRestore()
    uuidSpy.mockRestore()
    vi.useRealTimers()
  }
}

// 원본이 쓰는 캐릭터(트리거 없음). 같은 DB 복사본이 양쪽에 간다.
function makeChar(sc: CoreScenario): any {
  const c: any = createBlankChar(() => 'core-chaid')
  c.name = 'Alice'
  c.triggerscript = []
  if (sc.groupChat) {
    c.type = 'group'
  }
  return c
}

function dbOverrides(sc: CoreScenario): Record<string, any> {
  return { characters: [makeChar(sc)], ...(sc.db ?? {}), aiModel: sc.model }
}

// 호출 뒤에 호출한 쪽이 보는 인자
function snapshotArg(arg: any): any {
  const copy: any = { ...arg }
  delete copy.abortSignal
  return JSON.parse(JSON.stringify(copy))
}

interface Plan {
  controller: AbortController
  signal: AbortSignal | null
  afterRespond: (index: number) => void
}

function planAbort(sc: CoreScenario): Plan {
  const controller = new AbortController()
  if (sc.abort === 'before') controller.abort()
  return {
    controller,
    signal: sc.abort ? controller.signal : null,
    afterRespond: (index) => {
      if (typeof sc.abort === 'object' && sc.abort.afterRequest === index) controller.abort()
    },
  }
}

// 응답 목록의 각 항목에 "응답 직후 끊기"를 붙인다.
function wrapResponders(sc: CoreScenario, plan: Plan): Responder[] {
  return (sc.responses ?? []).map((r, i) => async (req) => {
    const res = await r(req)
    plan.afterRespond(i + 1)
    return res
  })
}

// ---------------------------------------------------------------- 원본
export async function runOriginal(sc: CoreScenario): Promise<Outcome> {
  const reqMod: any = await import('src/ts/process/request/request')
  const alertMod: any = await import('src/ts/alert')
  const mcpMod: any = await import('src/ts/process/mcp/mcp')
  const triggersMod: any = await import('src/ts/process/triggers')
  const pluginsMod: any = await import('src/ts/plugins/plugins.svelte')
  const v3Mod: any = await import('src/ts/plugins/apiV3/v3.svelte')
  const stores: any = await import('src/ts/stores.svelte')
  const dbMod: any = await import('src/ts/storage/database.svelte')
  const nodeStorageMod: any = await import('src/ts/storage/nodeStorage')

  // 원본 strongBan(tokenizer.ts:491-542)은 결과를 브라우저 localStorage 에 저장해 다음 호출에서 그대로 돌려준다. 이 프로젝트는 만들 때마다 빈 메모리 저장소를 쓴다.
  // 사례마다 양쪽이 빈 저장소에서 시작하도록 원본 쪽 저장 값을 지운다(저장소에 남은 값 때문에 호출한 쪽의 bias 객체가 제자리에서 바뀌는지 여부가 달라지는 것을 막는다).
  for (let i = localStorage.length - 1; i >= 0; i--) {
    const key = localStorage.key(i)
    if (key !== null && key.startsWith('strongBan_')) localStorage.removeItem(key)
  }
  const db = await prepareOriginalDb(dbOverrides(sc))
  const { rec, fakes, hasTrigger } = makeShared(sc)
  const plan = planAbort(sc)
  const net = installNet(wrapResponders(sc, plan), tokenizerFileFetch)
  parityIds.reset()
  const restoreClocks = fixClocks(sc)
  const spies = [
    vi.spyOn(alertMod, 'alertError').mockImplementation((m: any) => { rec.alerts.push(String(m)) }),
    vi.spyOn(mcpMod, 'callTool').mockImplementation(fakes.callTool as any),
    vi.spyOn(mcpMod, 'encodeToolCall').mockImplementation(fakes.encodeToolCall as any),
    vi.spyOn(mcpMod, 'decodeToolCall').mockImplementation(fakes.decodeToolCall as any),
    vi.spyOn(mcpMod, 'getTools').mockImplementation(fakes.getTools as any),
  ]
  if (hasTrigger) spies.push(vi.spyOn(triggersMod, 'runTrigger').mockImplementation(fakes.runTrigger as any))
  // 원본 NodeStorage.getProxyAuth(reference/src/ts/storage/nodeStorage.ts:122-129)는 서버 로그인 확인(서명 키를 IndexedDB 에서 읽고 /api/test_auth 를 부름)이다.
  // 바깥 세계의 인증이라 정해 둔 값을 돌려주게 한다(parity/helpers/mediaOutside.ts 의 installProxyAuthFake 와 같은 방식).
  const nodeStorageProto = nodeStorageMod.NodeStorage.prototype
  const savedProxyAuth = nodeStorageProto.getProxyAuth
  nodeStorageProto.getProxyAuth = async () => 'parity-proxy-auth'
  stores.selectedCharID.set(0)

  const setup = sc.plugins?.(rec.pluginLog)
  const v2 = pluginsMod.pluginV2
  const addedBefore: any[] = []
  const addedAfter: any[] = []
  const addedProviders: string[] = []
  for (const f of setup?.before ?? []) { v2.replacerbeforeRequest.add(f); addedBefore.push(f) }
  for (const f of setup?.after ?? []) { v2.replacerafterRequest.add(f); addedAfter.push(f) }
  for (const [k, f] of Object.entries(setup?.providers ?? {})) { v2.providers.set(k, f); addedProviders.push(k) }
  const addedModels = (setup?.models ?? []).map((m) => structuredClone(m))
  for (const m of addedModels) v3Mod.customV3ProviderMetaStore.push(m)

  const globalAny = globalThis as any
  const previousWebSocket = globalAny.WebSocket
  if (sc.socket) globalAny.WebSocket = makeSocketClass(sc.socket, rec.sockets)

  const out: Outcome = { requests: net.requests, alerts: rec.alerts, toolCalls: rec.toolCalls, encoded: rec.encoded, triggerCalls: rec.triggerCalls, pluginLog: rec.pluginLog, sockets: rec.sockets, db: {} }
  try {
    await withQuietProcess(async () => {
      const arg: any = structuredClone(sc.arg)
      try {
        const res = await reqMod.requestChatData(arg, sc.mode ?? 'model', plan.signal)
        if (sc.abort === 'afterReturn') plan.controller.abort()
        out.response = await normalizeResponse(res, sc)
        out.additionalOutput = arg.additionalOutput
      } catch (e) {
        out.thrown = String(e)
      }
      out.argAfter = snapshotArg(arg)
    })
  } finally {
    globalAny.WebSocket = previousWebSocket
    nodeStorageProto.getProxyAuth = savedProxyAuth
    for (const f of addedBefore) v2.replacerbeforeRequest.delete(f)
    for (const f of addedAfter) v2.replacerafterRequest.delete(f)
    for (const k of addedProviders) v2.providers.delete(k)
    for (const m of addedModels) {
      const i = v3Mod.customV3ProviderMetaStore.indexOf(m)
      if (i >= 0) v3Mod.customV3ProviderMetaStore.splice(i, 1)
    }
    for (const s of spies) s.mockRestore()
    restoreClocks()
    net.restore()
  }
  const finalDb = dbMod.getDatabase()
  for (const k of sc.watchDb ?? []) out.db[k] = JSON.parse(JSON.stringify(finalDb[k] ?? null))
  return out
}

// ---------------------------------------------------------------- 이 프로젝트
export async function runProject(sc: CoreScenario): Promise<Outcome> {
  // 같은 시작 DB: 원본이 setDatabase 로 기본값을 채운 결과의 복사본
  const startDb: any = JSON.parse(JSON.stringify(await prepareOriginalDb(dbOverrides(sc))))
  const lang: any = (await import('src/lang')).language
  const origPrompt: any = await import('src/ts/process/prompt')
  const { rec, fakes, hasTrigger } = makeShared(sc)
  const plan = planAbort(sc)
  const net = installNet(wrapResponders(sc, plan), tokenizerFileFetch)
  parityIds.reset()
  const restoreClocks = fixClocks(sc)

  const db = startDb
  const setup = sc.plugins?.(rec.pluginLog)
  const pluginModels = (setup?.models ?? []).map((m) => structuredClone(m))
  const catalog = createModelCatalog({
    getSettings: () => db,
    getPluginModels: () => pluginModels,
    fetchModelList: () => { throw new Error('no network') },
  })
  const http = createNodeHttpClient({
    getSettings: () => ({ usePlainFetch: db.usePlainFetch }),
    forwardedFor: PARITY_CLIENT_IP,
    bodyInterceptors: () => [],
    logger: { debug() {}, info() {}, warn() {}, error() {} } as any,
  })
  const userName = () => db.username
  const cbsCtx: any = {
    db,
    selectedCharID: 0,
    clock: { now: () => sc.nowMs ?? FIXED_NOW },
    random: { random: () => 0.5 },
    clientInfo: { screenWidth: 1280, screenHeight: 720, language: new Intl.DateTimeFormat().resolvedOptions().locale, timeZone: 'UTC' },
    currentTriggerId: null,
    appVer: '2026.10.295',
    getUserName: userName,
    getPersonaPrompt: () => '',
    getModules: () => [],
    getModuleLorebooks: () => [],
    getModelInfo: (m: string) => catalog.getModelInfo(m),
    findCharacterById: () => ({ name: 'Unknown Character' }),
  }
  const chatParser = createCbsParser(cbsCtx).risuChatParser
  const tokenizer = createProjectTokenizer(db, { pluginOptions: new Map() })
  const strCtx = () => ({ userName: userName(), db })
  const unused = (n: string) => async () => { throw new Error('이 비교에서 부르지 않는 함수: ' + n) }
  const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
  const toolRuntime = { callTool: fakes.callTool as any, encodeToolCall: fakes.encodeToolCall as any, decodeToolCall: fakes.decodeToolCall as any }
  const chatTemplate = (messages: any[]) => applyChatTemplate({ db, currentCharName: db.characters[0]?.name ?? '', userName: userName() }, messages)

  const openai = createOpenAIRequests({
    getSettings: () => db,
    http,
    fetchLog: { addFetchLog: () => 0 },
    userDialog: { alertError: (m: any) => { rec.alerts.push(String(m)) } } as any,
    messages: { httpError: lang.errors.httpError },
    tokenizeNum: tokenizer.tokenizeNum,
    strongBan: tokenizer.strongBan,
    getFreeOpenRouterModels: unused('getFreeOpenRouterModels') as any,
    applyChatTemplate: chatTemplate as any,
    supportsInlayImage: () => supportsInlayImage({ getSettings: () => db, getModelInfo: (m: string) => catalog.getModelInfo(m) as any }),
    getOpenAIJSONSchema: (schema?: string) => getOpenAIJSONSchema({ chatParser, db }, schema),
    extractJSON: (data: string, format: string) => extractJSON({ chatParser }, data, format),
    tools: toolRuntime,
  } as any)
  const google = createGoogleRequests({
    getDatabase: () => db,
    setDatabase: (d: any) => { Object.assign(db, d) },
    http,
    userDialog: { alertError: (m: any) => { rec.alerts.push(String(m)) } } as any,
    fetchLog: { addFetchLog: () => 0 },
    bodyInterceptors: () => [],
    clock: { now: () => Date.now() },
    ids: { uuid: () => parityIds.next() },
    subtle: (globalThis as any).crypto.subtle,
    inlay: { writeInlayImage: unused('writeInlayImage') as any, setInlayAsset: unused('setInlayAsset') as any, saveInlayedSignature: unused('saveInlayedSignature') as any },
    tools: toolRuntime,
    getGeneralJSONSchema: (schema: any, excludes: any) => getGeneralJSONSchema({ chatParser, db }, schema, excludes),
    extractJSON: (data: string, format: string) => extractJSON({ chatParser }, data, format),
  } as any)
  const anthropic = createAnthropicRequests({
    getSettings: () => db,
    http,
    fetchLog: { addFetchLog: () => 0 },
    clock: { now: () => Date.now() },
    ids: { uuid: () => parityIds.next() },
    sleep,
    language: () => new Intl.DateTimeFormat().resolvedOptions().locale,
    tools: toolRuntime,
    extractJSON: (data: string, format: string) => extractJSON({ chatParser }, data, format),
    registerClaudeObserver: () => undefined,
  } as any)

  const FakeSocket = makeSocketClass(sc.socket, rec.sockets)
  const requestChatData = createRequestChatData({
    getSettings: () => db,
    selection: {
      getCurrentCharacter: () => db.characters[0],
      getCurrentChat: () => db.characters[0]?.chats?.[db.characters[0].chatPage],
    },
    http,
    external: {
      fetch: (input: string, init?: RequestInit) => (globalThis as any).fetch(input, init),
      openWebSocket: (url: string) => new FakeSocket(url) as any,
      createOllamaClient: (o: any) => new Ollama(o) as any,
    },
    providers: {
      requestOpenAI: openai.requestOpenAI,
      requestOpenAILegacyInstruct: openai.requestOpenAILegacyInstruct,
      requestOpenAIResponseAPI: openai.requestOpenAIResponseAPI,
      requestClaude: anthropic.requestClaude,
      requestGoogleCloudVertex: google.requestGoogleCloudVertex,
    },
    plugins: {
      replacersBeforeRequest: () => setup?.before ?? [],
      replacersAfterRequest: () => setup?.after ?? [],
      getProvider: (name: string) => setup?.providers?.[name],
      // 원본: reference/src/ts/plugins/plugins.svelte.ts:950-962 (플러그인 2.0 은 제거되어 항상 실패를 돌려준다)
      pluginProcess: async () => ({ success: false, content: lang.pluginProviderNotFound }),
    },
    prompt: {
      getStopStrings: (suggesting?: boolean) => getStopStrings(strCtx(), suggesting),
      unstringlizeChat: (text: string, formated: any, char?: string) => unstringlizeChat(strCtx(), text, formated, char),
      stringlizeAINChat: (formated: any, char: string, continued: boolean) => stringlizeAINChat(strCtx(), formated, char, continued),
      unstringlizeAIN: (data: string, formated: any, char?: string) => unstringlizeAIN(strCtx(), data, formated, char),
      stringlizeNAIChat: (formated: any, char: string, continued: boolean) => stringlizeNAIChat(strCtx(), formated, char, continued),
      applyChatTemplate: chatTemplate as any,
      // 원본 값(데이터 목록). 이 프로젝트에는 아직 없어서 원본의 값을 그대로 넘긴다.
      oobaParams: origPrompt.OobaParams,
      novelAIBadWordIds: NovelAIBadWordIds,
    },
    getModelInfo: (id: any) => catalog.getModelInfo(id),
    getTools: fakes.getTools as any,
    runTrigger: (hasTrigger ? fakes.runTrigger : (async () => null)) as any,
    tokenizeNum: tokenizer.tokenizeNum,
    risuChatParser: chatParser,
    risuEscape,
    risuUnescape,
    sleep,
    messages: { unknownModel: lang.errors.unknownModel, httpError: lang.errors.httpError },
  } as any)

  const out: Outcome = { requests: net.requests, alerts: rec.alerts, toolCalls: rec.toolCalls, encoded: rec.encoded, triggerCalls: rec.triggerCalls, pluginLog: rec.pluginLog, sockets: rec.sockets, db: {} }
  try {
    await withQuietProcess(async () => {
      const arg: any = structuredClone(sc.arg)
      try {
        const res = await requestChatData(arg, (sc.mode ?? 'model') as any, plan.signal)
        if (sc.abort === 'afterReturn') plan.controller.abort()
        out.response = await normalizeResponse(res, sc)
        out.additionalOutput = arg.additionalOutput
      } catch (e) {
        out.thrown = String(e)
      }
      out.argAfter = snapshotArg(arg)
    })
  } finally {
    restoreClocks()
    net.restore()
  }
  for (const k of sc.watchDb ?? []) out.db[k] = JSON.parse(JSON.stringify(db[k] ?? null))
  return out
}

// 같은 사례를 양쪽에 돌려 결과를 돌려준다.
export async function runBoth(sc: CoreScenario): Promise<{ original: Outcome, project: Outcome }> {
  const original = await runOriginal(sc)
  const project = await runProject(sc)
  return { original, project }
}

export function describeOutcome(o: Outcome): any {
  return {
    requests: o.requests,
    thrown: o.thrown,
    response: o.response,
    alerts: o.alerts,
    toolCalls: o.toolCalls,
    encoded: o.encoded,
    triggerCalls: o.triggerCalls,
    pluginLog: o.pluginLog,
    sockets: o.sockets,
    db: o.db,
    argAfter: o.argAfter,
    additionalOutput: o.additionalOutput,
  }
}

// 토크나이저 데이터 파일 읽기(원본 tokenizer.ts 가 fetch('/token/...') 로 읽는다)는 바깥 서버 요청이 아니라서 reference/public/token 의 파일을 돌려주는 가짜(tokenizerLibs.ts)로 보낸다.
function tokenizerFileFetch(url: string): ((input: any, init?: any) => Promise<Response>) | null {
  return url.startsWith('/token/') ? tokenizerFetch : null
}
