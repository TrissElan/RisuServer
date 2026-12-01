// Google·Anthropic·NovelAI 교차 확인의 실행기. 같은 사례(DB, 요청 인자, 바깥 서버 응답)를 원본과 이 프로젝트에 각각 실행하고 결과를 모은다.
// 원본 쪽: reference/src/ts/process/request/request.ts 의 requestChatDataMain 을 그대로 실행한다(Google·Anthropic·NovelAI 로 갈라지는 자리까지 포함).
// 이 프로젝트 쪽: src/engine/llm/request/core/chatDataMain.ts 의 createRequestChatDataMain 에 진짜 Google·Anthropic 요청과 진짜 Node HttpClient 를 연결해 실행한다.
// 가짜로 바꾸는 것은 바깥 세계뿐이다: 전역 fetch(llmProvidersNet.ts), 시각, 식별자, 알림, 도구 호출·저장, 인레이 저장, 관찰자 등록, 기다리는 시간.
import { vi } from 'vitest'
import { createNodeHttpClient } from '../../src/adapters/http/nodeHttpClient'
import { createCbsParser } from '../../src/engine/cbs/parser'
import { createModelCatalog } from '../../src/engine/llm/catalog/modelCatalog'
import { createAnthropicRequests } from '../../src/engine/llm/request/anthropic'
import { createRequestChatDataMain } from '../../src/engine/llm/request/core/chatDataMain'
import { createGoogleRequests } from '../../src/engine/llm/request/google'
import { extractJSON, getGeneralJSONSchema } from '../../src/engine/prompt/jsonSchema'
import { stringlizeNAIChat, NovelAIBadWordIds } from '../../src/engine/prompt/nai'
import { unstringlizeChat } from '../../src/engine/prompt/stringlize'
import { parityIds } from './ids'
import { PARITY_CLIENT_IP } from './llmCoreNet'
import { installNet } from './llmProvidersNet'
import type { OuterRequest, Responder } from './llmProvidersNet'
import { prepareOriginalDb } from './originalDb'

export interface ProviderScenario {
  name: string
  // 원본 DB 에 덮어쓸 값. aiModel 은 model 이 정한다.
  db?: Record<string, any>
  // db.aiModel 로 들어가는 모델 id
  model: string
  // requestChatDataMain 에 넘길 인자(requestDataArgument). 복제 가능한 값만 둔다.
  arg: Record<string, any>
  // 바깥 서버가 차례로 돌려줄 응답. 요청이 이보다 많으면 두 쪽 모두 같은 오류로 끝난다.
  responses?: Responder[]
  // 도구 호출 결과(도구 이름 → 결과 목록). 없으면 [{type:'text', text:'RESULT'}]
  toolResults?: Record<string, any[]>
  // 도구 호출 기록 저장소에 미리 들어 있는 것(id → toolCallData). <tool_call>id\uF100name</tool_call> 되살리기용
  toolStore?: Record<string, any>
  // 등록돼 있는 본문 가로채기 수(0 이면 없음). 가로채기는 { ...body, intercepted: true } 대신 본문을 그대로 두고 기록만 한다.
  interceptors?: number
  // true 면 본문 가로채기가 문자열 본문 끝에 표시를 덧붙여 돌려준다.
  interceptEdit?: boolean
  // true 면 응답 정보(meta_*)를 받는 가로채기가 기록한 뒤 던진다. 요청 본문을 받는 가로채기는 던지지 않는다.
  interceptThrows?: boolean
  // 고정 시각(밀리초)
  nowMs?: number
  // 기다리는 시간(setTimeout)을 건너뛴다. Claude 배치처럼 3초씩 기다리는 사례용.
  skipWaits?: boolean
  // 끝난 뒤 비교할 DB 필드
  watchDb?: string[]
  // 스트림 읽기를 시작하기 전에 요청을 끊는다(AbortController.abort)
  abortBeforeDrain?: boolean
  // 응답 스트림이 아닌 값은 그대로, 스트림은 끝까지 읽는다. false 면 스트림을 읽지 않는다.
  drain?: boolean
  // 인자에 abortSignal 을 넣는다
  withAbortSignal?: boolean
}

export interface Outcome {
  requests: OuterRequest[]
  // 던져졌으면 오류 문구. 아니면 undefined
  thrown?: string
  // requestChatDataMain 의 반환. 스트림은 { chunks, error } 로 풀어 둔다.
  response?: any
  alerts: string[]
  toolCalls: { name: string, args: any }[]
  encoded: any[]
  inlay: { kind: string, [key: string]: any }[]
  observer: any[]
  interceptions: { type: string, body: any }[]
  tokenized: string[]
  db: Record<string, any>
  additionalOutput?: string
}

export const FIXED_NOW = Date.UTC(2025, 5, 15, 10, 20, 30)
const realSetTimeout = globalThis.setTimeout.bind(globalThis)

// ---- 두 쪽이 함께 쓰는 가짜 바깥 것(도구 서버·도구 호출 기록 저장소·인레이 저장) ----
function makeShared(sc: ProviderScenario) {
  const rec = {
    alerts: [] as string[],
    toolCalls: [] as { name: string, args: any }[],
    encoded: [] as any[],
    inlay: [] as { kind: string, [key: string]: any }[],
    observer: [] as any[],
    interceptions: [] as { type: string, body: any }[],
    tokenized: [] as string[],
  }
  const store = new Map<string, any>(Object.entries(structuredClone(sc.toolStore ?? {})))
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
      return `<tool_call>${call.call.id}\uF100${call.call.name}</tool_call>\n\n`
    },
    // 원본: reference/src/ts/process/mcp/mcp.ts:366-381 decodeToolCall
    decodeToolCall: async (text: string) => {
      text = text.trim()
      const [callId] = text.split('\uF100')
      if (!callId) return undefined
      return store.get(callId)
    },
    writeInlayImage: async (src: any, arg: any) => {
      rec.inlay.push({ kind: 'image', src: typeof src === 'string' ? src : src.src, id: arg?.id })
      return arg?.id ?? ''
    },
    setInlayAsset: async (id: string, asset: any) => {
      rec.inlay.push({ kind: 'asset', id, asset })
    },
    saveInlayedSignature: async (id: string, sig: any) => {
      rec.inlay.push({ kind: 'signature', id, sig })
      return id
    },
    // 원본: reference/src/ts/tokenizer.ts tokenizeNum. NovelAI 의 bias 가 글을 토큰 번호로 바꾸는 자리에서만 부른다. 토크나이저는 parity/tokenizer.test.ts 가 따로 비교한다.
    tokenizeNum: async (text: string) => {
      rec.tokenized.push(text)
      return Array.from(text).map((c) => c.charCodeAt(0))
    },
    intercept: async (body: any, type: string) => {
      rec.interceptions.push({ type, body: structuredClone(body) })
      if (sc.interceptThrows && type.startsWith('meta_')) throw new Error('intercept failed')
      return sc.interceptEdit && typeof body === 'string' ? body + ' ' : undefined
    },
  }
  return { rec, fakes }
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

async function normalizeResponse(res: any, sc: ProviderScenario): Promise<any> {
  if (res && typeof res === 'object' && res.result instanceof ReadableStream) {
    const out: any = { ...res }
    if (sc.drain === false) {
      out.result = 'STREAM'
    } else {
      out.result = await drainStream(res.result)
    }
    return out
  }
  return res
}

// 처리하지 않은 reject 는 vitest 가 시험 전체를 실패로 만든다. 원본은 스트림 연결이 끊길 때 pipeTo 의 reject 를 받는 곳이 없다
// (reference/src/ts/process/request/google.ts:668, 1160 의 f.body.pipeTo(...)). 이 프로젝트는 그 reject 를 삼킨다(Q3 보고의 deviations).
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

function fixClocks(sc: ProviderScenario): () => void {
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

// 이 프로젝트의 CBS 해석기(원본의 risuChatParser 에 해당). 원본이 읽는 설정(DB)의 복사본을 받는다.
export function projectChatParser(db: any, catalog: { getModelInfo(id?: string | null): any }, nowMs: number = FIXED_NOW): (text: string, arg?: any) => string {
  const cbsCtx: any = {
    db,
    selectedCharID: 0,
    clock: { now: () => nowMs },
    random: { random: () => 0.5 },
    clientInfo: { screenWidth: 1280, screenHeight: 720, language: new Intl.DateTimeFormat().resolvedOptions().locale, timeZone: 'UTC' },
    currentTriggerId: null,
    appVer: '2026.10.295',
    getUserName: () => db.username,
    getPersonaPrompt: () => '',
    getModules: () => [],
    getModuleLorebooks: () => [],
    getModelInfo: (m: string) => catalog.getModelInfo(m),
    findCharacterById: () => ({ name: 'Unknown Character' }),
  }
  return createCbsParser(cbsCtx).risuChatParser as any
}

// ---------------------------------------------------------------- 원본
export async function runOriginal(sc: ProviderScenario): Promise<Outcome> {
  const reqMod: any = await import('src/ts/process/request/request')
  const alertMod: any = await import('src/ts/alert')
  const mcpMod: any = await import('src/ts/process/mcp/mcp')
  const inlayMod: any = await import('src/ts/process/files/inlays')
  const observerMod: any = await import('src/ts/observer.svelte')
  const tokenizerMod: any = await import('src/ts/tokenizer')
  const nodeStorageMod: any = await import('src/ts/storage/nodeStorage')
  const stores: any = await import('src/ts/stores.svelte')
  const dbMod: any = await import('src/ts/storage/database.svelte')

  const db = await prepareOriginalDb({ ...(sc.db ?? {}), aiModel: sc.model })
  const { rec, fakes } = makeShared(sc)
  const net = installNet(sc.responses ?? [], undefined, 'original')
  parityIds.reset()
  const restoreClocks = fixClocks(sc)
  const spies = [
    vi.spyOn(alertMod, 'alertError').mockImplementation((m: any) => { rec.alerts.push(String(m)) }),
    vi.spyOn(mcpMod, 'callTool').mockImplementation(fakes.callTool as any),
    vi.spyOn(mcpMod, 'encodeToolCall').mockImplementation(fakes.encodeToolCall as any),
    vi.spyOn(mcpMod, 'decodeToolCall').mockImplementation(fakes.decodeToolCall as any),
    vi.spyOn(inlayMod, 'writeInlayImage').mockImplementation(fakes.writeInlayImage as any),
    vi.spyOn(inlayMod, 'setInlayAsset').mockImplementation(fakes.setInlayAsset as any),
    vi.spyOn(inlayMod, 'saveInlayedSignature').mockImplementation(fakes.saveInlayedSignature as any),
    // 원본: reference/src/ts/storage/nodeStorage.ts:329-331. 브라우저 저장소(indexedDB)에서 서버 접속 암호를 읽는 일이라 가짜(없음). 프록시 머리 risu-auth 는 서버 쪽 인증용이라 비교 대상이 아니다.
    vi.spyOn(nodeStorageMod, 'getNodeServerProxyAuth').mockImplementation((async () => null) as any),
    vi.spyOn(tokenizerMod, 'tokenizeNum').mockImplementation(fakes.tokenizeNum as any),
    vi.spyOn(observerMod, 'registerClaudeObserver').mockImplementation(((a: any) => { rec.observer.push(structuredClone({ url: a.url, body: a.body, headers: a.headers })) }) as any),
  ]
  stores.bodyIntercepterStore.length = 0
  for (let i = 0; i < (sc.interceptors ?? 0); i++) stores.bodyIntercepterStore.push({ id: 'i' + i, callback: fakes.intercept })
  stores.selectedCharID.set(0)

  const out: Outcome = { requests: net.requests, alerts: rec.alerts, toolCalls: rec.toolCalls, encoded: rec.encoded, inlay: rec.inlay, observer: rec.observer, interceptions: rec.interceptions, tokenized: rec.tokenized, db: {} }
  try {
    await withQuietProcess(async () => {
      const arg: any = structuredClone(sc.arg)
      const controller = new AbortController()
      try {
        const res = await reqMod.requestChatDataMain(arg, 'model', sc.withAbortSignal ? controller.signal : null)
        if (sc.abortBeforeDrain) controller.abort()
        out.response = await normalizeResponse(res, sc)
        out.additionalOutput = arg.additionalOutput
      } catch (e) {
        out.thrown = String(e)
      }
    })
  } finally {
    for (const s of spies) s.mockRestore()
    stores.bodyIntercepterStore.length = 0
    restoreClocks()
    net.restore()
  }
  const finalDb = dbMod.getDatabase()
  for (const k of sc.watchDb ?? []) out.db[k] = JSON.parse(JSON.stringify(finalDb[k] ?? null))
  return out
}

// ---------------------------------------------------------------- 이 프로젝트
export async function runProject(sc: ProviderScenario): Promise<Outcome> {
  // 같은 시작 DB: 원본이 setDatabase 로 기본값을 채운 결과의 복사본
  const startDb: any = JSON.parse(JSON.stringify(await prepareOriginalDb({ ...(sc.db ?? {}), aiModel: sc.model })))
  const lang: any = (await import('src/lang')).language
  const { rec, fakes } = makeShared(sc)
  const net = installNet(sc.responses ?? [], undefined, 'project')
  parityIds.reset()
  const restoreClocks = fixClocks(sc)

  const db = startDb
  const interceptors = Array.from({ length: sc.interceptors ?? 0 }, (_, i) => ({ id: 'i' + i, callback: fakes.intercept }))
  const catalog = createModelCatalog({
    getSettings: () => db,
    getPluginModels: () => [],
    fetchModelList: () => { throw new Error('no network') },
  })
  const http = createNodeHttpClient({
    getSettings: () => ({ usePlainFetch: db.usePlainFetch }),
    forwardedFor: PARITY_CLIENT_IP,
    bodyInterceptors: () => interceptors,
    logger: { debug() {}, info() {}, warn() {}, error() {} } as any,
  })
  const userName = () => db.username
  const chatParser = projectChatParser(db, catalog, sc.nowMs ?? FIXED_NOW)
  const unused = (n: string) => async () => { throw new Error('이 비교에서 부르지 않는 함수: ' + n) }
  const google = createGoogleRequests({
    getDatabase: () => db,
    setDatabase: (d: any) => { Object.assign(db, d) },
    http,
    userDialog: { alertError: (m: any) => { rec.alerts.push(String(m)) } } as any,
    fetchLog: { addFetchLog: () => 0 },
    bodyInterceptors: () => interceptors,
    clock: { now: () => Date.now() },
    ids: { uuid: () => parityIds.next() },
    subtle: (globalThis as any).crypto.subtle,
    inlay: { writeInlayImage: fakes.writeInlayImage as any, setInlayAsset: fakes.setInlayAsset as any, saveInlayedSignature: fakes.saveInlayedSignature as any },
    tools: { callTool: fakes.callTool as any, encodeToolCall: fakes.encodeToolCall as any, decodeToolCall: fakes.decodeToolCall as any },
    getGeneralJSONSchema: (schema: any, excludes: any) => getGeneralJSONSchema({ chatParser, db }, schema, excludes),
    extractJSON: (data: string, format: string) => extractJSON({ chatParser }, data, format),
  })
  const anthropic = createAnthropicRequests({
    getSettings: () => db,
    http,
    fetchLog: { addFetchLog: () => 0 },
    clock: { now: () => Date.now() },
    ids: { uuid: () => parityIds.next() },
    sleep: (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
    language: () => new Intl.DateTimeFormat().resolvedOptions().locale,
    tools: { callTool: fakes.callTool as any, encodeToolCall: fakes.encodeToolCall as any, decodeToolCall: fakes.decodeToolCall as any },
    extractJSON: (data: string, format: string) => extractJSON({ chatParser }, data, format),
    registerClaudeObserver: (a: any) => { rec.observer.push(structuredClone({ url: a.url, body: a.body, headers: a.headers })) },
  })
  const { requestChatDataMain } = (() => {
    const fn = createRequestChatDataMain({
      getSettings: () => db,
      selection: {
        getCurrentCharacter: () => db.characters[0],
        getCurrentChat: () => db.characters[0]?.chats?.[db.characters[0].chatPage],
      },
      http,
      external: { fetch: unused('external.fetch') as any, openWebSocket: unused('openWebSocket') as any, createOllamaClient: unused('createOllamaClient') as any },
      providers: {
        requestOpenAI: unused('requestOpenAI'),
        requestOpenAILegacyInstruct: unused('requestOpenAILegacyInstruct'),
        requestOpenAIResponseAPI: unused('requestOpenAIResponseAPI'),
        requestClaude: anthropic.requestClaude,
        requestGoogleCloudVertex: google.requestGoogleCloudVertex,
      },
      plugins: { replacersBeforeRequest: () => [], replacersAfterRequest: () => [], getProvider: () => undefined, pluginProcess: unused('pluginProcess') as any },
      prompt: {
        getStopStrings: unused('getStopStrings') as any,
        unstringlizeChat: (text: string, formated: any, char?: string) => unstringlizeChat({ userName: userName(), db }, text, formated, char),
        stringlizeAINChat: unused('stringlizeAINChat') as any,
        unstringlizeAIN: unused('unstringlizeAIN') as any,
        stringlizeNAIChat: (formated: any, char: string, continued: boolean) => stringlizeNAIChat({ userName: userName(), db }, formated, char, continued),
        applyChatTemplate: unused('applyChatTemplate') as any,
        oobaParams: [],
        novelAIBadWordIds: NovelAIBadWordIds,
      },
      getModelInfo: (id) => catalog.getModelInfo(id),
      getTools: async () => [],
      runTrigger: unused('runTrigger') as any,
      tokenizeNum: fakes.tokenizeNum as any,
      risuChatParser: chatParser,
      risuEscape: (t: string) => t,
      risuUnescape: (t: string) => t,
      sleep: (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
      messages: { unknownModel: lang.errors.unknownModel, httpError: lang.errors.httpError },
    } as any)
    return { requestChatDataMain: fn }
  })()

  const out: Outcome = { requests: net.requests, alerts: rec.alerts, toolCalls: rec.toolCalls, encoded: rec.encoded, inlay: rec.inlay, observer: rec.observer, interceptions: rec.interceptions, tokenized: rec.tokenized, db: {} }
  try {
    await withQuietProcess(async () => {
      const arg: any = structuredClone(sc.arg)
      const controller = new AbortController()
      try {
        const res = await requestChatDataMain(arg, 'model', sc.withAbortSignal ? controller.signal : null)
        if (sc.abortBeforeDrain) controller.abort()
        out.response = await normalizeResponse(res, sc)
        out.additionalOutput = arg.additionalOutput
      } catch (e) {
        out.thrown = String(e)
      }
    })
  } finally {
    restoreClocks()
    net.restore()
  }
  for (const k of sc.watchDb ?? []) out.db[k] = JSON.parse(JSON.stringify(db[k] ?? null))
  return out
}

// 같은 사례를 양쪽에 돌려 결과를 돌려준다.
export async function runBoth(sc: ProviderScenario): Promise<{ original: Outcome, project: Outcome }> {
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
    inlay: o.inlay,
    observer: o.observer,
    interceptions: o.interceptions,
    tokenized: o.tokenized,
    db: o.db,
    additionalOutput: o.additionalOutput,
  }
}
