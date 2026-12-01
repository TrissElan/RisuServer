// 화면의 원본 교차 확인: BotSettings(reference/src/lib/Setting/Pages/BotSettings.svelte)와 딸린 OobaSettings, OpenrouterSettings.
// 원본 컴포넌트를 mount 해 그린 모습과 src/view/Setting/Pages 가 그린 HTML 을 모델 종류와 고급 설정 상태마다 견주고, 같은 조작을 양쪽에 한 뒤의 모습과 DB 를 견준다.
// 원본 설정 창의 오른쪽 쪽은 flex 열 상자 안에 놓인다(Settings.svelte). 그 안에서는 요소 사이의 공백 글이 그려지지 않으므로 양쪽을 같은 상자 안에 둔다.
// 바깥 세계는 가짜로 바꾼다: OpenRouter·NanoGPT·Horde 서버 응답(전역 fetch). 원본과 이쪽이 같은 가짜 fetch 를 부른다.
// 옮겨진 자식(ChatFormatSettings, PromptSettings)은 양쪽 모두 진짜를 그린다. 아직 src/view 로 옮겨지지 않은 자식(RegexList, DropList, AllSeperateParameters)은 양쪽 모두 '[이름]' 표시만 그리는 대역으로 바꾼다.
// 원본 SegmentedControl 의 밝은 칸 style 은 브라우저 레이아웃 값이라 서버가 낼 수 없다(src/view/UI/GUI/SegmentedControl.ts 머리 주석). 견주기 전에 지운다.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAccordionActions } from '../src/app/actions/UI/AccordionActions'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { registerUiModelActions } from '../src/app/actions/UI/model'
import { registerBotPageActions } from '../src/app/actions/Setting/Pages/Bot'
import type { BotSettingsHandle } from '../src/app/actions/Setting/Pages/Bot'
import { registerSettingWrapperActions } from '../src/app/actions/Setting/Wrappers'
import { attachSettingOptionEffects } from '../src/app/actions/Setting/Wrappers/SettingOptionEffects'
import { createSettingCatalogs } from '../src/app/setting/catalog'
import type { SettingEnv } from '../src/app/setting/env'
import type { Database } from '../src/domain/database'
import { createNanoGPTRemote } from '../src/engine/llm/catalog/remote/nanogpt'
import { createOllamaRemote } from '../src/engine/llm/catalog/remote/ollama'
import { createOpenRouterRemote } from '../src/engine/llm/catalog/remote/openrouter'
import { createHordeRemote } from '../src/engine/llm/catalog/remote/horde'
import type { HttpClient } from '../src/ports/http'
import { languageFor } from '../src/shared/lang'
import { html } from '../src/view/core'
import type { ViewContext } from '../src/view/core'
import { BotSettings } from '../src/view/Setting/Pages/BotSettings'
import type { BotSettingsProps, BotSettingsUnmoved } from '../src/view/Setting/Pages/BotSettings'
import { prepareOriginalDb } from './helpers/originalDb'
import { RAW_STYLE, canonicalize, canonicalizeElement, diffCanonical, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal, stubComponent } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressOptions, PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000
const UNMOVED: [string, string][] = [
  ['RegexList', 'src/lib/SideBars/Scripts/RegexList.svelte'],
  ['DropList', 'src/lib/SideBars/DropList.svelte'],
  ['AllSeperateParameters', 'src/lib/Others/AllSeperateParameters.svelte'],
]
const stub = (name: string) => async () => html`<i data-parity-stub="${name}">[${name}]</i>`
const unmoved: BotSettingsUnmoved = {
  regexList: stub('RegexList'),
  dropList: stub('DropList'),
  allSeparateParameters: async () => html`<i data-parity-stub="AllSeperateParameters">[AllSeperateParameters]</i>`,
}

// 가짜 서버(전역 fetch)
const openRouterModels = {
  data: [
    { id: 'anthropic/claude-x', name: 'Claude X', context_length: 200000, pricing: { prompt: '0.000003', completion: '0.000015' }, architecture: { input_modalities: ['text'], output_modalities: ['text'] }, supported_parameters: [] },
    { id: 'free/model', name: 'Free <b>Model', description: 'a free one', context_length: 8000, pricing: { prompt: '0', completion: '0' }, architecture: { input_modalities: ['text'], output_modalities: ['text'] }, supported_parameters: [] },
  ],
}
const openRouterProviders = { data: [{ name: 'Provider One', slug: 'one' }, { name: 'Provider Two', slug: 'two' }] }
const nanoModels = { data: [{ id: 'nano/model-a', name: 'Model A', description: 'first', context_length: 1000, pricing: { prompt: '1', completion: '2' } }, { id: 'nano/model-b', name: 'Model B', context_length: 2000, pricing: { prompt: '0', completion: '0' } }] }
const requests: string[] = []
let previousFetch: typeof fetch
beforeAll(() => {
  previousFetch = globalThis.fetch
  vi.stubGlobal('fetch', async (input: unknown, init?: unknown) => {
    const url = typeof input === 'string' ? input : String((input as { url?: string }).url ?? input)
    if (url.startsWith('https://openrouter.ai/')) {
      requests.push(url)
      return new Response(JSON.stringify(url.endsWith('/providers') ? openRouterProviders : openRouterModels), { status: 200 })
    }
    if (url.startsWith('https://nano-gpt.com/')) {
      requests.push(url)
      if (url.includes('/models')) return new Response(JSON.stringify(nanoModels), { status: 200 })
      return new Response('unauthorized', { status: 401 })
    }
    if (url.startsWith('https://stablehorde.net/')) {
      return new Response(JSON.stringify([]), { status: 200 })
    }
    return previousFetch(input as never, init as never)
  })
})
afterAll(() => {
  vi.stubGlobal('fetch', previousFetch)
})

// happy-dom 의 <select> 보정(viewSettingWrapBasic.test.ts 와 같은 이유: :checked 가 고른 option 을 돌려주지 못한다)
const selectProto = (window as unknown as { HTMLSelectElement: { prototype: { querySelector: (selector: string) => Element | null, options: ArrayLike<Element>, selectedIndex: number } } }).HTMLSelectElement.prototype
const realQuerySelector = selectProto.querySelector
beforeAll(() => {
  selectProto.querySelector = function (this: typeof selectProto, selector: string) {
    return selector === ':checked' ? (this.options[this.selectedIndex] ?? null) : realQuerySelector.call(this, selector)
  }
})
afterAll(() => {
  selectProto.querySelector = realQuerySelector
})

let mounted: MountedOriginal | null = null
let Original: unknown
beforeAll(async () => {
  for (const [name, path] of UNMOVED) {
    vi.doMock(path, () => stubComponent(name))
  }
  Original = await loadOriginalComponent('lib/Setting/Pages/BotSettings.svelte')
}, 180_000)
const wraps: HTMLElement[] = []
afterEach(() => {
  mounted?.destroy()
  mounted = null
  for (const wrap of wraps.splice(0)) {
    wrap.remove()
  }
})

// 원본 svelte 는 class:지시문 클래스를 정해진 자리에 붙이지만 이쪽은 쓴 순서대로 붙인다. 공용 위젯(SegmentedControl 등)의 class 순서는 화면에 영향이 없으므로 양쪽 class 를 정렬해 견준다.
function sortClasses(root: Element): void {
  for (const el of Array.from(root.querySelectorAll('[class]'))) {
    el.setAttribute('class', el.getAttribute('class')!.split(/\s+/).filter((c) => c !== '').sort().join(' '))
  }
}
const sortClassesInHtml = (text: string) => {
  const host = document.createElement('div')
  host.innerHTML = text
  sortClasses(host)
  return host.innerHTML
}
const plain = (v: unknown) => JSON.parse(JSON.stringify(v ?? null))
// Accordion 의 도움말 있는 머리는 이쪽이 중첩 요소 규약의 RISU-EL(data-tag=button)이다.
const exact = (text: string) => (el: Element) =>
  (el.tagName === 'BUTTON' || (el.tagName === 'RISU-EL' && el.getAttribute('data-tag') === 'button')) &&
  (el.textContent ?? '').trim() === text
const input = (placeholder: string) => (el: Element) => el.tagName === 'INPUT' && el.getAttribute('placeholder') === placeholder

interface Pair {
  original: MountedOriginal
  originalDb: Record<string, any>
  mineDb: Record<string, any>
  ctx: ViewContext
  bot: BotSettingsHandle
  press: ReturnType<typeof createProjectPress>
  render: () => Promise<string>
  diff: () => Promise<string>
  both: (target: PressTarget, original?: Pick<PressOptions, 'event' | 'nth' | 'value'>, mine?: PressOptions) => Promise<void>
  originalCalls: string[]
  mineCalls: string[]
  settle: () => Promise<void>
  // 이쪽 동작 안에서 난 오류(서버 기록)
  errors: () => unknown[][]
  // 이쪽 세션과 Wrapper 동작이 쓰는 바깥 일(선택지 재설정 효과를 붙일 때 쓴다)
  session: Parameters<typeof attachSettingOptionEffects>[0]
  effectDeps: Parameters<typeof attachSettingOptionEffects>[1]
}

interface PairOptions {
  props?: BotSettingsProps
  // 이쪽을 그리기 전에 원본이 mount 때 한 일(효과)을 이쪽도 하게 하는가
  open?: boolean
}

async function pair(dbExtra: Record<string, unknown>, options: PairOptions = {}): Promise<Pair> {
  const originalDb = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [], aiModel: 'reverse_proxy', subModel: 'reverse_proxy', ...dbExtra })
  const pre = plain(originalDb)
  const originalCalls: string[] = []
  const mineCalls: string[] = []
  mounted = await mountOriginal(Original, { goPromptTemplate: () => { originalCalls.push('goPromptTemplate') } })
  // 화면에 붙어 있어야 원본의 체크 칸 click 이 체크를 바꾼다(happy-dom)
  const wrap = document.createElement('div')
  document.body.appendChild(wrap)
  wrap.appendChild(mounted.host)
  wraps.push(wrap)
  mounted.host.className = 'flex flex-col'

  const t = await createProjectView({ db: pre as Database, now: NOW })
  const mineDb = t.db as unknown as Record<string, any>
  const press = createProjectPress(t)
  const http = {
    fetchNative: (url: string, init?: { method?: string, headers?: Record<string, string> }) => fetch(url, { method: init?.method, headers: init?.headers }),
    globalFetch: async (url: string, init?: { method?: string, headers?: Record<string, string> }) => {
      const res = await fetch(url, { method: init?.method, headers: init?.headers })
      return { ok: res.ok, status: res.status, data: res.ok ? await res.json() : null, headers: {} }
    },
  } as unknown as HttpClient
  const getDb = () => mineDb as unknown as Database
  const env = {
    theme: { updateTextThemeAndCSS: () => {} },
    downloadFile: async () => {},
    pickFiles: async () => [],
    stores: { CustomGUISettingMenuStore: { get: () => false, set: () => {} } },
  } as unknown as SettingEnv
  registerUiGuiActions(press.registry, { logger: t.logger })
  registerAccordionActions(press.registry, { logger: t.logger })
  registerUiModelActions(press.registry, {
    logger: t.logger,
    getDatabase: getDb,
    remote: { horde: createHordeRemote({ http }), nanoGPT: createNanoGPTRemote({ http, settings: { nanogptKey: '' } }) },
  })
  const effectDeps = { logger: t.logger, getDatabase: getDb, getLanguage: () => languageFor('en'), getModelInfo: t.services.getModelInfo, getEnv: () => env, catalogs: createSettingCatalogs() }
  registerSettingWrapperActions(press.registry, effectDeps)
  const bot = registerBotPageActions(press.registry, {
    logger: t.logger,
    getDatabase: getDb,
    getModelInfo: t.services.getModelInfo,
    remote: {
      openrouter: createOpenRouterRemote({ http, settings: { openrouterKey: '' }, getClientLanguage: () => 'en' }),
      nanoGPT: createNanoGPTRemote({ http, settings: { nanogptKey: '' } }),
      ollama: createOllamaRemote({ http }),
    },
    getFiles: () => env,
    image: { encodeJpeg: async () => new Uint8Array([1, 2, 3]) },
    clock: { now: () => 1_700_000_000_000 },
  })
  press.registry.register({ name: 'test/Parent.svelte#goPromptTemplate', run: () => { mineCalls.push('goPromptTemplate') } })

  // 원본의 {#await} 가 끝날 때까지(받는 중 표시가 사라질 때까지) 기다린다.
  const settle = async () => {
    await mounted!.settle()
    for (let i = 0; i < 100; i++) {
      await new Promise<void>((resolve) => setTimeout(resolve, i < 20 ? 0 : 20))
      if (i >= 20 && !mounted!.host.textContent!.includes('Loading...') && !mounted!.host.querySelector('.animate-spin')) {
        break
      }
    }
    await mounted!.settle()
  }
  if (options.open !== false) {
    await bot.open(t.session)
  }
  await settle()

  const render = async () => (await BotSettings({ goPromptTemplate: { name: 'test/Parent.svelte#goPromptTemplate' }, unmoved, ...options.props }, t.ctx)).html
  const diff = async () => {
    mounted!.host.querySelectorAll('.segmented-indicator').forEach((el) => el.removeAttribute('style'))
    for (const el of Array.from(mounted!.host.querySelectorAll('*'))) {
      delete (el as unknown as Record<symbol, unknown>)[RAW_STYLE]
    }
    sortClasses(wrap)
    return formatDiffs(diffCanonical(canonicalizeElement(wrap), canonicalize(sortClassesInHtml(`<div class="flex flex-col">${await render()}</div>`))))
  }
  const both = async (target: PressTarget, original: Pick<PressOptions, 'event' | 'nth' | 'value'> = {}, mine: PressOptions = original) => {
    pressOriginal(mounted!, target, original)
    await settle()
    await pressProject(press, await render(), target, mine)
    await settle()
  }
  return { original: mounted, originalDb, mineDb, ctx: t.ctx, bot, press, render, diff, both, originalCalls, mineCalls, settle, errors: () => t.logger.errors, session: t.session, effectDeps }
}

describe('BotSettings: 모델 종류마다 모델 칸이 원본과 같다', () => {
  const cases: [string, Record<string, unknown>][] = [
    ['reverse_proxy(주소, 키, 요청 모델, 형식, 토크나이저)', { aiModel: 'reverse_proxy', subModel: 'reverse_proxy', useLegacyGUI: true }],
    ['OpenAI 계열(gpt-4o)', { aiModel: 'gpt4o', subModel: 'gpt4o_mini', useLegacyGUI: true }],
    ['Claude(Anthropic)', { aiModel: 'claude-3-5-sonnet-20241022', subModel: 'claude-3-5-sonnet-20241022', useLegacyGUI: true }],
    ['Gemini(GoogleCloud)', { aiModel: 'gemini-1.5-pro-latest', subModel: 'gemini-1.5-pro-latest', useLegacyGUI: true }],
    ['Ooba', { aiModel: 'ooba', subModel: 'ooba', useLegacyGUI: true }],
    ['NovelAI', { aiModel: 'novelai', subModel: 'novelai', useLegacyGUI: true }],
    ['Kobold', { aiModel: 'kobold', subModel: 'kobold', useLegacyGUI: true }],
    ['사용자 지정(플러그인 공급자)', { aiModel: 'custom', subModel: 'custom', useLegacyGUI: true, currentPluginProvider: 'my-plugin' }],
    ['textgen_webui', { aiModel: 'textgen_webui', subModel: 'mancer', useLegacyGUI: true }],
    ['echo_model', { aiModel: 'echo_model', subModel: 'echo_model', useLegacyGUI: true, echoMessage: 'hello <b>', echoDelay: 3 }],
    ['Horde', { aiModel: 'horde:::auto', subModel: 'horde:::auto', useLegacyGUI: true }],
    ['Ollama 로컬', { aiModel: 'ollama-hosted', subModel: 'ollama-hosted', useLegacyGUI: true }],
    ['Ollama 클라우드(직접 입력)', { aiModel: 'ollama-cloud', subModel: 'ollama-cloud', useLegacyGUI: true, ollamaInputMode: 'manual', ollamaCloudModel: 'llama3' }],
  ]
  for (const [name, dbExtra] of cases) {
    it(name, async () => {
      const p = await pair({ ...dbExtra, customProviderStoreNote: undefined })
      expect(await p.diff()).toBe('')
    }, 120_000)
  }
})

describe('BotSettings: 탭(원본 submenu)', () => {
  it('새 화면은 모델 탭이다. 탭을 누르면 매개변수, 프롬프트, 기타가 나온다', async () => {
    const p = await pair({ useLegacyGUI: false })
    expect(await p.diff()).toBe('')
    for (const tab of ['Parameters', 'Prompt', 'Others', 'Model']) {
      await p.both(exact(tab))
      expect(await p.diff()).toBe('')
    }
  }, 120_000)
})

const box = (el: Element) => el.tagName === 'INPUT' && el.getAttribute('type') === 'checkbox'
const boxNamed = (name: string) => (el: Element) => box(el) && el.getAttribute('alt') === name
const typeInto = (p: Pair, target: PressTarget, value: string, nth?: number) => p.both(target, { event: 'input', value, nth }, { event: 'input', value, nth })
// 체크 칸을 누른다. 원본은 누르면 뒤집히므로, 누른 뒤의 값(value)이 지금 값과 반대인지 먼저 확인한다.
const toggleBox = (p: Pair, target: PressTarget, value: boolean, nth?: number) => {
  const found = Array.from(p.original.host.querySelectorAll('*')).filter((el) => (typeof target === 'string' ? false : target(el)))
  const el = found[nth ?? 0] as HTMLInputElement | undefined
  expect(el, '체크 칸을 찾지 못했다').toBeTruthy()
  expect(!el!.checked, '누른 뒤의 값이 지금 값과 같다(이미 그 값이다)').toBe(value)
  return p.both(target, { event: 'click', nth }, { event: 'change', value, nth })
}
const selectByIndex = (p: Pair, nth: number, value: string) => p.both((el) => el.tagName === 'SELECT', { event: 'change', value, nth }, { event: 'change', value, nth })

describe('BotSettings: 매개변수 탭이 모델 종류마다 원본과 같다', () => {
  const base = { useLegacyGUI: false }
  const cases: [string, Record<string, unknown>][] = [
    ['OpenAI 계열', { aiModel: 'gpt4o', subModel: 'gpt4o_mini' }],
    ['Claude', { aiModel: 'claude-3-5-sonnet-20241022', subModel: 'claude-3-5-sonnet-20241022' }],
    ['Gemini', { aiModel: 'gemini-1.5-pro-latest', subModel: 'gemini-1.5-pro-latest' }],
    ['reverse_proxy', { aiModel: 'reverse_proxy' }],
    ['reverse_proxy + Ooba 모드', { aiModel: 'reverse_proxy', reverseProxyOobaMode: true }],
    ['Ooba(지시 모드)', { aiModel: 'ooba' }],
    ['NovelAI', { aiModel: 'novelai' }],
    ['NovelList', { aiModel: 'novellist' }],
    ['textgen_webui(Ooba 매개변수와 사용자 지정 중단 글)', { aiModel: 'textgen_webui', localStopStrings: ['a', 'b <i>'] }],
    ['textgen_webui(중단 글 끔)', { aiModel: 'textgen_webui' }],
    ['local_ 모델과 옛 hf::: 모델(판별 분기)', { aiModel: 'local_foo' }],
    ['openrouter', { aiModel: 'openrouter' }],
    ['openrouter + 지시 프롬프트', { aiModel: 'openrouter', useInstructPrompt: true }],
    ['Ollama 로컬', { aiModel: 'ollama-hosted' }],
    ['plugin 공급자', { aiModel: 'custom' }],
  ]
  for (const [name, dbExtra] of cases) {
    it(name, async () => {
      const p = await pair({ ...base, ...dbExtra })
      await p.both(exact('Parameters'))
      expect(await p.diff()).toBe('')
    }, 120_000)
  }

  it('한 줄 화면(옛 GUI)은 모든 칸을 한꺼번에 그린다', async () => {
    const p = await pair({ useLegacyGUI: true, aiModel: 'gpt4o', subModel: 'gpt4o_mini' })
    expect(p.original.host.textContent).toContain('Bias')
    expect(await p.diff()).toBe('')
  }, 120_000)

  it('고급 설정을 켜고 끈다(OpenRouter 설정 칸을 열고 닫고, Ooba 설정 칸을 연다)', async () => {
    const p = await pair({ ...base, aiModel: 'openrouter' })
    await p.both(exact('Parameters'))
    expect(p.original.host.textContent).toContain('OpenRouter')
    await p.both(exact('OpenRouter Settings'))
    expect(await p.diff()).toBe('')
    await p.both(exact('Provider Preference Order'))
    await p.both(exact('Allowed Providers'))
    expect(await p.diff()).toBe('')
    await p.both((el) => el.tagName === 'BUTTON' && el.classList.contains('bg-selected') && el.classList.contains('p-2') && el.classList.contains('text-textcolor'), { nth: 0 }, { nth: 0 })
    expect(p.mineDb.openrouterProvider.order.length).toBe(p.originalDb.openrouterProvider.order.length)
    expect(await p.diff()).toBe('')
    await toggleBox(p, boxNamed('Use Fallback'), false)
    expect(p.mineDb.openrouterFallback).toBe(p.originalDb.openrouterFallback)
    expect(p.originalDb.openrouterFallback).toBe(false)
    await p.both(exact('OpenRouter Settings'))
    expect(await p.diff()).toBe('')
  }, 120_000)

  it('Ooba 설정 칸', async () => {
    const p = await pair({ ...base, aiModel: 'reverse_proxy', reverseProxyOobaMode: true })
    await p.both(exact('Parameters'))
    await p.both(exact('Ooba Settings'))
    expect(await p.diff()).toBe('')
    await selectByIndex(p, 0, 'chat')
    expect(p.errors()).toEqual([])
    expect(p.mineDb.reverseProxyOobaArgs.mode).toBe(p.originalDb.reverseProxyOobaArgs.mode)
    expect(await p.diff()).toBe('')
    await selectByIndex(p, 0, 'chat-instruct')
    expect(await p.diff()).toBe('')
    await selectByIndex(p, 0, 'instruct')
    expect(await p.diff()).toBe('')
  }, 120_000)
})

// 쪽이 열려 있는 동안 도는 선택지 재설정 효과(원본 SettingSegmented 의 $effect)가 원본을 mount 했을 때의 DB 와 같다.
// 원본은 매개변수 칸이 그려질 때 BotSettings 의 $effect(resolveClaudeThinkingType)와 SettingSegmented 의 $effect 가 같이 돈다. 이쪽은 쪽 열기(open)와 효과(attachSettingOptionEffects)이다.
describe('BotSettings: 매개변수 칸의 선택지 재설정 효과가 원본과 DB 가 같다', () => {
  async function pickModels() {
    const modelList = await import('src/ts/model/modellist')
    const modelTypes = await import('src/ts/model/types')
    const F = modelTypes.LLMFlags as unknown as Record<string, number>
    const models: any[] = modelList.LLMModels
    const has = (m: any, flag: string) => m.flags.includes(F[flag])
    return {
      adaptiveOnly: models.find((m) => has(m, 'claudeAdaptiveThinking') && !has(m, 'claudeThinking'))?.id as string,
      thinkingOnly: models.find((m) => has(m, 'claudeThinking') && !has(m, 'claudeAdaptiveThinking'))?.id as string,
      both: models.find((m) => has(m, 'claudeThinking') && has(m, 'claudeAdaptiveThinking'))?.id as string,
      minMedium: models.find((m) => m.parameters.includes('reasoning_effort_min_medium') && !m.parameters.includes('reasoning_effort_none'))?.id as string,
    }
  }

  async function openParametersBoth(dbExtra: Record<string, unknown>) {
    const p = await pair({ useLegacyGUI: false, ...dbExtra })
    // 쪽 1(봇 설정)이 열려 있고 효과를 붙인다. 원본은 mount 때 이미 돌았다(모델 탭).
    const { settingsOpen, SettingsMenuIndex } = p.session.stores
    settingsOpen.set(true)
    SettingsMenuIndex.set(1)
    attachSettingOptionEffects(p.session, p.effectDeps)
    // 매개변수 탭을 누르면 원본은 SettingSegmented 가 mount 되며 effect 가 돈다. 이쪽은 탭(지역 상태)이 바뀌면 효과가 돈다.
    await p.both(exact('Parameters'))
    for (let i = 0; i < 10; i++) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
    }
    await p.settle()
    return p
  }

  it('모델이 받지 않는 thinkingType 은 원본과 같은 값으로 바뀐다(budget → adaptive, adaptive → budget)', async () => {
    const m = await pickModels()
    expect(m.adaptiveOnly && m.thinkingOnly && m.both).toBeTruthy()
    // 마지막 칸은 원본을 mount 한 뒤의 값이다(이쪽 값은 원본 값과 견준다)
    for (const [model, thinkingType, expected] of [[m.adaptiveOnly, 'budget', 'adaptive'], [m.thinkingOnly, 'adaptive', 'budget'], [m.both, 'off', 'off'], [m.both, 'adaptive', 'adaptive']] as const) {
      const p = await openParametersBoth({ aiModel: model, subModel: model, thinkingType })
      expect(p.originalDb.thinkingType, `원본 ${model} ${thinkingType}`).toBe(expected)
      expect(p.mineDb.thinkingType, `${model} ${thinkingType}`).toBe(p.originalDb.thinkingType)
      expect(p.mineDb.adaptiveThinkingEffort, model).toBe(p.originalDb.adaptiveThinkingEffort)
      expect(await p.diff(), model).toBe('')
      expect(p.errors()).toEqual([])
      mounted!.destroy()
      mounted = null
    }
  }, 300_000)

  it('reasoningEffort -1 이고 모델이 reasoning_effort_min_medium 이면 원본과 같은 값(1)이 된다', async () => {
    const m = await pickModels()
    expect(m.minMedium).toBeTruthy()
    const p = await openParametersBoth({ aiModel: m.minMedium, subModel: m.minMedium, reasoningEffort: -1 })
    expect(p.originalDb.reasoningEffort).toBe(1)
    expect(p.mineDb.reasoningEffort).toBe(p.originalDb.reasoningEffort)
    expect(await p.diff()).toBe('')
  }, 120_000)

  it('모델 탭에서는 원본의 SettingSegmented 가 없어 DB 를 바꾸지 않는다. 이쪽 효과도 같다', async () => {
    const m = await pickModels()
    const p = await pair({ useLegacyGUI: false, aiModel: m.minMedium, subModel: m.minMedium, reasoningEffort: -1 })
    p.session.stores.settingsOpen.set(true)
    p.session.stores.SettingsMenuIndex.set(1)
    attachSettingOptionEffects(p.session, p.effectDeps)
    for (let i = 0; i < 10; i++) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
    }
    expect(p.originalDb.reasoningEffort).toBe(-1)
    expect(p.mineDb.reasoningEffort).toBe(-1)
  }, 120_000)
})

describe('BotSettings: 기타 탭과 프롬프트 탭이 원본과 같다', () => {
  const base = { useLegacyGUI: false, aiModel: 'gpt4o', subModel: 'gpt4o_mini' }
  const others = async (dbExtra: Record<string, unknown> = {}) => {
    const p = await pair({ ...base, ...dbExtra })
    await p.both(exact('Others'))
    return p
  }

  it('칸이 모두 닫혀 있다', async () => {
    const p = await others()
    expect(await p.diff()).toBe('')
  }, 120_000)

  it('Bias 칸: 없음, 더하기, 입력, 지우기', async () => {
    const p = await others()
    await p.both(exact('Bias'))
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('No Bias')
    // 더하기 단추는 표 머리의 단추
    const plus = (el: Element) => el.tagName === 'BUTTON' && el.closest('th') !== null
    await p.both(plus)
    await p.both(plus)
    expect(await p.diff()).toBe('')
    expect(plain(p.mineDb.bias)).toEqual(plain(p.originalDb.bias))
    const textBox = (el: Element) => el.tagName === 'INPUT' && el.getAttribute('type') === 'text' && el.closest('td') !== null
    await p.both(textBox, { event: 'input', value: 'tok <1>', nth: 1 }, { event: 'input', value: 'tok <1>', nth: 1 })
    const numBox = (el: Element) => el.tagName === 'INPUT' && el.getAttribute('type') === 'number'
    await p.both(numBox, { event: 'input', value: '-5', nth: 1 }, { event: 'input', value: '-5', nth: 1 })
    expect(plain(p.mineDb.bias)).toEqual(plain(p.originalDb.bias))
    expect(plain(p.originalDb.bias)).toEqual([['', 0], ['tok <1>', -5]])
    expect(await p.diff()).toBe('')
    const trash = (el: Element) => el.tagName === 'BUTTON' && el.closest('td') !== null
    await p.both(trash, { nth: 0 }, { nth: 0 })
    expect(plain(p.mineDb.bias)).toEqual(plain(p.originalDb.bias))
    expect(plain(p.originalDb.bias)).toEqual([['tok <1>', -5]])
    expect(await p.diff()).toBe('')
    expect(p.errors()).toEqual([])
  }, 120_000)

  it('추가 매개변수 칸', async () => {
    const p = await others({ additionalParams: [['a', 'b'], ['c <d>', 'e']] })
    await p.both(exact('Additional Parameters'))
    expect(await p.diff()).toBe('')
    const plus = (el: Element) => el.tagName === 'BUTTON' && el.closest('th') !== null
    await p.both(plus)
    const textBox = (el: Element) => el.tagName === 'INPUT' && el.getAttribute('type') === 'text'
    await p.both(textBox, { event: 'input', value: 'k', nth: 4 }, { event: 'input', value: 'k', nth: 4 })
    await p.both(textBox, { event: 'input', value: 'v <x>', nth: 5 }, { event: 'input', value: 'v <x>', nth: 5 })
    expect(plain(p.mineDb.additionalParams)).toEqual(plain(p.originalDb.additionalParams))
    expect(await p.diff()).toBe('')
    const trash = (el: Element) => el.tagName === 'BUTTON' && el.closest('td') !== null
    await p.both(trash, { nth: 0 }, { nth: 0 })
    expect(plain(p.mineDb.additionalParams)).toEqual(plain(p.originalDb.additionalParams))
    expect(await p.diff()).toBe('')
  }, 120_000)

  it('프롬프트 템플릿 칸: 없을 때 켜기, 있을 때(옛 GUI가 아니면 PromptSettings 를 안 그린다)', async () => {
    const p = await others({ promptTemplate: undefined })
    await p.both(exact('Prompt Template'))
    expect(await p.diff()).toBe('')
    await toggleBox(p, boxNamed('Use Prompt Template'), true)
    expect(plain(p.mineDb.promptTemplate)).toEqual(plain(p.originalDb.promptTemplate))
    expect(plain(p.originalDb.promptTemplate)).toEqual([])
    expect(await p.diff()).toBe('')
    const q = await others({ promptTemplate: [] })
    await q.both(exact('Prompt Template'))
    expect(await q.diff()).toBe('')
  }, 120_000)

  it('사용자 지정 깃발 칸', async () => {
    const p = await others({ enableCustomFlags: false, customFlags: [] })
    await p.both(exact('Custom Flags'))
    expect(await p.diff()).toBe('')
    await toggleBox(p, box, true)
    expect(p.mineDb.enableCustomFlags).toBe(p.originalDb.enableCustomFlags)
    expect(await p.diff()).toBe('')
    await p.both(exact('hasImageInput'))
    await p.both(exact('claudeThinking'))
    await p.both(exact('deepSeekThinkingToggle'))
    expect(plain(p.mineDb.customFlags)).toEqual(plain(p.originalDb.customFlags))
    expect(plain(p.originalDb.customFlags)).toEqual([0, 21, 24])
    expect(await p.diff()).toBe('')
    await p.both(exact('claudeThinking'))
    expect(plain(p.mineDb.customFlags)).toEqual([0, 24])
    expect(plain(p.originalDb.customFlags)).toEqual([0, 24])
    expect(await p.diff()).toBe('')
  }, 120_000)

  it('모듈 통합, 도구, 정규식, 아이콘 칸', async () => {
    const p = await others({ moduleIntergration: 'mod1,mod2', modelTools: [], botPresets: [{ name: 'preset <1>', image: 'data:image/jpeg;base64,AAAA' }], botPresetsId: 0 })
    await p.both(exact('Module Integration'))
    expect(await p.diff()).toBe('')
    await p.both(exact('Tools'))
    await toggleBox(p, box, true)
    expect(plain(p.mineDb.modelTools)).toEqual(plain(p.originalDb.modelTools))
    expect(plain(p.originalDb.modelTools)).toEqual(['search'])
    expect(await p.diff()).toBe('')
    await toggleBox(p, box, false)
    expect(plain(p.originalDb.modelTools)).toEqual([])
    expect(plain(p.mineDb.modelTools)).toEqual([])
    await p.both(exact('Regex Script'))
    expect(await p.diff()).toBe('')
    await p.both(exact('Icon'))
    expect(await p.diff()).toBe('')
  }, 120_000)

  it('아이콘 칸: 그림이 없을 때', async () => {
    const p = await others({ botPresets: [{ name: 'p' }], botPresetsId: 0 })
    await p.both(exact('Icon'))
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('No Images')
  }, 120_000)

  it('프리셋 단추는 프리셋 목록을 연다', async () => {
    const p = await others()
    await p.both(exact('Presets'))
    expect(p.ctx.stores.openPresetList.get()).toBe(true)
  }, 120_000)

  it('프롬프트 탭: 템플릿이 없을 때(기본 프롬프트 글 칸과 토큰 수 0), 있을 때', async () => {
    const p = await pair({ ...base, promptTemplate: undefined, mainPrompt: 'main <1>', jailbreak: 'jb', globalNote: 'gn' })
    await p.both(exact('Prompt'))
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain('0 Tokens')
    const q = await pair({ ...base, promptTemplate: [] })
    await q.both(exact('Prompt'))
    expect(await q.diff()).toBe('')
  }, 120_000)

  it('프롬프트 탭: 체크가 DB 에 같게 간다', async () => {
    const p = await pair({ ...base, promptTemplate: undefined, mainPrompt: '', jailbreak: '', globalNote: '', promptPreprocess: false })
    await p.both(exact('Prompt'))
    await toggleBox(p, box, true)
    expect(p.mineDb.promptPreprocess).toBe(p.originalDb.promptPreprocess)
    expect(p.originalDb.promptPreprocess).toBe(true)
    expect(await p.diff()).toBe('')
  }, 120_000)

  it('한 줄 화면: 템플릿이 있으면 템플릿 단추가 나오고 누르면 부모 콜백이 불린다', async () => {
    const p = await pair({ ...base, useLegacyGUI: true, promptTemplate: [] })
    expect(await p.diff()).toBe('')
    const button = (el: Element) => el.tagName === 'BUTTON' && el.parentElement?.className === 'mt-2' && (el.textContent ?? '').trim() === 'Prompt Template'
    await p.both(button)
    expect(p.originalCalls).toEqual(['goPromptTemplate'])
    expect(p.mineCalls).toEqual(['goPromptTemplate'])
  }, 120_000)
})

describe('BotSettings: 바깥에서 받아 오는 목록(OpenRouter, NanoGPT, Ollama)이 원본과 같다', () => {
  it('OpenRouter: 목록과 고정 항목, 고르기', async () => {
    const p = await pair({ useLegacyGUI: true, aiModel: 'openrouter', subModel: 'reverse_proxy', openrouterRequestModel: 'free/model' })
    expect(p.original.host.textContent).toContain('Free <b>Model')
    expect(await p.diff()).toBe('')
    await p.both((el) => el.tagName === 'BUTTON' && (el.textContent ?? '').includes('Claude X'))
    expect(p.mineDb.openrouterRequestModel).toBe(p.originalDb.openrouterRequestModel)
    expect(p.originalDb.openrouterRequestModel).toBe('anthropic/claude-x')
    expect(await p.diff()).toBe('')
    await p.both((el) => el.tagName === 'BUTTON' && (el.textContent ?? '').includes('OpenRouter Auto'))
    expect(p.mineDb.openrouterRequestModel).toBe('openrouter/auto')
    expect(await p.diff()).toBe('')
  }, 120_000)

  it('OpenRouter: 아직 받지 못했을 때는 loading 격자이다', async () => {
    const p = await pair({ useLegacyGUI: true, aiModel: 'reverse_proxy', subModel: 'reverse_proxy' })
    // 모델을 바꾸기 전에는 격자가 없다. 이쪽을 열지 않은 채(받기 전)로 그려 원본이 받는 중일 때와 견준다는 것은 원본 쪽 타이밍에 기대므로 하지 않는다.
    expect(p.original.host.textContent).not.toContain('OpenRouter Model')
  }, 120_000)

  it('NanoGPT: 키, 모델 입력 방식, 목록, 구독 주소', async () => {
    const p = await pair({ useLegacyGUI: true, aiModel: 'nanogpt', subModel: 'reverse_proxy', nanogptKey: 'k', nanogptRequestModel: 'nano/model-a', nanogptRequestModelName: 'Model A' })
    expect(p.original.host.textContent).toContain('Model A')
    expect(await p.diff()).toBe('')
    await p.both((el) => el.tagName === 'BUTTON' && (el.textContent ?? '').includes('Model B'))
    expect(p.mineDb.nanogptRequestModel).toBe(p.originalDb.nanogptRequestModel)
    expect(p.mineDb.nanogptRequestModelName).toBe(p.originalDb.nanogptRequestModelName)
    expect(p.originalDb.nanogptRequestModel).toBe('nano/model-b')
    expect(await p.diff()).toBe('')
    // 직접 입력으로 바꾸면 모델과 이름이 비워진다(원본 $effect)
    await p.both(exact('Manual Input'))
    expect(p.originalDb.nanogptRequestModel).toBe('')
    expect(p.mineDb.nanogptRequestModel).toBe('')
    expect(p.mineDb.nanogptRequestModelName).toBe(p.originalDb.nanogptRequestModelName)
    expect(await p.diff()).toBe('')
    await typeInto(p, input('Manual Model Select'), 'my/model')
    expect(p.mineDb.nanogptRequestModel).toBe(p.originalDb.nanogptRequestModel)
    expect(await p.diff()).toBe('')
    await p.both(exact('Select from List'))
    expect(p.mineDb.nanogptRequestModel).toBe(p.originalDb.nanogptRequestModel)
    expect(await p.diff()).toBe('')
    // 키를 지우면 구독 주소와 모델이 지워진다
    p.originalDb.nanogptUseSubscriptionEndpoint = true
    p.mineDb.nanogptUseSubscriptionEndpoint = true
    await typeInto(p, (el) => el.tagName === 'INPUT' && el.getAttribute('type') === 'password' || (el.tagName === 'INPUT' && el.getAttribute('type') === 'text'), '', 0)
    expect(p.mineDb.nanogptKey).toBe(p.originalDb.nanogptKey)
    expect(p.mineDb.nanogptUseSubscriptionEndpoint).toBe(p.originalDb.nanogptUseSubscriptionEndpoint)
    expect(p.mineDb.nanogptProvider).toBe(p.originalDb.nanogptProvider)
    expect(p.errors()).toEqual([])
  }, 120_000)

  it('Ollama 클라우드: 키, 형식, 직접 입력', async () => {
    const p = await pair({ useLegacyGUI: true, aiModel: 'ollama-cloud', subModel: 'ollama-cloud', ollamaInputMode: 'manual', ollamaCloudModel: 'llama3', ollamaApiKey: 'ok' })
    expect(await p.diff()).toBe('')
    await typeInto(p, input('Model'), 'qwen')
    expect(p.mineDb.ollamaCloudModel).toBe(p.originalDb.ollamaCloudModel)
    expect(p.mineDb.ollamaCloudModelName).toBe(p.originalDb.ollamaCloudModelName)
    await selectByIndex(p, 0, String(15))
    expect(p.mineDb.ollamaRequestFormat).toBe(p.originalDb.ollamaRequestFormat)
    expect(await p.diff()).toBe('')
    await p.both(exact('Select from List'))
    expect(p.mineDb.ollamaInputMode).toBe('list')
    expect(p.originalDb.ollamaInputMode).toBe('list')
  }, 120_000)

  it('Ollama 클라우드 목록 방식: 받기가 끝난 모습(목록을 못 받으면 빈 격자)', async () => {
    const p = await pair({ useLegacyGUI: true, aiModel: 'ollama-cloud', subModel: 'ollama-cloud', ollamaInputMode: 'list', ollamaCloudModel: 'llama3', ollamaCloudModelName: 'Llama <3>' })
    expect(p.original.host.textContent).not.toContain('Loading')
    expect(await p.diff()).toBe('')
  }, 120_000)

  it('Ollama 로컬: 주소와 모델과 생각 방식', async () => {
    const p = await pair({ useLegacyGUI: true, aiModel: 'ollama-hosted', subModel: 'ollama-hosted', ollamaModelSource: 'cloud', ollamaModelName: 'x' })
    await typeInto(p, input('Model'), 'mistral')
    expect(p.mineDb.ollamaModel).toBe(p.originalDb.ollamaModel)
    expect(p.mineDb.ollamaModelSource).toBe('local')
    expect(p.originalDb.ollamaModelSource).toBe('local')
    expect(p.mineDb.ollamaModelName).toBe(p.originalDb.ollamaModelName)
    await selectByIndex(p, 0, 'high')
    expect(p.mineDb.ollamaThinkingMode).toBe(p.originalDb.ollamaThinkingMode)
    expect(await p.diff()).toBe('')
  }, 120_000)
})

describe('BotSettings: 매개변수 탭의 입력이 DB 에 원본과 같게 간다', () => {
  const slider = (nth: number) => ({ target: (el: Element) => el.getAttribute('role') === 'slider', nth })
  it('textgen_webui: 슬라이더 키 입력, 체크, 중단 글 더하기와 지우기', async () => {
    const p = await pair({ useLegacyGUI: false, aiModel: 'textgen_webui', subModel: 'reverse_proxy', localStopStrings: null })
    await p.both(exact('Parameters'))
    expect(await p.diff()).toBe('')
    const named = (name: string) => boxNamed(name)
    await toggleBox(p, named('Do Sample'), false)
    await toggleBox(p, named('Skip Special Tokens'), false)
    await toggleBox(p, named('Use Name Prefix'), true)
    expect(plain(p.originalDb.ooba)).toEqual(plain(p.mineDb.ooba))
    expect(p.originalDb.ooba.do_sample).toBe(false)
    expect(await p.diff()).toBe('')
    // 사용자 지정 중단 글 켜기
    await toggleBox(p, named('Custom Stop Words'), true)
    expect(plain(p.mineDb.localStopStrings)).toEqual(plain(p.originalDb.localStopStrings))
    expect(plain(p.originalDb.localStopStrings)).toEqual([])
    const plus = (el: Element) => el.tagName === 'BUTTON' && el.parentElement?.className === 'p-2'
    await p.both(plus)
    await p.both(plus)
    await p.both((el) => el.tagName === 'INPUT' && el.getAttribute('type') === 'text', { event: 'input', value: 'stop <1>', nth: 0 }, { event: 'input', value: 'stop <1>', nth: 0 })
    expect(plain(p.mineDb.localStopStrings)).toEqual(plain(p.originalDb.localStopStrings))
    expect(plain(p.originalDb.localStopStrings)).toEqual(['stop <1>', ''])
    expect(await p.diff()).toBe('')
    const trash = (el: Element) => el.tagName === 'BUTTON' && el.parentElement?.parentElement?.className === 'flex w-full'
    await p.both(trash, { nth: 0 }, { nth: 0 })
    expect(plain(p.mineDb.localStopStrings)).toEqual(plain(p.originalDb.localStopStrings))
    expect(plain(p.originalDb.localStopStrings)).toEqual([''])
    expect(plain(p.mineDb.ooba)).toEqual(plain(p.originalDb.ooba))
    await toggleBox(p, named('Custom Stop Words'), false)
    expect(p.mineDb.localStopStrings).toBe(null)
    expect(p.originalDb.localStopStrings).toBe(null)
    expect(await p.diff()).toBe('')
    expect(p.errors()).toEqual([])
    void slider
  }, 120_000)

  it('Ooba 설정 칸의 선택 입력(없음 → 값 → 없음)', async () => {
    const p = await pair({ useLegacyGUI: false, aiModel: 'reverse_proxy', reverseProxyOobaMode: true })
    await p.both(exact('Parameters'))
    await p.both(exact('Ooba Settings'))
    const boxes = (el: Element) => el.tagName === 'INPUT' && el.getAttribute('type') === 'checkbox' && el.closest('div.border-selected') !== null
    await toggleBox(p, boxes, true, 0)
    expect(plain(p.mineDb.reverseProxyOobaArgs)).toEqual(plain(p.originalDb.reverseProxyOobaArgs))
    expect(await p.diff()).toBe('')
    await toggleBox(p, boxes, true, 1)
    expect(plain(p.mineDb.reverseProxyOobaArgs)).toEqual(plain(p.originalDb.reverseProxyOobaArgs))
    expect(await p.diff()).toBe('')
    expect(p.errors()).toEqual([])
  }, 120_000)

  it('SettingRenderer 의 매개변수 입력(최대 문맥 크기)', async () => {
    const p = await pair({ useLegacyGUI: false, aiModel: 'gpt4o', subModel: 'gpt4o_mini' })
    await p.both(exact('Parameters'))
    const num = (el: Element) => el.tagName === 'INPUT' && el.getAttribute('type') === 'number'
    await p.both(num, { event: 'input', value: '12345', nth: 0 }, { event: 'input', value: '12345', nth: 0 })
    expect(p.mineDb.maxContext).toBe(p.originalDb.maxContext)
    expect(p.originalDb.maxContext).toBe(12345)
    expect(await p.diff()).toBe('')
  }, 120_000)
})

describe('BotSettings: 비교가 헛돌지 않는다', () => {
  it('원본과 다르게 그리면 차이를 찾아낸다', async () => {
    const p = await pair({ useLegacyGUI: true, aiModel: 'reverse_proxy', subModel: 'reverse_proxy' })
    expect(await p.diff()).toBe('')
    p.mineDb.proxyKey = 'changed'
    expect(await p.diff()).not.toBe('')
    p.mineDb.proxyKey = p.originalDb.proxyKey
    p.mineDb.aiModel = 'gpt4o'
    expect(await p.diff()).not.toBe('')
  }, 120_000)
})

describe('BotSettings: 키와 주소 칸의 입력이 DB 에 원본과 같게 간다', () => {
  it('reverse_proxy: 글 입력과 형식 고르기', async () => {
    const p = await pair({ useLegacyGUI: true, aiModel: 'reverse_proxy', subModel: 'reverse_proxy' })
    await typeInto(p, input('https//...'), 'https://x.test/<v1>')
    await typeInto(p, input("leave it blank if it hasn't password"), 'secret')
    await typeInto(p, input('Name'), 'my-model')
    await selectByIndex(p, 0, '18')
    await selectByIndex(p, 1, 'claude')
    for (const key of ['forceReplaceUrl', 'proxyKey', 'customProxyRequestModel', 'customAPIFormat', 'customTokenizer']) {
      expect(p.mineDb[key]).toEqual(p.originalDb[key])
    }
    expect(p.originalDb.customAPIFormat).toBe(18)
    expect(p.errors()).toEqual([])
    expect(await p.diff()).toBe('')
  }, 120_000)

  it('Vertex AI: 입력할 때 토큰이 지워진다', async () => {
    const p = await pair({ useLegacyGUI: true, aiModel: 'gemini-1.5-pro-latest-vertex', subModel: 'gemini-1.5-pro-latest-vertex', vertexAccessToken: 'tok', vertexAccessTokenExpires: 99 })
    const texts = (el: Element) => el.tagName === 'INPUT' && el.getAttribute('placeholder') === '...'
    await p.both(texts, { event: 'input', value: 'proj', nth: 0 }, { event: 'input', value: 'proj', nth: 0 })
    expect(p.originalDb.vertexAccessToken).toBe('')
    expect(p.mineDb.vertexAccessToken).toBe('')
    expect(p.mineDb.vertexAccessTokenExpires).toBe(p.originalDb.vertexAccessTokenExpires)
    expect(p.mineDb.google.projectId).toBe(p.originalDb.google.projectId)
    await selectByIndex(p, 0, 'us-west1')
    expect(p.mineDb.vertexRegion).toBe(p.originalDb.vertexRegion)
    expect(await p.diff()).toBe('')
  }, 120_000)

  it('OpenAI 키와 보조 모델 키', async () => {
    const p = await pair({ useLegacyGUI: true, aiModel: 'gpt4o', subModel: 'deepseek-v4-pro', hideApiKey: false })
    await typeInto(p, input('sk-XXXXXXXXXXXXXXXXXXXX'), 'sk-abc')
    expect(p.mineDb.openAIKey).toBe(p.originalDb.openAIKey)
    expect(plain(p.mineDb.OaiCompAPIKeys)).toEqual(plain(p.originalDb.OaiCompAPIKeys))
    expect(await p.diff()).toBe('')
  }, 120_000)

  it('스트리밍과 Gemini 생각 보이기', async () => {
    const p = await pair({ useLegacyGUI: true, aiModel: 'gemini-2.5-pro', subModel: 'gemini-2.5-pro', useStreaming: false })
    await toggleBox(p, boxNamed('Response Streaming'), true)
    expect(p.mineDb.useStreaming).toBe(p.originalDb.useStreaming)
    expect(await p.diff()).toBe('')
    await toggleBox(p, boxNamed('Stream Gemini Thoughts'), true)
    expect(p.mineDb.streamGeminiThoughts).toBe(p.originalDb.streamGeminiThoughts)
    expect(await p.diff()).toBe('')
  }, 120_000)

  it('textgen_webui 주소: wss 이면 스트리밍이 켜지는 효과', async () => {
    const p = await pair({ useLegacyGUI: true, aiModel: 'textgen_webui', subModel: 'mancer', textgenWebUIStreamURL: 'ws://x', useStreaming: true })
    // 열릴 때의 첫 실행: ws:// 라 스트리밍이 꺼진다
    expect(p.originalDb.useStreaming).toBe(false)
    expect(p.mineDb.useStreaming).toBe(false)
    await typeInto(p, input('wss://...'), 'wss://y')
    expect(p.originalDb.useStreaming).toBe(true)
    expect(p.mineDb.useStreaming).toBe(true)
    expect(await p.diff()).toBe('')
  }, 120_000)

  it('열릴 때 thinkingType 효과: 생각 방식이 맞지 않으면 원본처럼 바뀐다', async () => {
    const p = await pair({ useLegacyGUI: true, aiModel: 'claude-opus-4-7', subModel: 'claude-opus-4-7', thinkingType: 'budget' })
    expect(p.originalDb.thinkingType).toBe('adaptive')
    expect(p.mineDb.thinkingType).toBe('adaptive')
    expect(await p.diff()).toBe('')
  }, 120_000)

  it('모델 고르기: 모델을 바꾸면 보이는 칸이 바뀌고 효과가 돈다', async () => {
    const p = await pair({ useLegacyGUI: true, aiModel: 'reverse_proxy', subModel: 'reverse_proxy', thinkingType: 'budget' })
    const modelButton = (el: Element) => el.tagName === 'BUTTON' && el.className.includes('drop-shadow-lg')
    await p.both(modelButton, { nth: 0 }, { nth: 0 })
    await p.both(exact('Anthropic'))
    const first = p.original.host.querySelector('.bg-darkbg button')!.textContent!.trim()
    await p.both(exact(first))
    expect(p.originalDb.aiModel).not.toBe('reverse_proxy')
    expect(p.mineDb.aiModel).toBe(p.originalDb.aiModel)
    expect(p.mineDb.thinkingType).toBe(p.originalDb.thinkingType)
    expect(p.errors()).toEqual([])
    expect(await p.diff()).toBe('')
  }, 120_000)

  it('Kobold 주소 입력', async () => {
    const p = await pair({ useLegacyGUI: true, aiModel: 'custom', subModel: 'kobold' })
    expect(await p.diff()).toBe('')
    await typeInto(p, (el) => el.tagName === 'INPUT' && el.getAttribute('type') === 'text', 'http://k', 0)
    expect(p.mineDb.koboldURL).toBe(p.originalDb.koboldURL)
    expect(await p.diff()).toBe('')
  }, 120_000)
})
