// 플러그인 API 표 교차 확인의 양쪽 세계.
// 원본 쪽: 원본 executePluginV3(reference/src/ts/plugins/apiV3/v3.svelte.ts:1535-1553)을 그대로 실행한다. 원본이 만든 SandboxHost 와 makeRisuaiAPIV3 의 API 표가 그대로 쓰인다.
//   happy-dom 의 iframe 은 srcdoc 의 스크립트를 실행하지 않으므로(parity/pluginApi.test.ts 가 확인한다) 샌드박스 쪽은 가짜 contentWindow 가 대신하고,
//   같은 RPC 메시지(CALL_ROOT 등)를 호스트에 넣어 응답과 부작용을 본다(helpers/pluginRpcSides.ts).
// 이 프로젝트 쪽: createPluginHost(src/engine/plugin/index.ts)의 executePluginV3 와 가짜 샌드박스.
// 가짜로 바꾸는 것은 바깥 세계뿐이다: 알림·확인창, 네트워크(globalFetch, fetchNative), 인레이 저장·읽기, AI 요청, 채팅 보내기, 색 테마 적용, TTS 훅 등록, MCP 등록, 번역 캐시, 가져오기 로그(fetch log).
// 두 쪽의 가짜는 같은 호출 기록(이름과 인자)을 남기고 같은 값을 돌려준다.
import { vi } from 'vitest'
import { createPluginHost } from '../../src/engine/plugin'
import type { RisuPlugin } from '../../src/domain/plugin'
import { createApiTestEnv } from '../../src/engine/plugin/api/api.testkit'
import { parityIds } from './ids'
import { prepareOriginalDb } from './originalDb'
import { alertHistory, installAlertFake, queueAnswer } from './ui'
import { plainJson } from './pluginCommon'
import { HookedLauncher, attachOriginalSide, fixMathRandom, normalizeMessages, projectSideFromEntry, type GuestMessage, type Side } from './pluginRpcSides'
import { installStructuredCloneStorage } from './toolsIdbLike'

export const T0 = 1_700_000_000_000

export interface PluginDef {
  name: string
  // 플러그인 코드 글. 비우면 이름으로 만든다(권한 기록이 코드 해시로 구별되므로 사례마다 달라야 한다).
  script?: string
  realArg?: Record<string, number | string>
  allowedIPC?: string[]
}

// 권한 기록을 미리 넣어 둔다(새 세션 흉내). 코드 해시와 권한 이름으로 정한 키에 허락을, 플러그인 이름으로 정한 키에 마지막 허락 시각을 적는다.
export interface PermissionSeed {
  plugin: number
  permission: string
  grant?: boolean
  lastGrantTime?: number
}

export type Step =
  | { call: string; args?: any[]; to?: number }
  | { inst: string; id: string; method: string; args?: any[]; to?: number }
  | { reply?: any; error?: string; to?: number }
  | { provider: string; arg: any; key: string }
  | { finish: string }
  | { clock: number }
  | { state: { selectedCharID?: number; doingChat?: boolean } }
  | { unload: true }
  | { raw: Record<string, any>; to?: number }

export interface ApiSpec {
  plugins: PluginDef[]
  db?: Record<string, any>
  // 확인창 답을 뜨는 순서대로
  answers?: ('yes' | 'no')[]
  seeds?: PermissionSeed[]
  steps: Step[]
  fetchLogs?: { url: string; body?: any; status?: number; response?: any }[]
  // 비교할 DB 키(없으면 기본 목록)
  dbKeys?: string[]
  // 뜬 알림(normal, error)도 비교한다
  selectedCharID?: number
}

export interface ApiOutcome {
  messages: GuestMessage[][]
  asks: string[]
  notices: string[]
  db: Record<string, any>
  calls: { name: string; args: unknown }[]
  registry: any
  stores: any
  logs: string[]
  extra: Record<string, unknown>
  // 호스트가 가진 API 표의 메서드 이름(정렬)
  apiNames: string[]
}

export const DB_KEYS_DEFAULT = ['plugins', 'characters', 'aiModel', 'colorSchemeName', 'colorScheme', 'customColorScheme', 'textTheme', 'customTextTheme', 'pluginCustomStorage']
const CALL_NAMES = new Set([
  'globalFetch', 'fetchNative', 'getInlayAsset', 'createInlayFromData', 'requestChatDataMain', 'sendChat',
  'changeColorScheme', 'updateColorScheme', 'updateTextThemeAndCSS',
  'registerTTSPreprocessor', 'unregisterTTSPreprocessor', 'registerTTSPostprocessor', 'unregisterTTSPostprocessor',
  'registerMCPModule', 'unregisterMCPModule', 'getLLMCache', 'searchLLMCache',
])

export const scriptOf = (d: PluginDef) => d.script ?? `//scenario script of ${d.name}\n`

function pluginRecord(d: PluginDef): RisuPlugin {
  return {
    name: d.name,
    script: scriptOf(d),
    arguments: {},
    realArg: { ...(d.realArg ?? {}) },
    version: '3.0',
    customLink: [],
    argMeta: {},
    enabled: true,
    ...(d.allowedIPC ? { allowedIPC: d.allowedIPC } : {}),
  }
}

// 함수는 글자로 바꾼다(콜백, 함수 인자). 그 밖에는 JSON 값.
function plainArgs(v: unknown): unknown {
  if (typeof v === 'function') return '[function]'
  if (v === undefined) return '[undefined]'
  if (v === null || typeof v !== 'object') return v
  if (v instanceof Response) return '[Response]'
  if (v instanceof Uint8Array) return { bytes: [...v] }
  if (Array.isArray(v)) return v.map(plainArgs)
  const out: any = {}
  for (const [k, val] of Object.entries(v)) out[k] = plainArgs(val)
  return out
}

// 양쪽이 다르게 만드는 식별자(uuid 모양)를 처음 나온 차례 번호로 바꾼다. 메시지 안의 것은 normalizeMessages 가, 나머지는 이 함수가 한다.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{12}$/
export function makeUuidRanker() {
  const map = new Map<string, number>()
  const walk = (v: any): any => {
    if (typeof v === 'string') {
      if (UUID.test(v)) {
        if (!map.has(v)) map.set(v, map.size + 1)
        return `uuid#${map.get(v)}`
      }
      return v
    }
    if (Array.isArray(v)) return v.map(walk)
    if (v && typeof v === 'object') {
      const out: any = {}
      for (const [k, val] of Object.entries(v)) out[k] = walk(val)
      return out
    }
    return v
  }
  return walk
}

// ---------------------------------------------------------------- 공통 시나리오 실행

interface Driver {
  sides: Side[]
  providers: Map<string, () => Promise<unknown>>
  start(): Promise<void>
  provider(name: string, arg: any): Promise<unknown>
  setClock(ms: number): void
  setState(s: { selectedCharID?: number; doingChat?: boolean }): void
  unload(): Promise<void>
  collect(): Promise<Omit<ApiOutcome, 'messages' | 'extra'>>
  answerLog: string[]
}

async function drive(spec: ApiSpec, driver: Driver): Promise<ApiOutcome> {
  await driver.start()
  const extra: Record<string, unknown> = {}
  const pending = new Map<string, Promise<unknown>>()
  let n = 0
  for (const step of spec.steps) {
    if ('call' in step) {
      const side = driver.sides[step.to ?? 0]
      side.send(step.args === undefined ? { type: 'CALL_ROOT', reqId: 'r' + ++n, method: step.call } : { type: 'CALL_ROOT', reqId: 'r' + ++n, method: step.call, args: step.args })
      await side.settle()
    } else if ('inst' in step) {
      const side = driver.sides[step.to ?? 0]
      side.send({ type: 'CALL_INSTANCE', reqId: 'r' + ++n, id: step.id, method: step.method, args: step.args ?? [] })
      await side.settle()
    } else if ('reply' in step || 'error' in step) {
      const side = driver.sides[(step as any).to ?? 0]
      const inv = side.last('INVOKE_CALLBACK') as any
      if (!inv) throw new Error('답할 INVOKE_CALLBACK 이 없다')
      side.send(step.error !== undefined ? { type: 'CALLBACK_RETURN', reqId: inv.reqId, error: step.error } : { type: 'CALLBACK_RETURN', reqId: inv.reqId, result: (step as any).reply })
      await side.settle()
    } else if ('provider' in step) {
      const p = driver.provider(step.provider, step.arg)
      p.catch(() => {})
      pending.set(step.key, p)
      await Promise.all(driver.sides.map((s) => s.settle()))
    } else if ('finish' in step) {
      const p = pending.get(step.finish)
      if (!p) throw new Error('시작하지 않은 호출: ' + step.finish)
      try {
        extra[step.finish] = { ok: plainJson(await p) }
      } catch (e: any) {
        extra[step.finish] = { err: String(e?.message ?? e) }
      }
      await Promise.all(driver.sides.map((s) => s.settle()))
    } else if ('clock' in step) {
      driver.setClock(step.clock)
    } else if ('state' in step) {
      driver.setState(step.state)
    } else if ('unload' in step) {
      await driver.unload()
      await Promise.all(driver.sides.map((s) => s.settle()))
    } else if ('raw' in step) {
      const side = driver.sides[step.to ?? 0]
      side.send(step.raw)
      await side.settle()
    }
  }
  await Promise.all(driver.sides.map((s) => s.settle()))
  const collected = await driver.collect()
  const walk = makeUuidRanker()
  const messages = driver.sides.map((s) => walk(normalizeMessages(s.received)))
  return { ...collected, messages, extra: walk(extra), registry: walk(collected.registry), stores: walk(collected.stores) }
}

// ---------------------------------------------------------------- 원본 세계

const CANNED = {
  fetch: { ok: true, data: 'g', headers: {}, status: 200 },
  inlayAsset: (id: string) => ({ data: 'data:image/png;base64,AA==', ext: 'png', name: id, type: 'image' }),
}

export async function runOriginalApi(spec: ApiSpec): Promise<ApiOutcome> {
  await installAlertFake()
  await installStructuredCloneStorage()
  const v3 = await import('src/ts/plugins/apiV3/v3.svelte')
  const plugins = await import('src/ts/plugins/plugins.svelte')
  const stores = await import('src/ts/stores.svelte')
  const globalApi: any = await import('src/ts/globalApi.svelte')
  const inlays: any = await import('src/ts/process/files/inlays')
  const request: any = await import('src/ts/process/request/request')
  const index: any = await import('src/ts/process/index.svelte')
  const color: any = await import('src/ts/gui/colorscheme')
  const tts: any = await import('src/ts/process/ttsHooks')
  const mcp: any = await import('src/ts/process/mcp/pluginmcp')
  const translator: any = await import('src/ts/translator/translator')
  const { hasher } = await import('src/ts/parser/parser.svelte')
  const localforage = (await import('localforage')).default

  localStorage.clear()
  parityIds.reset()
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(T0)

  const records = spec.plugins.map(pluginRecord)
  const db = await prepareOriginalDb({ plugins: structuredClone(records), aiModel: 'gpt35', ...(spec.db ?? {}) })
  void db
  const dbm = await import('src/ts/storage/database.svelte')
  stores.selectedCharID.set(spec.selectedCharID ?? 0)
  index.doingChat.set(false)
  for (const arr of [stores.additionalSettingsMenu, stores.additionalFloatingActionButtons, stores.additionalHamburgerMenu, stores.additionalChatMenu, stores.bodyIntercepterStore, stores.chatPanelStore]) arr.splice(0)
  const pv2 = plugins.pluginV2 as any
  for (const k of ['providers', 'providerOptions']) pv2[k].clear()
  for (const k of ['editdisplay', 'editoutput', 'editprocess', 'editinput', 'replacerbeforeRequest', 'replacerafterRequest', 'chatOutput', 'unload']) pv2[k].clear()
  plugins.customProviderStore.set([])
  v3.customV3ProviderMetaStore.length = 0

  const calls: ApiOutcome['calls'] = []
  const rec = (name: string, args: unknown[]) => calls.push({ name, args: plainArgs(args) })
  const spies: { mockRestore(): void }[] = []
  const spy = (obj: any, name: string, impl: (...a: any[]) => any) => {
    spies.push(vi.spyOn(obj, name).mockImplementation(((...a: any[]) => {
      if (CALL_NAMES.has(name === 'processSendChat' ? 'sendChat' : name)) rec(name, a)
      return impl(...a)
    }) as any))
  }
  spy(globalApi, 'globalFetch', async () => structuredClone(CANNED.fetch))
  spy(globalApi, 'fetchNative', async () => new Response('native'))
  spy(inlays, 'getInlayAsset', async (id: string) => CANNED.inlayAsset(id))
  spy(inlays, 'createInlayFromData', async () => 'inlay-1')
  spy(request, 'requestChatDataMain', async () => ({ type: 'success', result: 'llm' }))
  spies.push(vi.spyOn(index, 'sendChat').mockImplementation((async (...a: any[]) => {
    rec('sendChat', a)
    return true
  }) as any))
  spy(color, 'changeColorScheme', () => {})
  spy(color, 'updateColorScheme', () => {})
  spy(color, 'updateTextThemeAndCSS', () => {})
  for (const n of ['registerTTSPreprocessor', 'unregisterTTSPreprocessor', 'registerTTSPostprocessor', 'unregisterTTSPostprocessor']) spy(tts, n, () => {})
  spy(mcp, 'registerMCPModule', async () => {})
  spy(mcp, 'unregisterMCPModule', async () => {})
  spy(translator, 'getLLMCache', async (text: string) => 'cached:' + text)
  spy(translator, 'searchLLMCache', async (key: string) => [{ key, value: 'v' }])
  spies.push(vi.spyOn(globalApi, 'getFetchLogs').mockImplementation((() => structuredClone(spec.fetchLogs ?? [])) as any))
  const logLines: string[] = []
  const logSpies = (['log', 'warn', 'error'] as const).map((level) => ({ level, lines: logLines }))
  for (const ls of logSpies) {
    spies.push(vi.spyOn(console, ls.level).mockImplementation((...a: unknown[]) => {
      const text = a.map((x) => (typeof x === 'string' ? x : x instanceof Error ? x.message : JSON.stringify(x))).join(' ')
      if (/^\[RisuAI Plugin|^\[WARN\]|^\[DEPRECATION|^Request contains|^Attempted to/.test(text)) ls.lines.push(`${ls.level} ${text}`)
    }))
  }
  // 원본 DOMPurify 기본 인스턴스는 happy-dom 위에서 앞쪽 글자나 태그를 잃는 일이 있다(예: '<i>x</i>' -> 'x', 'head <i>x</i>' -> '<i>x</i>').
  // 브라우저 DOM 의 가짜일 뿐이므로, 같은 DOMPurify 를 jsdom 위에서 돌린 것으로 바꿔 부른다(훅 없음. 이 프로젝트 쪽 시험 환경의 sanitize 도 훅 없는 jsdom 위 DOMPurify 다).
  const DOMPurify = (await import('dompurify')).default as any
  const { JSDOM } = await import('jsdom')
  const createDOMPurify = (await import('dompurify')).default as any
  const jsdomPurify = createDOMPurify(new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>').window)
  spies.push(vi.spyOn(DOMPurify, 'sanitize').mockImplementation(((html: string, config?: any) => jsdomPurify.sanitize(html, config)) as any))
  const rand = fixMathRandom()

  // 권한 기록 미리 넣기(원본 permissionForage)
  const forage = localforage.createInstance({ name: 'plugin_permissions', storeName: 'plugin_permissions' })
  for (const s of spec.seeds ?? []) {
    const d = spec.plugins[s.plugin]
    const hash = await hasher(new TextEncoder().encode(scriptOf(d)))
    if (s.grant !== undefined) await forage.setItem(`${hash}_${s.permission}`, s.grant)
    if (s.lastGrantTime !== undefined) await forage.setItem(`${d.name}_${s.permission}_lastGrantTime`, s.lastGrantTime)
  }

  for (const a of spec.answers ?? []) queueAnswer(a)
  const markAlerts = alertHistory.length
  const answerLog: string[] = []
  const providers = new Map<string, () => Promise<unknown>>()
  const sides: Side[] = []

  const driver: Driver = {
    sides,
    providers,
    answerLog,
    async start() {
      for (const r of records) await v3.executePluginV3(structuredClone(r))
      for (const r of records) {
        const inst = v3.getV3PluginInstance(r.name)!
        const side = attachOriginalSide((inst.host as any).iframe)
        side.host = inst.host
        sides.push(side)
      }
    },
    provider: async (name, arg) => {
      const fn = pv2.providers.get(name)
      if (!fn) throw new Error('등록된 공급자가 없다: ' + name)
      return fn(arg, undefined)
    },
    setClock(ms) {
      vi.setSystemTime(Date.now() + ms)
    },
    setState(s) {
      if (s.selectedCharID !== undefined) stores.selectedCharID.set(s.selectedCharID)
      if (s.doingChat !== undefined) index.doingChat.set(s.doingChat)
    },
    async unload() {
      await v3.loadV3Plugins([])
    },
    async collect() {
      const keys = spec.dbKeys ?? DB_KEYS_DEFAULT
      const cur = dbm.getDatabase()
      const dbOut: Record<string, any> = {}
      for (const k of keys) dbOut[k] = plainJson((cur as any)[k])
      const alerts = alertHistory.slice(markAlerts)
      return {
        apiNames: Object.keys((sides[0].host as any).apiFactory).sort(),
        asks: alerts.filter((a) => a.type === 'ask').map((a) => a.msg),
        notices: alerts.filter((a) => a.type === 'normal' || a.type === 'error').map((a) => `${a.type} ${a.msg}`),
        db: dbOut,
        calls: calls.filter((c) => CALL_NAMES.has(c.name)),
        registry: {
          providers: [...pv2.providers.keys()],
          providerOptions: plainJson([...pv2.providerOptions.entries()]),
          sizes: Object.fromEntries(['editdisplay', 'editoutput', 'editprocess', 'editinput', 'replacerbeforeRequest', 'replacerafterRequest', 'chatOutput', 'unload'].map((k) => [k, pv2[k].size])),
          customProviders: [...(await import('svelte/store')).get(plugins.customProviderStore)],
          meta: plainJson(v3.customV3ProviderMetaStore),
        },
        stores: summarizeStores(stores as any),
        logs: [...logLines],
      }
    },
  }
  try {
    const out = await drive(spec, driver)
    return out
  } finally {
    try {
      await v3.loadV3Plugins([])
    } catch {
      // 정리 실패는 다음 사례에 영향이 없다
    }
    rand.restore()
    for (const s of spies) s.mockRestore()
    vi.useRealTimers()
  }
}

function summarizeMenu(list: any[]) {
  return list.map((m) => ({ id: m.id, name: m.name, icon: m.icon, iconType: m.iconType, callback: typeof m.callback }))
}

function summarizeStores(s: {
  additionalSettingsMenu: any[]; additionalFloatingActionButtons: any[]; additionalHamburgerMenu: any[]; additionalChatMenu: any[]; bodyIntercepterStore: any[]; chatPanelStore: any[]
}) {
  return {
    settings: summarizeMenu(s.additionalSettingsMenu),
    floating: summarizeMenu(s.additionalFloatingActionButtons),
    hamburger: summarizeMenu(s.additionalHamburgerMenu),
    chat: summarizeMenu(s.additionalChatMenu),
    body: s.bodyIntercepterStore.map((b) => ({ id: b.id, callback: typeof b.callback })),
    panels: plainJson(s.chatPanelStore.map((p) => ({ id: p.id, pluginName: p.pluginName, html: p.html, className: p.className }))),
  }
}

// ---------------------------------------------------------------- 이 프로젝트 세계

export async function runProjectApi(spec: ApiSpec): Promise<ApiOutcome> {
  localStorage.clear()
  parityIds.reset()
  // 시작 DB 는 원본이 기본값을 채운 것과 같게 한다(같은 원본 함수로 만든 값을 복사한다). 원본 쪽 전역 DB 는 이 안에서만 쓴다.
  const records = spec.plugins.map(pluginRecord)
  await prepareOriginalDb({ plugins: structuredClone(records), aiModel: 'gpt35', ...(spec.db ?? {}) })
  const dbm = await import('src/ts/storage/database.svelte')
  const startDb: Record<string, any> = {}
  const snap: any = dbm.getDatabase({ snapshot: true })
  const pluginsMod: any = await import('src/ts/plugins/plugins.svelte')
  for (const k of new Set([...DB_KEYS_DEFAULT, ...(spec.dbKeys ?? []), ...pluginsMod.allowedDbKeys])) startDb[k] = structuredClone(snap[k])

  const env = createApiTestEnv({ plugin: records[0], db: startDb })
  env.state.now = T0
  env.state.pageUrl = 'http://localhost:3000/'
  env.state.selectedCharID = spec.selectedCharID ?? 0
  env.state.fetchLogs = structuredClone(spec.fetchLogs ?? []) as any
  const answers = [...(spec.answers ?? [])]
  const asks: string[] = []
  const notices: string[] = []
  const logs: string[] = []
  const rec = (name: string) => (...a: unknown[]) => {
    env.calls.push({ name, args: a })
  }
  void rec
  const dialog = {
    alertConfirm: async (msg: string) => {
      asks.push(msg)
      const a = answers.shift()
      if (a === undefined) throw new Error('이 프로젝트 쪽: 확인창 답이 준비되지 않았다: ' + msg)
      return a === 'yes'
    },
    alertNormal: (msg: string) => void notices.push(`normal ${msg}`),
    alertError: (msg: unknown) => void notices.push(`error ${typeof msg === 'string' ? msg.trim() : String((msg as any)?.message ?? msg)}`),
  } as any
  const logger = {
    debug: () => {},
    info: (...a: unknown[]) => void logs.push(`log ${a.map(fmt).join(' ')}`),
    warn: (...a: unknown[]) => void logs.push(`warn ${a.map(fmt).join(' ')}`),
    error: (...a: unknown[]) => void logs.push(`error ${a.map(fmt).join(' ')}`),
  }
  const launcher = new HookedLauncher()
  const hotReloading = (() => { let v: string[] = []; return { get: () => v, set: (n: string[]) => { v = n } } })()
  const { permissions, loadPlugins, installPlugin, ...rest } = env.deps
  void permissions; void loadPlugins; void installPlugin
  const deps = {
    ...rest,
    dialog,
    logger,
    ids: { uuid: () => parityIds.next() },
    getModuleLorebooks: () => [],
    getModelInfo: (id: string) => ({ id }),
    launcher,
    hotReloading,
    getFetchLogs: () => env.state.fetchLogs,
  }
  const host = createPluginHost(deps as any)
  const sides: Side[] = []

  // 권한 기록 미리 넣기
  const { hasher } = await import('../../src/shared/crypto')
  for (const s of spec.seeds ?? []) {
    const d = spec.plugins[s.plugin]
    const hash = await hasher(new TextEncoder().encode(scriptOf(d)))
    const put = (key: string, value: unknown) => env.blobStore.set('plugin_permissions/' + key, new TextEncoder().encode(JSON.stringify(value)))
    if (s.grant !== undefined) await put(`${hash}_${s.permission}`, s.grant)
    if (s.lastGrantTime !== undefined) await put(`${d.name}_${s.permission}_lastGrantTime`, s.lastGrantTime)
  }

  const reg = env.deps.registry
  const driver: Driver = {
    sides,
    providers: new Map(),
    answerLog: [],
    async start() {
      for (const r of records) await host.executePluginV3(structuredClone(r))
      for (const r of records) {
        const inst = host.getV3PluginInstance(r.name)!
        sides.push(projectSideFromEntry(launcher.byCode(r.script), inst.host as any))
      }
    },
    provider: async (name, arg) => {
      const fn = host.hooks.getProvider(name)
      if (!fn) throw new Error('등록된 공급자가 없다: ' + name)
      return fn(arg, undefined)
    },
    setClock(ms) {
      env.state.now += ms
    },
    setState(s) {
      if (s.selectedCharID !== undefined) env.state.selectedCharID = s.selectedCharID
      if (s.doingChat !== undefined) env.state.doingChat = s.doingChat
    },
    async unload() {
      await host.loadV3Plugins([])
    },
    async collect() {
      const keys = spec.dbKeys ?? DB_KEYS_DEFAULT
      const dbOut: Record<string, any> = {}
      for (const k of keys) dbOut[k] = plainJson((env.db as any)[k])
      const pv2 = reg.pluginV2 as any
      return {
        apiNames: Object.keys((sides[0].host as any).apiFactory).sort(),
        asks,
        notices,
        db: dbOut,
        calls: env.calls.filter((c) => CALL_NAMES.has(c.name)).map((c) => ({ name: c.name, args: plainArgs(c.args) })),
        registry: {
          providers: [...pv2.providers.keys()],
          providerOptions: plainJson([...pv2.providerOptions.entries()]),
          sizes: Object.fromEntries(['editdisplay', 'editoutput', 'editprocess', 'editinput', 'replacerbeforeRequest', 'replacerafterRequest', 'chatOutput', 'unload'].map((k) => [k, pv2[k].size])),
          customProviders: [...reg.customProviderStore.get()],
          meta: plainJson(reg.customV3ProviderMetaStore),
        },
        stores: summarizeStores(env.deps.stores as any),
        logs: logs.filter((text) => /^(log|warn|error) (\[RisuAI Plugin|\[WARN\]|\[DEPRECATION|Request contains|Attempted to)/.test(text)),
      }
    },
  }
  const rand = { restore() {} }
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(T0)
  try {
    return await drive(spec, driver)
  } finally {
    try {
      await host.loadV3Plugins([])
    } catch {
      // 정리 실패는 다음 사례에 영향이 없다
    }
    rand.restore()
    vi.useRealTimers()
  }
}

function fmt(x: unknown): string {
  return typeof x === 'string' ? x : x instanceof Error ? x.message : JSON.stringify(x)
}
