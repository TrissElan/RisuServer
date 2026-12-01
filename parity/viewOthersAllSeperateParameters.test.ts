// 화면의 원본 교차 확인: lib/Others/AllSeperateParameters.svelte 를 원본 컴포넌트로 그려 src/view/Others/AllSeperateParameters.ts 의 HTML 과 견준다.
// 갈래: 모델의 매개변수(temperature 가 있는/없는 모델, reasoning_effort 의 네 갈래, verbosity), paramKey 가 없을 때, 보조 모델 키(memory),
// 모델 이름(override 위치), withImportExport 켬/끔. 틀은 viewSettingBotParts.test.ts 와 같다.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAccordionActions } from '../src/app/actions/UI/AccordionActions'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { registerUiModelActions } from '../src/app/actions/UI/model'
import { registerBotPageActions } from '../src/app/actions/Setting/Pages/Bot'
import type { Database } from '../src/domain/database'
import { createHordeRemote } from '../src/engine/llm/catalog/remote/horde'
import { createNanoGPTRemote } from '../src/engine/llm/catalog/remote/nanogpt'
import { createOllamaRemote } from '../src/engine/llm/catalog/remote/ollama'
import { createOpenRouterRemote } from '../src/engine/llm/catalog/remote/openrouter'
import type { HttpClient } from '../src/ports/http'
import type { ViewContext } from '../src/view/core'
import { AllSeperateParameters } from '../src/view/Others/AllSeperateParameters'
import { prepareOriginalDb } from './helpers/originalDb'
import { RAW_STYLE, canonicalize, canonicalizeElement, diffCanonical, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressOptions, PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000
const FILE = 'lib/Others/AllSeperateParameters.svelte'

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

interface Pair {
  original: MountedOriginal
  originalDb: Record<string, any>
  mineDb: Record<string, any>
  diff: () => Promise<string>
  both: (target: PressTarget, original?: Pick<PressOptions, 'event' | 'nth' | 'value' | 'fields'>, mine?: PressOptions) => Promise<void>
}

// props: 원본에 넘길 props 를 DB 에서 만드는 함수, render: 이쪽 화면 함수 호출
async function pair(
  dbExtra: Record<string, unknown>,
  originalProps: (db: Record<string, any>) => Record<string, unknown>,
  render: (db: Record<string, any>, ctx: ViewContext) => Promise<string>,
): Promise<Pair> {
  const Original = await loadOriginalComponent(FILE)
  const originalDb = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [], aiModel: 'gpt4o', subModel: 'gpt4o_mini', seperateModelsForAxModels: false, ...dbExtra })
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
  const http = { fetchNative: (url: string) => fetch(url), globalFetch: async () => ({ ok: false, status: 404, data: null, headers: {} }) } as unknown as HttpClient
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
  const diff = async () => {
    mounted!.host.querySelectorAll('.segmented-indicator').forEach((el) => el.removeAttribute('style'))
    for (const el of Array.from(mounted!.host.querySelectorAll('*'))) {
      delete (el as unknown as Record<symbol, unknown>)[RAW_STYLE]
    }
    sortClasses(wrap)
    return formatDiffs(diffCanonical(canonicalizeElement(wrap), canonicalize(sortClassesInHtml(`<div class="flex flex-col">${await render(mineDb, t.ctx)}</div>`))))
  }
  const both = async (target: PressTarget, original: Pick<PressOptions, 'event' | 'nth' | 'value' | 'fields'> = {}, mine: PressOptions = original) => {
    pressOriginal(mounted!, target, original)
    await settle()
    await pressProject(press, await render(mineDb, t.ctx), target, mine)
    await settle()
  }
  return { original: mounted, originalDb, mineDb, diff, both }
}

const render = async (props: Record<string, unknown>, ctx: ViewContext) => (await AllSeperateParameters(props as never, ctx)).html

describe('AllSeperateParameters: 원본과 같다', () => {
  it('보조 모델 칸(memory, paramKey=memory): 기본 모델의 칸들', async () => {
    const p = await pair(
      { seperateParameters: { memory: { temperature: 50, top_k: 4, repetition_penalty: 1.1, min_p: 0.05, top_a: 0.1, top_p: 0.9, frequency_penalty: 3, presence_penalty: 4 }, emotion: {}, translate: {}, otherAx: {}, overrides: {} } },
      (db) => ({ value: db.seperateParameters.memory, paramKey: 'memory' }),
      (db, ctx) => render({ value: db.seperateParameters.memory, paramKey: 'memory' }, ctx),
    )
    expect(await p.diff()).toBe('')
  })

  it('withImportExport 켬: 내보내기·가져오기 단추', async () => {
    const p = await pair(
      { seperateParameters: { memory: { temperature: 50 }, emotion: {}, translate: {}, otherAx: {}, overrides: {} } },
      (db) => ({ value: db.seperateParameters.memory, paramKey: 'memory', withImportExport: true }),
      (db, ctx) => render({ value: db.seperateParameters.memory, paramKey: 'memory', withImportExport: true }, ctx),
    )
    expect(await p.diff()).toBe('')
  })

  it('paramKey 가 없을 때(기본 모델의 칸, 위치 없음)', async () => {
    const p = await pair(
      { seperateParameters: { memory: {}, emotion: {}, translate: {}, otherAx: {}, overrides: {} } },
      (db) => ({ value: db.seperateParameters.memory }),
      (db, ctx) => render({ value: db.seperateParameters.memory }, ctx),
    )
    expect(await p.diff()).toBe('')
  })

  it('reasoning_effort 의 갈래(xhigh·min_medium 을 받는 모델): Minimal·Low 없이 XHigh 가 있다', async () => {
    const p = await pair(
      { subModel: 'gpt-5.4-pro-2026-03-05', seperateParameters: { memory: { reasoning_effort: 2, verbosity: 1, temperature: 30 }, emotion: {}, translate: {}, otherAx: {}, overrides: {} } },
      (db) => ({ value: db.seperateParameters.memory, paramKey: 'memory' }),
      (db, ctx) => render({ value: db.seperateParameters.memory, paramKey: 'memory' }, ctx),
    )
    expect(await p.diff()).toBe('')
  })

  it('모델 이름 위치(override): seperateParameters.overrides[모델]', async () => {
    const p = await pair(
      { seperateParameters: { memory: {}, emotion: {}, translate: {}, otherAx: {}, overrides: { gpt4o: { top_k: 7 } } } },
      (db) => ({ value: db.seperateParameters.overrides.gpt4o, paramKey: 'gpt4o', withImportExport: true }),
      (db, ctx) => render({ value: db.seperateParameters.overrides.gpt4o, paramKey: 'gpt4o', override: true, withImportExport: true }, ctx),
    )
    expect(await p.diff()).toBe('')
  })
})

// 모델 갈래 시험: 기본 모델(subModel)에 따라 칸이 달라진다. 기대 모양은 원본 AllSeperateParameters.svelte 의 조건(38-60행)을 따른다.
// 모델 고르기: gpt-5.1 은 reasoning_effort_none, gpt-5 는 기본 갈래(Minimal), gpt-5.5 는 xhigh, gpt-5.4-pro 는 min_medium 과 xhigh, claude-opus-5 는 temperature 가 없다.
describe('AllSeperateParameters: 모델 갈래와 누르기가 원본과 같다', () => {
  const sub = (model: string, memory: Record<string, unknown>, extra: Record<string, unknown> = {}) => pair(
    { subModel: model, seperateParameters: { memory, emotion: {}, translate: {}, otherAx: {}, overrides: {} }, ...extra },
    (db) => ({ value: db.seperateParameters.memory, paramKey: 'memory' }),
    (db, ctx) => render({ value: db.seperateParameters.memory, paramKey: 'memory' }, ctx),
  )
  const button = (label: string) => (el: Element) => el.tagName === 'BUTTON' && el.textContent?.trim() === label
  const sameDb = (p: Pair) => expect(plain(p.mineDb.seperateParameters)).toEqual(plain(p.originalDb.seperateParameters))

  it('none 을 받는 모델(gpt-5.1): Minimal 자리에 None 이 나온다', async () => {
    const p = await sub('gpt-5.1', { reasoning_effort: 2, verbosity: 1, temperature: 30 })
    expect(await p.diff()).toBe('')
  })

  it('minimal 인 모델(gpt-5): Minimal·Low 가 있고 XHigh 는 없다. High 와 Medium(verbosity)을 누르면 값이 같다', async () => {
    const p = await sub('gpt-5', { reasoning_effort: 0, verbosity: 0, temperature: 30 })
    expect(await p.diff()).toBe('')
    await p.both(button('High'), { nth: 0 }, { nth: 0 })
    await p.both(button('High'), { nth: 1 }, { nth: 1 })
    sameDb(p)
    expect(p.originalDb.seperateParameters.memory.reasoning_effort).toBe(2)
    expect(p.originalDb.seperateParameters.memory.verbosity).toBe(2)
    expect(await p.diff()).toBe('')
  })

  it('xhigh 를 받는 모델(gpt-5.5): None 과 XHigh 를 누르면 값이 원본과 같다', async () => {
    const p = await sub('gpt-5.5', { reasoning_effort: 2, verbosity: 1, temperature: 30 })
    expect(await p.diff()).toBe('')
    await p.both(button('XHigh'), { nth: 0 }, { nth: 0 })
    expect(p.originalDb.seperateParameters.memory.reasoning_effort).toBe(3)
    sameDb(p)
    await p.both(button('None'), { nth: 0 }, { nth: 0 })
    expect(p.originalDb.seperateParameters.memory.reasoning_effort).toBe(-1)
    sameDb(p)
    expect(await p.diff()).toBe('')
  })

  it('min_medium 모델(gpt-5.4-pro): Minimal·Low 가 없고, 값 1(Medium)을 그대로 둔다', async () => {
    const p = await sub('gpt-5.4-pro', { reasoning_effort: 1, verbosity: 2, temperature: 30 })
    expect(await p.diff()).toBe('')
    await p.both(button('Medium'), { nth: 0 }, { nth: 0 })
    sameDb(p)
    expect(await p.diff()).toBe('')
  })

  it('temperature 가 없는 모델(claude-opus-5): 온도 칸이 없고 나머지 칸은 원본과 같다', async () => {
    const p = await sub('claude-opus-5', { top_k: 4, top_p: 0.5 })
    expect(await p.diff()).toBe('')
  })

  it('보조 모델 키(seperateModelsForAxModels 켬): memory 칸은 memory 에 고른 모델(gpt-5.5)의 갈래를 보인다', async () => {
    const p = await pair(
      { subModel: 'gpt4o_mini', seperateModelsForAxModels: true, seperateModels: { memory: 'gpt-5.5', emotion: '', translate: '', otherAx: '' }, seperateParameters: { memory: { reasoning_effort: 2, verbosity: 1 }, emotion: {}, translate: {}, otherAx: {}, overrides: {} } },
      (db) => ({ value: db.seperateParameters.memory, paramKey: 'memory' }),
      (db, ctx) => render({ value: db.seperateParameters.memory, paramKey: 'memory' }, ctx),
    )
    expect(await p.diff()).toBe('')
    await p.both(button('XHigh'), { nth: 0 }, { nth: 0 })
    sameDb(p)
    expect(p.originalDb.seperateParameters.memory.reasoning_effort).toBe(3)
  })

  it('슬라이더 키 입력과 구간 단추: Top K 를 오른쪽 방향키로 올리고 High 를 누르면 DB 가 원본과 같다', async () => {
    const p = await sub('gpt-5', { top_k: 4, reasoning_effort: 1, verbosity: 0, temperature: 30 })
    expect(await p.diff()).toBe('')
    const keyRight = { event: 'keydown', fields: { key: 'ArrowRight' } } as const
    await p.both((el) => el.getAttribute('role') === 'slider', { ...keyRight, nth: 1 }, { ...keyRight, nth: 1 })
    expect(p.originalDb.seperateParameters.memory.top_k).toBe(5)
    sameDb(p)
    await p.both(button('High'), { nth: 0 }, { nth: 0 })
    sameDb(p)
    expect(await p.diff()).toBe('')
  })
})
