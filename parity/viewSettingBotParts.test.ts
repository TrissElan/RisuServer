// 화면의 원본 교차 확인: BotSettings 에 딸린 컴포넌트를 하나씩 원본과 견준다.
// ClaudeThinkingSeparateParams, SeparateParametersSection, Model/AuxModelSelectors, OobaSettings(지시 모드 포함).
// (BotSettings 안에서 부르는 모습은 viewSettingBot.test.ts 가 견준다.) 틀은 viewSettingBot.test.ts 와 같다.
// 원본의 부모는 이 컴포넌트들을 flex 열 상자(Accordion 안쪽) 안에 놓으므로 양쪽을 같은 상자 안에 둔다.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAccordionActions } from '../src/app/actions/UI/AccordionActions'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { registerUiModelActions } from '../src/app/actions/UI/model'
import { registerBotPageActions } from '../src/app/actions/Setting/Pages/Bot'
import { CLAUDE_THINKING_ACTION } from '../src/app/actions/Setting/Pages/Bot/ClaudeThinkingSeparateParamsActions'
import type { Database } from '../src/domain/database'
import { createHordeRemote } from '../src/engine/llm/catalog/remote/horde'
import { createNanoGPTRemote } from '../src/engine/llm/catalog/remote/nanogpt'
import { createOllamaRemote } from '../src/engine/llm/catalog/remote/ollama'
import { createOpenRouterRemote } from '../src/engine/llm/catalog/remote/openrouter'
import type { HttpClient } from '../src/ports/http'
import { html } from '../src/view/core'
import type { Component, ViewContext } from '../src/view/core'
import { ClaudeThinkingSeparateParams } from '../src/view/Setting/Pages/ClaudeThinkingSeparateParams'
import { AuxModelSelectors } from '../src/view/Setting/Pages/Model/AuxModelSelectors'
import { OobaSettings } from '../src/view/Setting/Pages/OobaSettings'
import { SeparateParametersSection } from '../src/view/Setting/Pages/SeparateParametersSection'
import { prepareOriginalDb } from './helpers/originalDb'
import { RAW_STYLE, canonicalize, canonicalizeElement, diffCanonical, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal, stubComponent } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressOptions, PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000

let previousFetch: typeof fetch
beforeAll(() => {
  previousFetch = globalThis.fetch
  vi.stubGlobal('fetch', async (input: unknown, init?: unknown) => {
    const url = typeof input === 'string' ? input : String((input as { url?: string }).url ?? input)
    if (url.startsWith('https://stablehorde.net/')) {
      return new Response(JSON.stringify([]), { status: 200 })
    }
    return previousFetch(input as never, init as never)
  })
  vi.doMock('src/lib/Others/AllSeperateParameters.svelte', () => stubComponent('AllSeperateParameters'))
})
afterAll(() => {
  vi.stubGlobal('fetch', previousFetch)
})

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
const wraps: HTMLElement[] = []
afterEach(() => {
  mounted?.destroy()
  mounted = null
  for (const wrap of wraps.splice(0)) {
    wrap.remove()
  }
})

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
const exact = (text: string) => (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === text

interface Pair {
  original: MountedOriginal
  originalDb: Record<string, any>
  mineDb: Record<string, any>
  errors: () => unknown[][]
  // 이쪽 동작 하나를 서버에 보낸다(요소 없이)
  run: (name: string, args?: unknown, input?: unknown) => Promise<void>
  diff: () => Promise<string>
  both: (target: PressTarget, original?: Pick<PressOptions, 'event' | 'nth' | 'value'>, mine?: PressOptions) => Promise<void>
}

// file: 원본 컴포넌트 경로, props: 원본에 넘길 props 를 DB 에서 만드는 함수, render: 이쪽 화면 함수 호출
async function pair(
  file: string,
  dbExtra: Record<string, unknown>,
  originalProps: (db: Record<string, any>) => Record<string, unknown>,
  render: (db: Record<string, any>, ctx: ViewContext) => Promise<string>,
): Promise<Pair> {
  const Original = await loadOriginalComponent(file)
  const originalDb = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [], aiModel: 'gpt4o', subModel: 'gpt4o_mini', ...dbExtra })
  const pre = plain(originalDb)
  mounted = await mountOriginal(Original, originalProps(originalDb))
  const wrap = document.createElement('div')
  document.body.appendChild(wrap)
  wrap.appendChild(mounted.host)
  mounted.host.className = 'flex flex-col'
  wraps.push(wrap)

  const t = await createProjectView({ db: pre as Database, now: NOW })
  const mineDb = t.db as unknown as Record<string, any>
  const press = createProjectPress(t)
  const http = { fetchNative: (url: string) => fetch(url), globalFetch: async (url: string) => ({ ok: false, status: 404, data: null, headers: {} }) } as unknown as HttpClient
  const getDb = () => mineDb as unknown as Database
  registerUiGuiActions(press.registry, { logger: t.logger })
  registerAccordionActions(press.registry, { logger: t.logger })
  registerUiModelActions(press.registry, {
    logger: t.logger,
    getDatabase: getDb,
    remote: { horde: createHordeRemote({ http }), nanoGPT: createNanoGPTRemote({ http, settings: { nanogptKey: '' } }) },
  })
  registerBotPageActions(press.registry, {
    logger: t.logger,
    getDatabase: getDb,
    getModelInfo: t.services.getModelInfo,
    remote: {
      openrouter: createOpenRouterRemote({ http, settings: { openrouterKey: '' }, getClientLanguage: () => 'en' }),
      nanoGPT: createNanoGPTRemote({ http, settings: { nanogptKey: '' } }),
      ollama: createOllamaRemote({ http }),
    },
    getFiles: () => ({ downloadFile: async () => {}, pickFiles: async () => [] }),
    image: { encodeJpeg: async () => new Uint8Array([1]) },
    clock: { now: () => NOW },
  })
  const settle = async () => {
    await mounted!.settle()
    for (let i = 0; i < 20; i++) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0))
    }
  }
  await settle()
  const renderNow = () => render(mineDb, t.ctx)
  const diff = async () => {
    mounted!.host.querySelectorAll('.segmented-indicator').forEach((el) => el.removeAttribute('style'))
    for (const el of Array.from(mounted!.host.querySelectorAll('*'))) {
      delete (el as unknown as Record<symbol, unknown>)[RAW_STYLE]
    }
    sortClasses(wrap)
    return formatDiffs(diffCanonical(canonicalizeElement(wrap), canonicalize(sortClassesInHtml(`<div class="flex flex-col">${await renderNow()}</div>`))))
  }
  const both = async (target: PressTarget, original: Pick<PressOptions, 'event' | 'nth' | 'value'> = {}, mine: PressOptions = original) => {
    pressOriginal(mounted!, target, original)
    await settle()
    await pressProject(press, await renderNow(), target, mine)
    await settle()
  }
  return { original: mounted, originalDb, mineDb, errors: () => t.logger.errors, run: (name, args, input) => press.run(name, args, input), diff, both }
}

const select = (nth: number) => ({ target: (el: Element) => el.tagName === 'SELECT', nth })
const unmoved = {
  allSeparateParameters: async () => html`<i data-parity-stub="AllSeperateParameters">[AllSeperateParameters]</i>`,
}
const render = async (c: Component<any>, props: Record<string, unknown>, ctx: ViewContext) => (await c(props, ctx)).html

describe('ClaudeThinkingSeparateParams: 원본과 같다', () => {
  const FILE = 'lib/Setting/Pages/ClaudeThinkingSeparateParams.svelte'
  const open = (key: string, extra: Record<string, unknown> = {}) => pair(
    FILE,
    { seperateParameters: { memory: {}, emotion: {}, translate: {}, otherAx: {}, overrides: {}, [key]: extra } },
    (db) => ({ value: db.seperateParameters[key], paramKey: key }),
    (db, ctx) => render(ClaudeThinkingSeparateParams, { value: db.seperateParameters[key], paramKey: key }, ctx),
  )

  it('아무 값이 없을 때(Off)', async () => {
    const p = await open('memory')
    expect(await p.diff()).toBe('')
  }, 120_000)

  it('생각 방식을 바꾼다: budget(토큰 슬라이더), adaptive(강도 선택), off', async () => {
    const p = await open('memory', { thinking_type: 'off' })
    await p.both(select(0).target, { event: 'change', value: 'budget', nth: 0 }, { event: 'change', value: 'budget', nth: 0 })
    expect(p.mineDb.seperateParameters.memory.thinking_type).toBe(p.originalDb.seperateParameters.memory.thinking_type)
    expect(await p.diff()).toBe('')
    await p.both(select(0).target, { event: 'change', value: 'adaptive', nth: 0 }, { event: 'change', value: 'adaptive', nth: 0 })
    expect(await p.diff()).toBe('')
    await p.both(select(1).target, { event: 'change', value: 'max', nth: 1 }, { event: 'change', value: 'max', nth: 1 })
    expect(p.mineDb.seperateParameters.memory.adaptive_thinking_effort).toBe(p.originalDb.seperateParameters.memory.adaptive_thinking_effort)
    expect(p.originalDb.seperateParameters.memory.adaptive_thinking_effort).toBe('max')
    expect(await p.diff()).toBe('')
    expect(p.errors()).toEqual([])
  }, 120_000)

  it('모델에 따라 XHigh 선택지가 있고 없다(보조 모델 설정이 있을 때)', async () => {
    // gpt4o 는 xhigh 를 못 받는다: 원본은 만들어질 때 high 로 되돌린다. 이쪽은 부모가 mount 동작을 부른다.
    const p = await open('memory', { thinking_type: 'adaptive', adaptive_thinking_effort: 'xhigh' })
    await p.run(CLAUDE_THINKING_ACTION.mount, { key: 'memory' })
    expect(p.originalDb.seperateParameters.memory.adaptive_thinking_effort).toBe('high')
    expect(p.mineDb.seperateParameters.memory.adaptive_thinking_effort).toBe('high')
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).not.toContain('XHigh')
  }, 120_000)

  it('DeepSeek 칸: 값이 있을 때와 enabled 일 때', async () => {
    const p = await open('translate', { deepseek_thinking_type: 'off' })
    expect(await p.diff()).toBe('')
    await p.both(select(1).target, { event: 'change', value: 'enabled', nth: 1 }, { event: 'change', value: 'enabled', nth: 1 })
    expect(p.mineDb.seperateParameters.translate.deepseek_thinking_type).toBe('enabled')
    expect(await p.diff()).toBe('')
    await p.both(select(2).target, { event: 'change', value: 'max', nth: 2 }, { event: 'change', value: 'max', nth: 2 })
    expect(plain(p.mineDb.seperateParameters.translate)).toEqual(plain(p.originalDb.seperateParameters.translate))
    expect(await p.diff()).toBe('')
  }, 120_000)

  it('override 위치(EasyPanel 이 쓰는 seperateParameters.overrides[모델])', async () => {
    const p = await pair(
      FILE,
      { seperateParameters: { memory: {}, emotion: {}, translate: {}, otherAx: {}, overrides: { 'claude-opus-4-8': { thinking_type: 'budget', thinking_tokens: 1000 } } } },
      (db) => ({ value: db.seperateParameters.overrides['claude-opus-4-8'], paramKey: 'claude-opus-4-8' }),
      (db, ctx) => render(ClaudeThinkingSeparateParams, { value: db.seperateParameters.overrides['claude-opus-4-8'], paramKey: 'claude-opus-4-8', override: true }, ctx),
    )
    expect(await p.diff()).toBe('')
    await p.both(select(0).target, { event: 'change', value: 'adaptive', nth: 0 }, { event: 'change', value: 'adaptive', nth: 0 })
    expect(plain(p.mineDb.seperateParameters.overrides)).toEqual(plain(p.originalDb.seperateParameters.overrides))
    expect(await p.diff()).toBe('')
  }, 120_000)
})

describe('SeparateParametersSection: 원본과 같다', () => {
  const FILE = 'lib/Setting/Pages/SeparateParametersSection.svelte'
  const open = (extra: Record<string, unknown> = {}) => pair(FILE, extra, () => ({}), (_db, ctx) => render(SeparateParametersSection, { allSeparateParameters: unmoved.allSeparateParameters }, ctx))

  it('닫힘, 열림, 켜기, 매개변수 칸 열기', async () => {
    const p = await open({ seperateParametersEnabled: false })
    expect(await p.diff()).toBe('')
    await p.both(exact('Separate Parameters'))
    expect(await p.diff()).toBe('')
    await p.both((el) => el.tagName === 'INPUT' && el.getAttribute('type') === 'checkbox', { event: 'click' }, { event: 'change', value: true })
    expect(p.mineDb.seperateParametersEnabled).toBe(p.originalDb.seperateParametersEnabled)
    expect(p.originalDb.seperateParametersEnabled).toBe(true)
    expect(await p.diff()).toBe('')
    await p.both(exact('Long Term Memory'))
    expect(await p.diff()).toBe('')
    await p.both(exact('overrides'))
    expect(await p.diff()).toBe('')
    // 바깥 칸을 닫으면 안쪽 칸의 열림 상태도 사라진다
    await p.both(exact('Separate Parameters'))
    await p.both(exact('Separate Parameters'))
    expect(await p.diff()).toBe('')
    expect(p.errors()).toEqual([])
  }, 120_000)
})

describe('AuxModelSelectors: 원본과 같다', () => {
  const FILE = 'lib/Setting/Pages/Model/AuxModelSelectors.svelte'
  const open = (extra: Record<string, unknown> = {}) => pair(FILE, { seperateModels: { memory: '', emotion: '', translate: '', otherAx: '' }, ...extra }, () => ({}), (_db, ctx) => render(AuxModelSelectors, {}, ctx))

  it('끔, 켬, 칸 열기, 모델 고르기', async () => {
    const p = await open({ seperateModelsForAxModels: false })
    expect(await p.diff()).toBe('')
    const box = (el: Element) => el.tagName === 'INPUT' && el.getAttribute('type') === 'checkbox'
    await p.both(box, { event: 'click' }, { event: 'change', value: true })
    expect(p.mineDb.seperateModelsForAxModels).toBe(true)
    expect(p.originalDb.seperateModelsForAxModels).toBe(true)
    expect(await p.diff()).toBe('')
    await p.both(exact('Ax Models Definition'))
    expect(await p.diff()).toBe('')
    await p.both(box, { event: 'click', nth: 1 }, { event: 'change', value: true, nth: 1 })
    expect(p.mineDb.doNotChangeSeperateModels).toBe(p.originalDb.doNotChangeSeperateModels)
    expect(await p.diff()).toBe('')
    // 첫 모델 고르기 단추(Memory)를 열어 None 을 고른다
    const modelButton = (el: Element) => el.tagName === 'BUTTON' && el.className.includes('drop-shadow-lg')
    await p.both(modelButton, { nth: 0 }, { nth: 0 })
    await p.both(exact('None'))
    expect(plain(p.mineDb.seperateModels)).toEqual(plain(p.originalDb.seperateModels))
    expect(await p.diff()).toBe('')
    expect(p.errors()).toEqual([])
  }, 120_000)
})

describe('OobaSettings: 원본과 같다', () => {
  const FILE = 'lib/Setting/Pages/OobaSettings.svelte'
  it('지시 모드: 서식 설정 대역, 선택 입력들, 사용자 지정 중단 글', async () => {
    const p = await pair(FILE, { localStopStrings: null }, () => ({ instructionMode: true }), (_db, ctx) => render(OobaSettings, { instructionMode: true }, ctx))
    await p.both(exact('Ooba Settings'))
    expect(await p.diff()).toBe('')
    const box = (name?: string) => (el: Element) => el.tagName === 'INPUT' && el.getAttribute('type') === 'checkbox' && (name === undefined || el.getAttribute('alt') === name)
    await p.both(box('Custom Stop Words'), { event: 'click' }, { event: 'change', value: true })
    expect(plain(p.mineDb.localStopStrings)).toEqual(plain(p.originalDb.localStopStrings))
    expect(await p.diff()).toBe('')
    const plus = (el: Element) => el.tagName === 'BUTTON' && el.parentElement?.className === 'p-2'
    await p.both(plus)
    await p.both((el) => el.tagName === 'INPUT' && el.getAttribute('type') === 'text' && el.closest('.grow') !== null, { event: 'input', value: 'x <y>' }, { event: 'input', value: 'x <y>' })
    expect(plain(p.mineDb.localStopStrings)).toEqual(plain(p.originalDb.localStopStrings))
    expect(plain(p.originalDb.localStopStrings)).toEqual(['x <y>'])
    expect(await p.diff()).toBe('')
    await p.both((el) => el.tagName === 'BUTTON' && el.parentElement?.parentElement?.className === 'flex w-full')
    expect(plain(p.originalDb.localStopStrings)).toEqual([])
    expect(await p.diff()).toBe('')
    // 선택 입력: 첫 칸(tokenizer) 체크 → 글 칸
    await p.both(box(), { event: 'click', nth: 0 }, { event: 'change', value: true, nth: 0 })
    expect(plain(p.mineDb.reverseProxyOobaArgs)).toEqual(plain(p.originalDb.reverseProxyOobaArgs))
    expect(await p.diff()).toBe('')
    expect(p.errors()).toEqual([])
  }, 120_000)

  it('모드마다 칸이 다르다(instruct, chat, chat-instruct)와 숫자·참거짓 칸', async () => {
    const p = await pair(FILE, { reverseProxyOobaArgs: { mode: 'chat-instruct', min_p: 0.5, do_sample: true, name1: 'U' } }, () => ({ instructionMode: false }), (_db, ctx) => render(OobaSettings, { instructionMode: false }, ctx))
    await p.both(exact('Ooba Settings'))
    expect(await p.diff()).toBe('')
  }, 120_000)
})
