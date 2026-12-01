// 화면의 원본 교차 확인: 모델 고르기 화면 가운데 NanoGPTDashboard, NanoGPTProviderPicker.
// 원본은 칸 안에서 NanoGPT 서버에 물어 그리고(원본 nanogpt.ts 의 함수가 그대로 돈다), 이쪽은 동작(load)이 createNanoGPTRemote 로 물어 지역 상태에 둔 것을 그린다.
// 바깥 세계는 가짜로 바꾼다: NanoGPT 서버 응답(전역 fetch). 원본과 이쪽이 같은 가짜 fetch 를 부른다. 열쇠(gate)를 열기 전까지 응답이 오지 않는다.
// 날짜는 원본이 이 프로세스의 지역 설정으로 적고, 이쪽은 브라우저가 알려 준 값(localClientInfo)으로 적는다. 두 값이 같다.
import { SvelteMap } from 'svelte/reactivity'
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { registerUiModelActions } from '../src/app/actions/UI/model'
import { NANOGPT_DASHBOARD_ACTION } from '../src/app/actions/UI/model/NanoGPTDashboardActions'
import { NANOGPT_PROVIDER_PICKER_ACTION } from '../src/app/actions/UI/model/NanoGPTProviderPickerActions'
import { yieldTurn } from '../src/app/session/session.testkit'
import type { Database } from '../src/domain/database'
import { createNanoGPTRemote } from '../src/engine/llm/catalog/remote/nanogpt'
import type { HttpClient } from '../src/ports/http'
import { NanoGPTDashboard } from '../src/view/UI/NanoGPTDashboard'
import { NanoGPTProviderPicker } from '../src/view/UI/NanoGPTProviderPicker'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000

// 가짜 서버의 응답. 값이 null 이면 401, 'throw' 이면 연결 실패.
type Reply = unknown | null | 'throw'
let balanceReply: Reply = null
let subscriptionReply: Reply = null
let providersReply: Reply = null
let gate: Promise<void> = Promise.resolve()
let requests: string[] = []

function respond(reply: Reply): Response {
  if (reply === 'throw') throw new TypeError('Failed to fetch')
  if (reply === null) return new Response('unauthorized', { status: 401 })
  return new Response(JSON.stringify(reply), { status: 200 })
}

let previousFetch: typeof fetch
beforeAll(() => {
  previousFetch = globalThis.fetch
  vi.stubGlobal('fetch', async (input: unknown, init?: unknown) => {
    const url = typeof input === 'string' ? input : String((input as { url?: string }).url ?? input)
    if (url.startsWith('https://nano-gpt.com/')) {
      requests.push(url)
      await gate
      if (url === 'https://nano-gpt.com/api/check-balance') return respond(balanceReply)
      if (url === 'https://nano-gpt.com/api/subscription/v1/usage') return respond(subscriptionReply)
      if (url.startsWith('https://nano-gpt.com/api/models/') && url.endsWith('/providers')) return respond(providersReply)
      return new Response('not found', { status: 404 })
    }
    return previousFetch(input as never, init as never)
  })
})
afterAll(() => {
  vi.stubGlobal('fetch', previousFetch)
})

let mounted: MountedOriginal | null = null
afterEach(() => {
  mounted?.destroy()
  mounted = null
  gate = Promise.resolve()
  requests = []
  balanceReply = null
  subscriptionReply = null
  providersReply = null
})

function parentState(initial: Record<string, unknown>) {
  const map = new SvelteMap<string, unknown>(Object.entries(initial))
  return {
    map,
    accessors(keys: string[], extra: Record<string, unknown> = {}) {
      const out: Record<string, unknown> = { ...extra }
      for (const key of keys) {
        Object.defineProperty(out, key, { enumerable: true, get: () => map.get(key), set: (v: unknown) => { map.set(key, v) } })
      }
      return out
    },
  }
}

async function mine(db: Record<string, any>) {
  const t = await createProjectView({ db: db as unknown as Database, now: NOW })
  const press = createProjectPress(t)
  // 이쪽 원격 서비스: HttpClient 자리에 같은 가짜 fetch 를 부르는 얇은 대역을 둔다.
  const http = { fetchNative: (url: string, init: { method?: string, headers?: Record<string, string> }) => fetch(url, { method: init.method, headers: init.headers }) } as unknown as HttpClient
  const nanoGPT = createNanoGPTRemote({ http, settings: { nanogptKey: '' } })
  registerUiGuiActions(press.registry, { logger: t.logger })
  registerUiModelActions(press.registry, {
    logger: t.logger,
    getDatabase: () => db as unknown as Database,
    remote: { horde: { getHordeModels: async () => [] }, nanoGPT },
  })
  return { t, press }
}

const usage = (used: number, remaining: number, percentUsed: number, resetAt: number) => ({ used, remaining, percentUsed, resetAt })

const RESET = Date.UTC(2026, 10, 30, 3, 4, 5)
const PERIOD_END = '2026-12-24T09:08:07.000Z'

describe('NanoGPTDashboard: 원본과 같다', () => {
  const cases: [string, { apiKey: string, balance: Reply, subscription: Reply }][] = [
    ['잔액만 있다', { apiKey: 'key-1', balance: { usd_balance: '12.3456789', nano_balance: '0.5', nanoDepositAddress: 'x' }, subscription: null }],
    ['잔액이 숫자가 아니다', { apiKey: 'key-1', balance: { usd_balance: 'abc', nano_balance: '0', nanoDepositAddress: 'x' }, subscription: null }],
    ['잔액 글이 없다', { apiKey: 'key-1', balance: {}, subscription: null }],
    ['구독만 있다(활성, 주간·일간·그림·갱신일)', { apiKey: 'key-1', balance: null, subscription: { active: true, state: 'active', graceUntil: null, cancelAtPeriodEnd: false, limits: { weeklyInputTokens: 1, dailyInputTokens: 1, dailyImages: 1 }, weeklyInputTokens: usage(1_500_000, 3_500_000, 0.3, RESET), dailyInputTokens: usage(75_000, 25_000, 0.75, RESET + 86_400_000), dailyImages: usage(9, 1, 0.9, RESET + 3_600_000), period: { currentPeriodEnd: PERIOD_END } } }],
    ['잔액과 구독 둘 다(구분선)', { apiKey: 'key-1', balance: { usd_balance: '0.0001', nano_balance: '0', nanoDepositAddress: 'x' }, subscription: { active: true, state: 'active', graceUntil: null, cancelAtPeriodEnd: false, limits: { weeklyInputTokens: null, dailyInputTokens: null, dailyImages: null }, weeklyInputTokens: usage(999, 1, 0.5, RESET), dailyInputTokens: null, dailyImages: null, period: { currentPeriodEnd: PERIOD_END } } }],
    ['막대 색 경계(0.59, 0.6, 0.79, 0.8, 1.5)와 resetAt 0', { apiKey: 'key-1', balance: null, subscription: { active: true, state: 'active', graceUntil: null, cancelAtPeriodEnd: false, limits: { weeklyInputTokens: 1, dailyInputTokens: 1, dailyImages: 1 }, weeklyInputTokens: usage(1000, 0, 0.59, 0), dailyInputTokens: usage(1, 2, 0.6, RESET), dailyImages: usage(2, 3, 0.8, RESET) } }],
    ['막대 색 0.79 와 1.5', { apiKey: 'key-1', balance: null, subscription: { active: true, state: 'active', graceUntil: null, cancelAtPeriodEnd: false, limits: { weeklyInputTokens: 1, dailyInputTokens: 1, dailyImages: null }, weeklyInputTokens: usage(10, 0, 0.79, RESET), dailyInputTokens: usage(1_000_000, 0, 1.5, RESET), dailyImages: null, period: { currentPeriodEnd: PERIOD_END } } }],
    ['유예(grace)와 유예 기한', { apiKey: 'key-1', balance: null, subscription: { active: true, state: 'grace', graceUntil: '2026-12-01T10:00:00.000Z', cancelAtPeriodEnd: false, limits: { weeklyInputTokens: null, dailyInputTokens: null, dailyImages: null }, weeklyInputTokens: null, dailyInputTokens: null, dailyImages: null, period: { currentPeriodEnd: PERIOD_END } } }],
    ['유예인데 기한이 없다', { apiKey: 'key-1', balance: null, subscription: { active: true, state: 'grace', graceUntil: null, cancelAtPeriodEnd: false, limits: { weeklyInputTokens: null, dailyInputTokens: null, dailyImages: null }, weeklyInputTokens: null, dailyInputTokens: null, dailyImages: null } }],
    ['비활성(inactive)', { apiKey: 'key-1', balance: null, subscription: { active: false, state: 'inactive', graceUntil: null, cancelAtPeriodEnd: false, limits: { weeklyInputTokens: null, dailyInputTokens: null, dailyImages: null }, weeklyInputTokens: null, dailyInputTokens: null, dailyImages: null, period: { currentPeriodEnd: PERIOD_END } } }],
    ['기간 끝에 취소', { apiKey: 'key-1', balance: null, subscription: { active: true, state: 'active', graceUntil: null, cancelAtPeriodEnd: true, limits: { weeklyInputTokens: null, dailyInputTokens: null, dailyImages: null }, weeklyInputTokens: null, dailyInputTokens: null, dailyImages: null, period: { currentPeriodEnd: PERIOD_END } } }],
    ['기간 끝에 취소인데 기간 정보가 없다', { apiKey: 'key-1', balance: null, subscription: { active: true, state: 'active', graceUntil: null, cancelAtPeriodEnd: true, limits: { weeklyInputTokens: null, dailyInputTokens: null, dailyImages: null }, weeklyInputTokens: null, dailyInputTokens: null, dailyImages: null } }],
    ['둘 다 받지 못했다(아무것도 그리지 않는다)', { apiKey: 'key-1', balance: null, subscription: null }],
    ['연결 실패(둘 다 null 과 같다)', { apiKey: 'key-1', balance: 'throw', subscription: 'throw' }],
    ['apiKey 가 비었다(그리지 않고 묻지도 않는다)', { apiKey: '', balance: { usd_balance: '1', nano_balance: '0', nanoDepositAddress: 'x' }, subscription: null }],
  ]
  for (const [name, c] of cases) {
    it(name, async () => {
      balanceReply = c.balance
      subscriptionReply = c.subscription
      const Original = await loadOriginalComponent('lib/UI/NanoGPTDashboard.svelte')
      const originalDb = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [] })
      mounted = await mountOriginal(Original, { apiKey: c.apiKey })
      const mineDb = JSON.parse(JSON.stringify(originalDb)) as Record<string, any>
      mineDb.nanogptSubscriptionState = ''
      const { t, press } = await mine(mineDb)
      const render = async () => (await NanoGPTDashboard({ apiKey: c.apiKey, instance: 'a' }, t.ctx)).html
      // 동작이 받아 오기 전에는 받는 중 모습이다(원본의 {#await} 대기)
      if (c.apiKey) {
        expect(await render()).toContain('Loading account info')
      }
      const requestsBefore = requests.length
      await press.run(NANOGPT_DASHBOARD_ACTION.load, { instance: 'a', apiKey: c.apiKey })
      expect(formatDiffs(diffMounted(mounted.host, await render()))).toBe('')
      expect(mineDb.nanogptSubscriptionState).toBe(originalDb.nanogptSubscriptionState)
      // 원본과 이쪽이 같은 주소를 같은 만큼 물었다(apiKey 가 없으면 둘 다 묻지 않는다)
      expect(requests.length - requestsBefore).toBe(c.apiKey ? 2 : 0)
      expect(requests.length).toBe(c.apiKey ? 4 : 0)
    })
  }

  it('받는 동안은 받는 중 모습이고, 응답이 오면 바뀐다(구독 상태가 DB 에 적힌다)', async () => {
    balanceReply = { usd_balance: '5', nano_balance: '0', nanoDepositAddress: 'x' }
    subscriptionReply = { active: true, state: 'active', graceUntil: null, cancelAtPeriodEnd: false, limits: { weeklyInputTokens: null, dailyInputTokens: null, dailyImages: null }, weeklyInputTokens: null, dailyInputTokens: null, dailyImages: null, period: { currentPeriodEnd: PERIOD_END } }
    let release!: () => void
    gate = new Promise<void>((resolve) => { release = resolve })
    const Original = await loadOriginalComponent('lib/UI/NanoGPTDashboard.svelte')
    const originalDb = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [] })
    mounted = await mountOriginal(Original, { apiKey: 'k' })
    const mineDb = JSON.parse(JSON.stringify(originalDb)) as Record<string, any>
    const { t, press } = await mine(mineDb)
    const render = async () => (await NanoGPTDashboard({ apiKey: 'k', instance: 'a' }, t.ctx)).html
    await press.run(NANOGPT_DASHBOARD_ACTION.load, { instance: 'a', apiKey: 'k' })
    expect(mounted.host.textContent).toContain('Loading account info')
    expect(formatDiffs(diffMounted(mounted.host, await render()))).toBe('')
    expect(originalDb.nanogptSubscriptionState).toBe('')
    expect(mineDb.nanogptSubscriptionState).toBe('')
    release()
    await mounted.settle()
    for (let i = 0; i < 10; i++) {
      await yieldTurn()
    }
    expect(formatDiffs(diffMounted(mounted.host, await render()))).toBe('')
    expect(originalDb.nanogptSubscriptionState).toBe('active')
    expect(mineDb.nanogptSubscriptionState).toBe('active')
  })

  it('구독 상태가 바뀌면 DB 도 따라 바뀐다(활성 → 비활성 → 못 받음). 원본 칸을 그때마다 새로 띄워 DB 를 견준다', async () => {
    const sub = (state: string) => ({ active: state !== 'inactive', state, graceUntil: null, cancelAtPeriodEnd: false, limits: { weeklyInputTokens: null, dailyInputTokens: null, dailyImages: null }, weeklyInputTokens: null, dailyInputTokens: null, dailyImages: null, period: { currentPeriodEnd: PERIOD_END } })
    balanceReply = { usd_balance: '5', nano_balance: '0', nanoDepositAddress: 'x' }
    const Original = await loadOriginalComponent('lib/UI/NanoGPTDashboard.svelte')
    const originalDb = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [] })
    const mineDb = JSON.parse(JSON.stringify(originalDb)) as Record<string, any>
    const { press } = await mine(mineDb)
    const seen: string[] = []
    for (const next of [sub('grace'), sub('active'), sub('inactive'), null]) {
      subscriptionReply = next
      const m = await mountOriginal(Original, { apiKey: 'k' })
      m.destroy()
      await press.run(NANOGPT_DASHBOARD_ACTION.load, { instance: 'a', apiKey: 'k' })
      expect(mineDb.nanogptSubscriptionState).toBe(originalDb.nanogptSubscriptionState)
      seen.push(mineDb.nanogptSubscriptionState)
    }
    expect(seen).toEqual(['grace', 'active', 'inactive', ''])
  })
})

describe('NanoGPTProviderPicker: 원본과 같다', () => {
  const provider = (name: string, extra: Record<string, unknown> = {}) => ({
    provider: name,
    pricing: { inputPer1kTokens: 0.0015, outputPer1kTokens: 0.006 },
    available: true,
    supportsPromptCaching: true,
    quantization: 'fp8',
    ...extra,
  })
  const comparison = (inPct: number, outPct: number, inDir: 'less' | 'more', outDir: 'less' | 'more') => ({
    platformVsOfficial: { inputDiscountPct: inPct, outputDiscountPct: outPct, inputDirection: inDir, outputDirection: outDir },
    hasUserDiscount: false,
  })
  const full = {
    canonicalId: 'm/x',
    displayName: 'X',
    supportsProviderSelection: true,
    defaultPrice: { inputPer1kTokens: 0.002, outputPer1kTokens: 0 },
    providers: [
      provider('alpha', { comparison: comparison(25.4, 3.2, 'less', 'more') }),
      provider('beta <b>', { quantization: 'unknown', supportsPromptCaching: false, pricing: { inputPer1kTokens: 0, outputPer1kTokens: 0, cacheReadInputPer1kTokens: 0.0005 }, comparison: comparison(0.4, -0.2, 'less', 'less') }),
      provider('gamma', { available: false }),
      provider('delta', { quantization: undefined, supportsPromptCaching: undefined, comparison: comparison(-12.6, 50, 'more', 'less') }),
    ],
    autoTps: 41.6,
    autoTtftMs: 1234,
    autoComparison: comparison(10.2, 0, 'less', 'more'),
  }
  const cases: [string, Reply, string][] = [
    ['공급자 목록(할인 표시, 값이 없는 칸, 가격 0, 사용 못 하는 공급자)', full, 'alpha'],
    ['Auto 가 고른 상태(value 가 빈 글)', full, ''],
    ['고른 공급자가 목록에 없다', full, 'zzz'],
    ['autoTps 가 없고 autoComparison 도 없다', { ...full, autoTps: undefined, autoComparison: undefined }, 'delta'],
    ['autoTps 는 있고 ttft 가 없다(0ms)', { ...full, autoTtftMs: undefined }, ''],
    ['ttft 가 1000ms 미만', { ...full, autoTtftMs: 640.4 }, ''],
    ['공급자 선택을 지원하지 않는다', { ...full, supportsProviderSelection: false }, ''],
    ['공급자가 없다', { ...full, providers: [] }, ''],
    ['받지 못했다(null)', null, ''],
    ['연결 실패', 'throw', ''],
  ]
  for (const [name, reply, value] of cases) {
    it(name, async () => {
      providersReply = reply
      const parent = parentState({ value })
      const Original = await loadOriginalComponent('lib/UI/NanoGPTProviderPicker.svelte')
      const originalDb = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [] })
      mounted = await mountOriginal(Original, parent.accessors(['value'], { apiKey: 'k', modelId: 'm/x y', value: undefined }))
      const { t, press } = await mine(JSON.parse(JSON.stringify(originalDb)))
      const render = async () => (await NanoGPTProviderPicker({ apiKey: 'k', modelId: 'm/x y', value, bind: { name: 'test/Parent.svelte#set' }, instance: 'a' }, t.ctx)).html
      // 받기 전: 원본의 대기(아무것도 그리지 않음)
      expect(await render()).not.toContain('<button')
      await press.run(NANOGPT_PROVIDER_PICKER_ACTION.load, { instance: 'a', apiKey: 'k', modelId: 'm/x y' })
      expect(formatDiffs(diffMounted(mounted.host, await render()))).toBe('')
      expect(requests).toEqual(['https://nano-gpt.com/api/models/m%2Fx%20y/providers', 'https://nano-gpt.com/api/models/m%2Fx%20y/providers'])
    })
  }

  it('apiKey 나 modelId 가 비면 묻지 않고 아무것도 그리지 않는다', async () => {
    providersReply = full
    for (const [apiKey, modelId] of [['', 'm'], ['k', ''], ['', '']]) {
      const Original = await loadOriginalComponent('lib/UI/NanoGPTProviderPicker.svelte')
      const originalDb = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [] })
      const m = await mountOriginal(Original, { apiKey, modelId, value: '' })
      const { t, press } = await mine(JSON.parse(JSON.stringify(originalDb)))
      await press.run(NANOGPT_PROVIDER_PICKER_ACTION.load, { instance: 'a', apiKey, modelId })
      const html = (await NanoGPTProviderPicker({ apiKey, modelId, value: '', instance: 'a' }, t.ctx)).html
      expect(formatDiffs(diffMounted(m.host, html))).toBe('')
      expect(requests).toEqual([])
      m.destroy()
    }
  })

  it('단추를 누르면 부모의 값이 그 공급자(Auto 는 빈 글)가 되고 그린 모습이 같다', async () => {
    providersReply = full
    const parent = parentState({ value: 'alpha' })
    const Original = await loadOriginalComponent('lib/UI/NanoGPTProviderPicker.svelte')
    const originalDb = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [] })
    mounted = await mountOriginal(Original, parent.accessors(['value'], { apiKey: 'k', modelId: 'mx', value: undefined }))
    const { t, press } = await mine(JSON.parse(JSON.stringify(originalDb)))
    let mineValue = 'alpha'
    press.registry.register({ name: 'test/Parent.svelte#set', run: ({ input }) => { mineValue = input as string } })
    const render = async () => (await NanoGPTProviderPicker({ apiKey: 'k', modelId: 'mx', value: mineValue, bind: { name: 'test/Parent.svelte#set' }, instance: 'a' }, t.ctx)).html
    await press.run(NANOGPT_PROVIDER_PICKER_ACTION.load, { instance: 'a', apiKey: 'k', modelId: 'mx' })
    const target = (text: string): PressTarget => (el) => el.tagName === 'BUTTON' && (el.querySelector('span')?.textContent ?? '').trim() === text
    for (const text of ['Auto', 'beta <b>', 'delta', 'alpha', 'Auto']) {
      pressOriginal(mounted, target(text))
      await mounted.settle()
      await pressProject(press, await render(), target(text))
      expect(mineValue).toBe(parent.map.get('value'))
      expect(formatDiffs(diffMounted(mounted.host, await render())), text).toBe('')
    }
    expect(mineValue).toBe('')
  })

  it('받는 동안은 아무것도 그리지 않고, 응답이 오면 목록이 나온다. 모델이 바뀌면 옛 응답은 버린다', async () => {
    providersReply = full
    let release!: () => void
    gate = new Promise<void>((resolve) => { release = resolve })
    const Original = await loadOriginalComponent('lib/UI/NanoGPTProviderPicker.svelte')
    const originalDb = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [] })
    mounted = await mountOriginal(Original, { apiKey: 'k', modelId: 'mx', value: '' })
    const { t, press } = await mine(JSON.parse(JSON.stringify(originalDb)))
    const render = async (modelId = 'mx') => (await NanoGPTProviderPicker({ apiKey: 'k', modelId, value: '', instance: 'a' }, t.ctx)).html
    await press.run(NANOGPT_PROVIDER_PICKER_ACTION.load, { instance: 'a', apiKey: 'k', modelId: 'mx' })
    expect(mounted.host.querySelector('button')).toBeNull()
    expect(formatDiffs(diffMounted(mounted.host, await render()))).toBe('')
    release()
    await mounted.settle()
    for (let i = 0; i < 10; i++) {
      await yieldTurn()
    }
    expect(formatDiffs(diffMounted(mounted.host, await render()))).toBe('')
    // 다른 모델로 바뀌면 그 모델로 받기 전까지는 아무것도 그리지 않는다(원본의 $derived 가 새 Promise 로 바뀌는 때의 대기)
    expect(await render('other')).not.toContain('<button')
  })
})
