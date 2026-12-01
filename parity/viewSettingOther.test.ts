// 화면의 원본 교차 확인: OtherBotSettings(reference/src/lib/Setting/Pages/OtherBotSettings.svelte)의 그림 생성·TTS·감정 그림·긴 기억 칸.
// 원본 컴포넌트를 mount 해 그린 모습과 src/view/Setting/Pages/OtherBotSettings.ts(와 OtherBot/)가 그린 HTML 을 하위 메뉴와 공급자마다 견주고,
// 같은 조작을 양쪽에 한 뒤의 모습과 DB 를 견준다. 원본 설정 창의 오른쪽 쪽은 flex 열 상자 안에 놓인다(Settings.svelte). 양쪽을 같은 상자 안에 둔다.
// 바깥 세계는 가짜로 바꾼다: 파일 고르기·내려받기·알림창의 답(helpers/ui.ts), 에셋 저장소, WaveSpeed 서버 응답(전역 fetch).
// 원본과 다르게 가는 자리(AGENTS.md 원본과 다르게 가는 것). 비교에서 원본 쪽의 그 자리만 뺀다(canonicalize 의 skip).
//  - 기억 방식 select 의 SupaMemory, HypaMemory V2, Hanurai 선택지(제외하는 기능 > HypaV3를 뺀 기억 방식).
//  - 임베딩 모델 select(바꾸는 기능 > 임베딩 모델). 원본 DB 의 hypaModel 은 'custom' 으로 둔다(OpenAI·Voyage 키 칸은 원본이 'custom' 일 때 그리지 않는다).
// 그 밖의 칸은 원본과 같아야 한다. 원본의 'gpu' in navigator 분기(GPU 모델 선택지)는 happy-dom 의 navigator 에 gpu 가 없어 양쪽 모두 그리지 않는다.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerAccordionActions } from '../src/app/actions/UI/AccordionActions'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { registerOtherBotSettingsActions } from '../src/app/actions/Setting/Pages/OtherBot'
import type { OtherBotSettingsHandle } from '../src/app/actions/Setting/Pages/OtherBot'
import type { Database } from '../src/domain/database'
import type { HttpClient } from '../src/ports/http'
import { languageFor } from '../src/shared/lang'
import { OtherBotSettings } from '../src/view/Setting/Pages/OtherBotSettings'
import { MemoryAssetStore } from './helpers/assetStore'
import { parityIds } from './helpers/ids'
import { installOriginalAssetStore, prepareOriginalDb } from './helpers/originalDb'
import { queueFileChoice, takeDownloads } from './helpers/ui'
import { RAW_STYLE, canonicalize, canonicalizeElement, diffCanonical, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressOptions, PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000
const en = languageFor('en')

// 가짜 서버(WaveSpeed). 원본 usePlainFetch 로 전역 fetch 에 닿는다.
const wavespeedBody = {
  code: 200,
  data: [
    { model_id: 'z/zeta', name: 'Zeta', base_price: 0.5, type: 'text-to-image', api_schema: { api_schemas: [{ request_schema: { properties: { loras: {} } } }] } },
    { model_id: 'a/alpha', name: 'Alpha', base_price: 0.1, type: 'image-to-image', api_schema: { api_schemas: [] } },
    { model_id: 'm/mid', name: 'Mid <b>', base_price: 1, type: 'image-to-image', api_schema: { api_schemas: [{ request_schema: { properties: { loras: {}, image: {} } } }] } },
    { model_id: 'v/video', name: 'Video', base_price: 2, type: 'text-to-video' },
  ],
}
const requests: { url: string, auth: string | undefined }[] = []
let previousFetch: typeof fetch
beforeAll(() => {
  previousFetch = globalThis.fetch
  vi.stubGlobal('fetch', async (input: unknown, init?: { headers?: Record<string, string> }) => {
    const url = typeof input === 'string' ? input : String((input as { url?: string }).url ?? input)
    if (url.startsWith('https://api.wavespeed.ai/')) {
      requests.push({ url, auth: init?.headers?.Authorization })
      if (init?.headers?.Authorization === 'Bearer bad') {
        return new Response('nope', { status: 401 })
      }
      return new Response(JSON.stringify(wavespeedBody), { status: 200 })
    }
    return previousFetch(input as never, init as never)
  })
})
afterAll(() => {
  vi.stubGlobal('fetch', previousFetch)
})

// happy-dom 의 <select> 보정(viewSettingBot.test.ts 와 같은 이유: :checked 가 고른 option 을 돌려주지 못한다)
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
  Original = await loadOriginalComponent('lib/Setting/Pages/OtherBotSettings.svelte')
}, 180_000)
const wraps: HTMLElement[] = []
afterEach(async () => {
  mounted?.destroy()
  mounted = null
  for (const wrap of wraps.splice(0)) {
    wrap.remove()
  }
  const stores = await import('src/ts/stores.svelte')
  stores.selectedCharID.set(-1)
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
const box = (el: Element) => el.tagName === 'INPUT' && el.getAttribute('type') === 'checkbox'
const boxNamed = (name: string) => (el: Element) => box(el) && el.getAttribute('alt') === name
const placeholder = (value: string) => (el: Element) => el.tagName === 'INPUT' && el.getAttribute('placeholder') === value
const select = (el: Element) => el.tagName === 'SELECT'
// 원본 쪽에만 있는 자리(위 머리 주석)를 비교에서 뺀다.
const EXCLUDED_MEMORY = ['supaMemory', 'hypaV2', 'hanuraiMemory']
const skipOriginalOnly = (el: Element) => {
  if (el.tagName === 'OPTION') {
    return el.parentElement?.tagName === 'SELECT' && EXCLUDED_MEMORY.includes((el as HTMLOptionElement).value)
  }
  if (el.tagName === 'SELECT') {
    return Array.from((el as HTMLSelectElement).options).some((o) => o.value === 'MiniLM')
  }
  return false
}

interface Pair {
  original: MountedOriginal
  originalDb: Record<string, any>
  mineDb: Record<string, any>
  other: OtherBotSettingsHandle
  press: ReturnType<typeof createProjectPress>
  t: Awaited<ReturnType<typeof createProjectView>>
  render: () => Promise<string>
  diff: () => Promise<string>
  both: (target: PressTarget, original?: Pick<PressOptions, 'event' | 'nth' | 'value' | 'fields'>, mine?: PressOptions) => Promise<void>
  settle: () => Promise<void>
  errors: () => unknown[][]
  assets: { o: MemoryAssetStore, p: MemoryAssetStore }
  downloads: { name: string, data: Uint8Array }[]
  picked: { name: string, data: Uint8Array }[]
  // 파일 고르기: 양쪽에 같은 파일을 준다
  pickNext: (name: string, data: Uint8Array) => void
  answer: (value: string) => Promise<void>
}

interface PairOptions {
  // 원본이 고른 캐릭터 번호
  selectedChar?: number
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

async function pair(dbExtra: Record<string, unknown> = {}, options: PairOptions = {}): Promise<Pair> {
  parityIds.reset()
  const originalDb = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [], useLegacyGUI: false, hypaModel: 'custom', hideAllImages: true, usePlainFetch: true, ...dbExtra })
  const assets = { o: new MemoryAssetStore(), p: new MemoryAssetStore() }
  await installOriginalAssetStore(assets.o)
  const stores = await import('src/ts/stores.svelte')
  stores.selectedCharID.set(options.selectedChar ?? -1)
  mounted = await mountOriginal(Original, {})
  const wrap = document.createElement('div')
  document.body.appendChild(wrap)
  wrap.appendChild(mounted.host)
  wraps.push(wrap)
  mounted.host.className = 'flex flex-col'

  const t = await createProjectView({ db: plain(originalDb) as Database, now: NOW })
  t.session.stores.selectedCharID.set(options.selectedChar ?? -1)
  const mineDb = t.db as unknown as Record<string, any>
  const press = createProjectPress(t)
  const downloads: { name: string, data: Uint8Array }[] = []
  const picked: { name: string, data: Uint8Array }[] = []
  const tokenizer = await import('src/ts/tokenizer')
  const http = {
    globalFetch: async (url: string, init?: { method?: string, headers?: Record<string, string> }) => {
      const res = await fetch(url, { method: init?.method, headers: init?.headers })
      const text = await res.text()
      let data: unknown = text
      try {
        data = JSON.parse(text)
      } catch {
        // 글 그대로
      }
      return { ok: res.ok, status: res.status, data: res.ok ? data : text, headers: {} }
    },
  } as unknown as HttpClient
  registerUiGuiActions(press.registry, { logger: t.logger })
  registerAccordionActions(press.registry, { logger: t.logger })
  const other = registerOtherBotSettingsActions(press.registry, {
    logger: t.logger,
    getDatabase: () => mineDb as unknown as Database,
    getLanguage: () => languageFor('en'),
    getFiles: () => ({
      downloadFile: async (f) => { downloads.push(f) },
      pickFiles: async () => picked.splice(0, 1),
    }),
    assets: assets.p.asCardAssetStore(),
    getHttp: () => http,
    getTokenCounters: () => ({ tokenize: tokenizer.tokenize, tokenizeAccurate: tokenizer.tokenizeAccurate }),
  })
  // 원본 onMount 의 첫 실행에 해당하는 일
  await other.open(t.session)

  // 원본의 {#await getMaxMemoryRatio()} 가 끝날 때까지 기다린다.
  const settle = async () => {
    await mounted!.settle()
    for (let i = 0; i < 150; i++) {
      const text = mounted!.host.textContent ?? ''
      const waiting = text.includes(en.hypaV3Settings.descriptionLabel) && !text.includes(en.hypaV3Settings.maxMemoryTokensRatioLabel) && !text.includes(en.hypaV3Settings.maxMemoryTokensRatioError)
      if (!waiting) {
        break
      }
      await sleep(20)
    }
    await mounted!.settle()
  }
  await settle()

  const render = async () => (await OtherBotSettings({}, t.ctx)).html
  const diff = async () => {
    mounted!.host.querySelectorAll('.segmented-indicator').forEach((el) => el.removeAttribute('style'))
    for (const el of Array.from(mounted!.host.querySelectorAll('*'))) {
      delete (el as unknown as Record<symbol, unknown>)[RAW_STYLE]
    }
    sortClasses(wrap)
    return formatDiffs(diffCanonical(canonicalizeElement(wrap, { skip: skipOriginalOnly }), canonicalize(sortClassesInHtml(`<div class="flex flex-col">${await render()}</div>`))))
  }
  const both = async (target: PressTarget, original: Pick<PressOptions, 'event' | 'nth' | 'value' | 'fields'> = {}, mine: PressOptions = original) => {
    pressOriginal(mounted!, target, original)
    await settle()
    await pressProject(press, await render(), target, mine)
    await settle()
  }
  return {
    original: mounted, originalDb, mineDb, other, press, t, render, diff, both, settle, errors: () => t.logger.errors, assets, downloads, picked,
    pickNext(name, data) {
      queueFileChoice(name, data)
      picked.push({ name, data })
    },
    async answer(value) {
      const alert = await import('src/ts/alert')
      alert.alertStore.set({ type: 'none', msg: value })
      t.session.stores.alertStore.set({ type: 'none', msg: value })
      await mounted!.settle()
      for (let i = 0; i < 6; i++) {
        await sleep(5)
      }
    },
  }
}

const tab = (p: Pair, name: string) => p.both(exact(name))
const typeInto = (p: Pair, target: PressTarget, value: string, nth?: number) => p.both(target, { event: 'input', value, nth }, { event: 'input', value, nth })
const selectBy = (p: Pair, nth: number, value: string) => p.both(select, { event: 'change', value, nth }, { event: 'change', value, nth })
// 체크 칸을 누른다. 원본은 누르면 뒤집히므로, 누른 뒤의 값(value)이 지금 값과 반대인지 먼저 확인한다.
const toggleBox = (p: Pair, target: PressTarget, value: boolean, nth?: number) => {
  const found = Array.from(p.original.host.querySelectorAll('*')).filter((el) => (typeof target === 'string' ? false : target(el)))
  const el = found[nth ?? 0] as HTMLInputElement | undefined
  expect(el, '체크 칸을 찾지 못했다').toBeTruthy()
  expect(!el!.checked, '누른 뒤의 값이 지금 값과 같다(이미 그 값이다)').toBe(value)
  return p.both(target, { event: 'click', nth }, { event: 'change', value, nth })
}
const same = (p: Pair, ...fields: string[]) => {
  for (const f of fields) {
    expect(plain(p.mineDb[f]), `DB.${f}`).toEqual(plain(p.originalDb[f]))
  }
}

describe('OtherBotSettings: 하위 메뉴(원본 submenu)', () => {
  it('새 화면은 긴 기억 탭이다. 탭을 누르면 TTS, 감정 그림, 그림 생성이 나온다', async () => {
    const p = await pair()
    expect(await p.diff()).toBe('')
    for (const name of ['TTS', en.emotionImage, en.imageGeneration, en.longTermMemory]) {
      await tab(p, name)
      expect(await p.diff()).toBe('')
    }
    expect(p.errors()).toEqual([])
  }, 120_000)

  it('옛 화면(옛 GUI)은 칸 넷을 한꺼번에 그린다. 칸을 열면 안쪽이 나온다', async () => {
    const p = await pair({ useLegacyGUI: true })
    expect(await p.diff()).toBe('')
    for (const name of [en.imageGeneration, 'TTS', en.emotionImage, en.longTermMemory]) {
      await tab(p, name)
      expect(await p.diff()).toBe('')
    }
    expect(p.errors()).toEqual([])
  }, 120_000)
})

describe('OtherBotSettings: 그림 생성 공급자마다 칸이 원본과 같다', () => {
  const providers: [string, Record<string, unknown>][] = [
    ['없음', { sdProvider: '' }],
    ['WebUI', { sdProvider: 'webui' }],
    ['WebUI + Hires', { sdProvider: 'webui', sdConfig: { width: 512, height: 512, sampler_name: 'Euler a', script_name: '', denoising_strength: 0.7, enable_hr: true, hr_scale: 1.25, hr_upscaler: 'Latent' } }],
    ['NovelAI(기본)', { sdProvider: 'novelai' }],
    ['Dall-E', { sdProvider: 'dalle' }],
    ['Stability(ultra)', { sdProvider: 'stability', stabilityModel: 'ultra' }],
    ['Stability(core: 스타일 선택)', { sdProvider: 'stability', stabilityModel: 'core', stabllityStyle: 'anime' }],
    ['Fal', { sdProvider: 'fal', falModel: 'fal-ai/flux/dev' }],
    ['Fal(lora)', { sdProvider: 'fal', falModel: 'fal-ai/flux-lora', falLora: 'https://lora', falLoraScale: 1.5 }],
    ['ComfyUI', { sdProvider: 'comfyui' }],
    ['ComfyUI(옛)', { sdProvider: 'comfy' }],
    ['Imagen 4', { sdProvider: 'Imagen', ImagenModel: 'imagen-4.0-generate-001' }],
    ['Imagen 3', { sdProvider: 'Imagen', ImagenModel: 'imagen-3.0-generate-002' }],
    ['OpenAI 호환', { sdProvider: 'openai-compat' }],
    ['WaveSpeed', { sdProvider: 'wavespeed' }],
  ]
  for (const [name, dbExtra] of providers) {
    it(name, async () => {
      const p = await pair(dbExtra)
      await tab(p, en.imageGeneration)
      expect(await p.diff()).toBe('')
    }, 120_000)
  }

  it('공급자를 고르면 칸이 바뀐다(옛 ComfyUI 선택지는 지금 공급자일 때만 있다)', async () => {
    const p = await pair({ sdProvider: '' })
    await tab(p, en.imageGeneration)
    for (const value of ['webui', 'novelai', 'dalle', 'stability', 'fal', 'comfyui', 'Imagen', 'openai-compat', 'wavespeed', '']) {
      await selectBy(p, 0, value)
      same(p, 'sdProvider')
      expect(await p.diff()).toBe('')
    }
    expect(p.errors()).toEqual([])
  }, 120_000)
})

describe('OtherBotSettings: 그림 생성 입력', () => {
  it('WebUI 칸을 고친다', async () => {
    const p = await pair({ sdProvider: 'webui' })
    await tab(p, en.imageGeneration)
    await typeInto(p, placeholder('https://...'), 'http://x <y>')
    const num = (el: Element) => el.tagName === 'INPUT' && el.getAttribute('type') === 'number'
    await typeInto(p, num, '30', 0)
    await typeInto(p, num, '7', 1)
    await typeInto(p, num, '768', 2)
    await typeInto(p, num, '', 3)
    await typeInto(p, (el) => el.tagName === 'INPUT' && el.getAttribute('type') === 'text', 'DPM', 1)
    same(p, 'webUiUrl', 'sdSteps', 'sdCFG', 'sdConfig')
    expect(await p.diff()).toBe('')
    await toggleBox(p, boxNamed('Enable Hires'), true)
    expect(await p.diff()).toBe('')
    await typeInto(p, num, '4', 4)
    await typeInto(p, (el) => el.tagName === 'INPUT' && el.getAttribute('type') === 'text', 'ESRGAN', 2)
    same(p, 'sdConfig')
    expect(await p.diff()).toBe('')
    expect(p.errors()).toEqual([])
  }, 120_000)

  it('NovelAI: 모델, 크기, 표집기, 참조 방식, 체크 칸이 모델마다 달라진다', async () => {
    const p = await pair({ sdProvider: 'novelai' })
    await tab(p, en.imageGeneration)
    for (const model of [
      'nai-diffusion-5-full', 'nai-diffusion-4-5-full', 'nai-diffusion-4-full', 'nai-diffusion-4-curated-preview', 'nai-diffusion-3', 'nai-diffusion-furry-3', 'nai-diffusion-4-5-curated',
    ]) {
      await selectBy(p, 1, model)
      same(p, 'NAIImgModel')
      expect(await p.diff()).toBe('')
    }
    // 4.5 모델이면 참조 방식에 character 가 있다
    await selectBy(p, 4, 'character')
    same(p, 'NAIImgConfig')
    expect(await p.diff()).toBe('')
    await toggleBox(p, boxNamed('Style Aware'), true)
    await selectBy(p, 4, 'vibe')
    expect(await p.diff()).toBe('')
    await selectBy(p, 4, '')
    await toggleBox(p, boxNamed('Variety+'), true)
    await toggleBox(p, boxNamed('Enable I2I'), true)
    expect(await p.diff()).toBe('')
    await selectBy(p, 1, 'nai-diffusion-3')
    await toggleBox(p, boxNamed('Use DYN'), true)
    await toggleBox(p, boxNamed('Decrisp'), true)
    await selectBy(p, 2, 'ddim_v3')
    expect(await p.diff()).toBe('')
    same(p, 'NAIImgConfig', 'NAII2I')
    expect(p.errors()).toEqual([])
  }, 180_000)

  it('NovelAI: 입력 칸', async () => {
    const p = await pair({ sdProvider: 'novelai' })
    await tab(p, en.imageGeneration)
    await typeInto(p, placeholder('https://image.novelai.net'), 'https://nai.test')
    await typeInto(p, placeholder('pst-...'), 'pst-key')
    const num = (el: Element) => el.tagName === 'INPUT' && el.getAttribute('type') === 'number'
    for (const [i, v] of ['640', '960', '30', '6.5', '0.4'].entries()) {
      await typeInto(p, num, v, i)
    }
    await selectBy(p, 3, 'exponential')
    same(p, 'NAIImgUrl', 'NAIApiKey', 'NAIImgConfig')
    expect(await p.diff()).toBe('')
  }, 120_000)

  it('다른 공급자의 칸을 고친다(Dall-E, Stability, Fal, Imagen, OpenAI 호환, ComfyUI)', async () => {
    const dalle = await pair({ sdProvider: 'dalle' })
    await tab(dalle, en.imageGeneration)
    await typeInto(dalle, placeholder('sk-...'), 'sk-1')
    await selectBy(dalle, 1, 'hd')
    same(dalle, 'openAIKey', 'dallEQuality')
    expect(await dalle.diff()).toBe('')

    const stability = await pair({ sdProvider: 'stability', stabilityModel: 'ultra' })
    await tab(stability, en.imageGeneration)
    await typeInto(stability, placeholder('...'), 'stab-key')
    await selectBy(stability, 1, 'core')
    expect(await stability.diff()).toBe('')
    await selectBy(stability, 2, 'origami')
    same(stability, 'stabilityKey', 'stabilityModel', 'stabllityStyle')
    expect(await stability.diff()).toBe('')

    const fal = await pair({ sdProvider: 'fal', falModel: 'fal-ai/flux/dev' })
    await tab(fal, en.imageGeneration)
    await typeInto(fal, placeholder('...'), 'fal-key')
    await selectBy(fal, 1, 'fal-ai/flux-lora')
    expect(await fal.diff()).toBe('')
    await typeInto(fal, (el) => el.tagName === 'INPUT' && el.getAttribute('type') === 'text', 'https://l <1>', 1)
    same(fal, 'falToken', 'falModel', 'falLora')
    expect(await fal.diff()).toBe('')

    const imagen = await pair({ sdProvider: 'Imagen', ImagenModel: 'imagen-3.0-generate-002' })
    await tab(imagen, en.imageGeneration)
    await typeInto(imagen, placeholder('...'), 'g-key')
    await selectBy(imagen, 1, 'imagen-4.0-ultra-generate-001')
    expect(await imagen.diff()).toBe('')
    await selectBy(imagen, 2, '2K')
    await selectBy(imagen, 3, '9:16')
    await selectBy(imagen, 4, 'dont_allow')
    same(imagen, 'google', 'ImagenModel', 'ImagenImageSize', 'ImagenAspectRatio', 'ImagenPersonGeneration')
    expect(await imagen.diff()).toBe('')

    const compat = await pair({ sdProvider: 'openai-compat' })
    await tab(compat, en.imageGeneration)
    await typeInto(compat, placeholder('https://api.example.com/v1/images/generations'), 'https://c.test')
    await typeInto(compat, placeholder('sk-...'), 'sk-c')
    await typeInto(compat, placeholder('dall-e-3'), 'model <m>')
    await selectBy(compat, 1, '512x512')
    await selectBy(compat, 2, 'high')
    same(compat, 'openaiCompatImage')
    expect(await compat.diff()).toBe('')

    const comfy = await pair({ sdProvider: 'comfyui' })
    await tab(comfy, en.imageGeneration)
    await typeInto(comfy, placeholder('http://127.0.0.1:8188'), 'http://c:1')
    await p0(comfy)
    same(comfy, 'comfyUiUrl', 'comfyConfig')
    expect(await comfy.diff()).toBe('')

    const legacy = await pair({ sdProvider: 'comfy' })
    await tab(legacy, en.imageGeneration)
    await typeInto(legacy, placeholder('valid ComfyUI API json (Enable Dev mode Options in ComfyUI)'), '{"a":1}')
    await typeInto(legacy, placeholder('eg. 1, 3, etc'), '5', 0)
    await typeInto(legacy, placeholder('eg. text'), 'txt', 0)
    await typeInto(legacy, placeholder('eg. 1, 3, etc'), '6', 1)
    await typeInto(legacy, placeholder('eg. text'), 'neg', 1)
    same(legacy, 'comfyConfig')
    expect(await legacy.diff()).toBe('')
    expect(dalle.errors().concat(stability.errors(), fal.errors(), imagen.errors(), compat.errors(), comfy.errors(), legacy.errors())).toEqual([])
  }, 240_000)
})

// ComfyUI 칸의 글칸과 시간 제한 칸을 고친다
async function p0(p: Pair) {
  await p.both((el) => el.tagName === 'TEXTAREA', { event: 'input', value: '{"k":1}' }, { event: 'input', value: '{"k":1}' })
  await p.both((el) => el.tagName === 'TEXTAREA', { event: 'change', value: '{"k":1}' }, { event: 'change', value: '{"k":1}' })
  await p.both((el) => el.tagName === 'INPUT' && el.getAttribute('type') === 'number', { event: 'input', value: '90' }, { event: 'input', value: '90' })
}

describe('OtherBotSettings: TTS와 감정 그림', () => {
  it('TTS 칸을 고친다', async () => {
    const p = await pair({ ttsAutoSpeech: false })
    await tab(p, 'TTS')
    expect(await p.diff()).toBe('')
    await toggleBox(p, boxNamed('Auto Speech'), true)
    const text = (el: Element) => el.tagName === 'INPUT' && el.getAttribute('type') === 'text'
    for (const [i, v] of ['eleven', 'http://vox', 'sk-oai', 'pst-nai', 'hf_x', 'fish'].entries()) {
      await typeInto(p, text, v, i)
    }
    same(p, 'ttsAutoSpeech', 'elevenLabKey', 'voicevoxUrl', 'openAIKey', 'NAIApiKey', 'huggingfaceKey', 'fishSpeechKey')
    expect(await p.diff()).toBe('')
    expect(p.errors()).toEqual([])
  }, 120_000)

  it('감정 그림: 방법을 고른다', async () => {
    const p = await pair({ emotionProcesser: 'submodel' })
    await tab(p, en.emotionImage)
    expect(await p.diff()).toBe('')
    await selectBy(p, 0, 'embedding')
    same(p, 'emotionProcesser')
    expect(await p.diff()).toBe('')
    await selectBy(p, 0, 'submodel')
    same(p, 'emotionProcesser')
    expect(await p.diff()).toBe('')
  }, 120_000)
})

const num = (el: Element) => el.tagName === 'INPUT' && el.getAttribute('type') === 'number'
const sliderEl = (el: Element) => el.getAttribute('role') === 'slider'
const textBox = (el: Element) => el.tagName === 'INPUT' && el.getAttribute('type') === 'text'
const iconButton = (nth: number) => (el: Element) => el.tagName === 'BUTTON' && el.className.includes('mr-2 text-textcolor2') && el.closest('div.flex.items-center.mb-8') !== null && Array.from(el.closest('div.flex.items-center.mb-8')!.querySelectorAll('button')).indexOf(el as HTMLButtonElement) === nth

describe('OtherBotSettings: 긴 기억', () => {
  const gpt = { aiModel: 'gpt4o', subModel: 'gpt4o_mini' }
  const hypa = { hypaV3: true, hypav2: false, hanuraiEnable: false, supaModelType: 'none', memoryAlgorithmType: 'hypaMemoryV3' }
  const char = { type: 'character', name: 'Alice', desc: 'a description {{char}}', personality: 'kind', scenario: 'a place', globalLore: [{ content: 'lore line\n@@x\nmore', key: 'k', comment: '', insertorder: 1, alwaysActive: true, selective: false, secondkey: '' }], chats: [], chatPage: 0 }

  it('기억 방식 없음, HypaV3(고른 캐릭터가 없어 최대 비율을 못 센다)', async () => {
    const none = await pair({ hypaV3: false, hypav2: false, hanuraiEnable: false, supaModelType: 'none' })
    expect(await none.diff()).toBe('')
    const v3 = await pair(hypa)
    expect(await v3.diff()).toBe('')
    expect(v3.original.host.textContent).toContain(en.hypaV3Settings.maxMemoryTokensRatioError)
  }, 120_000)

  it('HypaV3: 고른 캐릭터와 프롬프트 템플릿이 있으면 최대 비율이 나온다', async () => {
    const p = await pair({ ...hypa, ...gpt, characters: [char], promptTemplate: [{ type: 'plain', type2: 'main', text: 'hello world', role: 'system' }], maxContext: 4000, maxResponse: 300, loreBookToken: 500 }, { selectedChar: 0 })
    expect(await p.diff()).toBe('')
    expect(p.original.host.textContent).toContain(en.hypaV3Settings.maxMemoryTokensRatioLabel)
    const input = Array.from(p.original.host.querySelectorAll('input[disabled]'))[0] as HTMLInputElement
    expect(Number(input.value)).toBeGreaterThan(0)
  }, 120_000)

  it('HypaV3: maxContext 가 0 이면 0', async () => {
    const p = await pair({ ...hypa, ...gpt, characters: [char], promptTemplate: [], maxContext: 0 }, { selectedChar: 0 })
    expect(await p.diff()).toBe('')
  }, 120_000)

  it('기억 방식을 바꾼다(없음 <-> HypaV3). 원본이 바꾸는 DB 칸이 같다', async () => {
    const p = await pair({ hypaV3: false, hypav2: false, hanuraiEnable: false, supaModelType: 'none', memoryAlgorithmType: 'none', characters: [char], promptTemplate: [] }, { selectedChar: 0 })
    await selectBy(p, 0, 'hypaV3')
    same(p, 'hypaV3', 'hypav2', 'hanuraiEnable', 'supaModelType', 'memoryAlgorithmType')
    expect(await p.diff()).toBe('')
    await selectBy(p, 0, 'none')
    same(p, 'hypaV3', 'hypav2', 'hanuraiEnable', 'supaModelType', 'memoryAlgorithmType')
    expect(await p.diff()).toBe('')
  }, 120_000)

  it('HypaV3 설정 칸을 고친다', async () => {
    const p = await pair({ ...hypa, ...gpt, characters: [char], promptTemplate: [] }, { selectedChar: 0 })
    await selectBy(p, 2, 'subModel')
    const areas = (el: Element) => el.tagName === 'TEXTAREA'
    for (const [nth, value] of [[0, 'sum <p>'], [1, 'resum']] as const) {
      await p.both(areas, { event: 'input', value, nth }, { event: 'input', value, nth })
      await p.both(areas, { event: 'change', value, nth }, { event: 'change', value, nth })
    }
    await typeInto(p, num, '8', 1)
    await typeInto(p, num, '5', 2)
    await typeInto(p, textBox, ' | ', 0)
    await toggleBox(p, boxNamed(en.hypaV3Settings.preserveOrphanedMemoryLabel), true)
    await toggleBox(p, boxNamed(en.hypaV3Settings.applyRegexScriptWhenRerollingLabel), true)
    await toggleBox(p, boxNamed(en.hypaV3Settings.doNotSummarizeUserMessageLabel), true)
    same(p, 'hypaV3Presets')
    expect(await p.diff()).toBe('')
    expect(p.errors()).toEqual([])
  }, 120_000)

  it('고급 설정 칸: 열고, 실험 구현을 켜고 끈다', async () => {
    const p = await pair({ ...hypa, ...gpt, characters: [char], promptTemplate: [] }, { selectedChar: 0 })
    await p.both(exact('Advanced Settings'))
    expect(await p.diff()).toBe('')
    await toggleBox(p, boxNamed(en.hypaV3Settings.enableSimilarityCorrectionLabel), true)
    await toggleBox(p, boxNamed('Always Toggle On'), true)
    await toggleBox(p, boxNamed('Use Experimental Implementation'), true)
    expect(await p.diff()).toBe('')
    const advanced = (el: Element) => el.tagName === 'INPUT' && el.getAttribute('type') === 'number'
    const before = Array.from(p.original.host.querySelectorAll('input[type=number]')).length
    await typeInto(p, advanced, '30', before - 4)
    await typeInto(p, advanced, '2', before - 3)
    await typeInto(p, advanced, '50', before - 2)
    await typeInto(p, advanced, '3', before - 1)
    same(p, 'hypaV3Presets')
    expect(await p.diff()).toBe('')
    await toggleBox(p, boxNamed('Use Experimental Implementation'), false)
    expect(await p.diff()).toBe('')
  }, 120_000)

  it('두 비율의 합이 1 을 넘으면 열 때 고친다(원본 $effect 의 첫 실행)', async () => {
    const preset = (sim: number, rec: number) => ({ name: 'P', settings: { similarMemoryRatio: sim, recentMemoryRatio: rec } })
    // 나머지 칸은 createHypaV3Preset 기본값으로 채운다: 원본 DB 의 기본 프리셋을 가져와 두 값만 바꾼다
    const base = await prepareOriginalDb({ language: 'en' })
    const mk = (sim: number, rec: number) => ({ name: 'P', settings: { ...plain(base.hypaV3Presets[0].settings), ...preset(sim, rec).settings } })
    for (const [sim, rec] of [[0.7, 0.6], [1.5, 0.2], [0.2, 1.4], [0, 0.9], [0.5, 0.5]] as const) {
      const p = await pair({ ...hypa, hypaV3Presets: [mk(sim, rec)], hypaV3PresetId: 0, characters: [char], promptTemplate: [] }, { selectedChar: 0 })
      same(p, 'hypaV3Presets')
      expect(await p.diff()).toBe('')
    }
  }, 180_000)

  it('비율 슬라이더를 움직이면 다른 비율이 따라 줄어든다(원본 $effect)', async () => {
    const p = await pair({ ...hypa, ...gpt, characters: [char], promptTemplate: [] }, { selectedChar: 0 })
    const sliders = (el: Element) => sliderEl(el)
    // 슬라이더 순서: memoryTokensRatio(0), extraSummarizationRatio(1), recentMemoryRatio(2), similarMemoryRatio(3)
    await p.both(sliders, { nth: 2, event: 'keydown', fields: { key: 'End' } }, { nth: 2, event: 'keydown', fields: { key: 'End' } })
    same(p, 'hypaV3Presets')
    expect(await p.diff()).toBe('')
    await p.both(sliders, { nth: 3, event: 'keydown', fields: { key: 'Home' } }, { nth: 3, event: 'keydown', fields: { key: 'Home' } })
    await p.both(sliders, { nth: 3, event: 'keydown', fields: { key: 'End' } }, { nth: 3, event: 'keydown', fields: { key: 'End' } })
    same(p, 'hypaV3Presets')
    expect(await p.diff()).toBe('')
    for (let i = 0; i < 3; i++) {
      await p.both(sliders, { nth: 2, event: 'keydown', fields: { key: 'ArrowRight' } }, { nth: 2, event: 'keydown', fields: { key: 'ArrowRight' } })
    }
    same(p, 'hypaV3Presets')
    expect(await p.diff()).toBe('')
    expect(p.errors()).toEqual([])
  }, 120_000)

  it('프리셋: 더하고, 고르고, 이름을 바꾸고, 지운다', async () => {
    const p = await pair({ ...hypa, ...gpt, characters: [char], promptTemplate: [] }, { selectedChar: 0 })
    await p.both(iconButton(0))
    same(p, 'hypaV3Presets', 'hypaV3PresetId')
    expect(await p.diff()).toBe('')
    await selectBy(p, 1, '0')
    same(p, 'hypaV3PresetId')
    expect(await p.diff()).toBe('')
    // 이름 바꾸기: 입력창에 새 이름
    await p.both(iconButton(1))
    await p.answer('Renamed <1>')
    same(p, 'hypaV3Presets')
    expect(await p.diff()).toBe('')
    await p.both(iconButton(1))
    await p.answer('   ')
    same(p, 'hypaV3Presets')
    // 지우기: 아니라고 하면 그대로, 예라고 하면 지운다
    await p.both(iconButton(2))
    await p.answer('no')
    same(p, 'hypaV3Presets', 'hypaV3PresetId')
    await p.both(iconButton(2))
    await p.answer('yes')
    same(p, 'hypaV3Presets', 'hypaV3PresetId')
    expect(await p.diff()).toBe('')
    // 하나뿐이면 지울 수 없다
    await p.both(iconButton(2))
    expect(p.t.session.stores.alertStore.get()).toMatchObject({ type: 'error', msg: 'There must be least one preset.' })
    expect(await p.diff()).toBe('')
    expect(p.errors().filter((e) => e[0] !== 'There must be least one preset.')).toEqual([])
  }, 180_000)

  it('프리셋을 내려받고 다시 가져온다', async () => {
    const p = await pair({ ...hypa, ...gpt, characters: [char], promptTemplate: [] }, { selectedChar: 0 })
    await p.both(iconButton(3))
    const fromOriginal = await takeDownloads()
    expect(fromOriginal.length).toBe(1)
    expect(p.downloads.length).toBe(1)
    expect(p.downloads[0].name).toBe(fromOriginal[0].name)
    expect(new TextDecoder().decode(p.downloads[0].data)).toBe(new TextDecoder().decode(fromOriginal[0].data))
    expect(p.t.session.stores.alertStore.get()).toMatchObject({ type: 'normal', msg: en.successExport })
    p.pickNext(fromOriginal[0].name, fromOriginal[0].data)
    await p.both(iconButton(4))
    same(p, 'hypaV3Presets', 'hypaV3PresetId')
    expect(p.mineDb.hypaV3Presets.length).toBe(2)
    expect(await p.diff()).toBe('')
    // 모양이 다른 파일은 아무것도 하지 않는다. 깨진 파일은 오류를 알린다.
    p.pickNext('other.json', new TextEncoder().encode(JSON.stringify({ type: 'other', data: {} })))
    await p.both(iconButton(4))
    same(p, 'hypaV3Presets')
    p.pickNext('bad.json', new TextEncoder().encode('{not json'))
    await p.both(iconButton(4))
    same(p, 'hypaV3Presets')
    expect(p.t.session.stores.alertStore.get().type).toBe('error')
    expect(await p.diff()).toBe('')
  }, 180_000)

  it('가져오는 프리셋의 이름과 설정은 createHypaV3Preset 규칙으로 채운다', async () => {
    const p = await pair({ ...hypa, ...gpt, characters: [char], promptTemplate: [] }, { selectedChar: 0 })
    const file = new TextEncoder().encode(JSON.stringify({ type: 'risu', ver: 1, data: { settings: { memoryTokensRatio: 0.3, maxChatsPerSummary: 'x', unknown: 1 } } }))
    p.pickNext('imp.json', file)
    await p.both(iconButton(4))
    same(p, 'hypaV3Presets', 'hypaV3PresetId')
    expect(p.mineDb.hypaV3Presets[1].name).toBe('Imported Preset')
    expect(await p.diff()).toBe('')
  }, 120_000)

  it('임베딩 사용자 지정 칸을 고친다', async () => {
    const p = await pair({ hypaCustomSettings: { url: 'http://e', key: 'k', model: 'm' } })
    expect(await p.diff()).toBe('')
    await typeInto(p, textBox, 'http://emb <1>', 0)
    await typeInto(p, textBox, 'secret', 1)
    await typeInto(p, textBox, 'text-embedding', 2)
    same(p, 'hypaCustomSettings')
    expect(await p.diff()).toBe('')
    expect(p.errors()).toEqual([])
  }, 120_000)
})

describe('OtherBotSettings: 파일을 쓰는 입력', () => {
  it('ComfyUI 워크플로 올리기: 올바른 JSON 과 틀린 JSON', async () => {
    const p = await pair({ sdProvider: 'comfyui' })
    await tab(p, en.imageGeneration)
    const upload = (el: Element) => el.tagName === 'BUTTON' && el.className.includes('hover:text-green-500') && el.closest('div.mt-2.mb-4.flex.items-center') !== null
    p.pickNext('wf.json', new TextEncoder().encode('{"1":{"class_type":"x"}}'))
    await p.both(upload)
    same(p, 'comfyConfig')
    expect(await p.diff()).toBe('')
    p.pickNext('bad.json', new TextEncoder().encode('{nope'))
    await p.both(upload)
    same(p, 'comfyConfig')
    expect(p.t.session.stores.alertStore.get()).toMatchObject({ type: 'error', msg: en.comfyWorkflowInvalidJson })
    expect(await p.diff()).toBe('')
  }, 120_000)

  it('NovelAI vibe: 올리고, 모델과 정보를 고르고, 지운다', async () => {
    const vibe = {
      version: 1, identifier: 'novelai-vibe-transfer', thumbnail: 'data:image/png;base64,AAAA',
      encodings: { v4full: { a: { params: { information_extracted: 1 } }, b: { params: { information_extracted: 0.5 } } }, 'v4-5full': { c: { params: { information_extracted: 0.7 } } } },
    }
    const p = await pair({ sdProvider: 'novelai', NAIImgModel: 'nai-diffusion-4-full', NAIImgConfig: { ...plain((await prepareOriginalDb({ language: 'en' })).NAIImgConfig), reference_mode: 'vibe' } })
    await tab(p, en.imageGeneration)
    expect(await p.diff()).toBe('')
    const uploadBox = (el: Element) => el.tagName === 'BUTTON' && el.className === 'mb-4'
    p.pickNext('v.naiv4vibe', new TextEncoder().encode(JSON.stringify(vibe)))
    await p.both(uploadBox)
    same(p, 'NAIImgConfig')
    expect(await p.diff()).toBe('')
    await selectBy(p, 5, 'v4-5full')
    same(p, 'NAIImgConfig')
    expect(await p.diff()).toBe('')
    await selectBy(p, 5, 'v4full')
    await selectBy(p, 6, '0.5')
    same(p, 'NAIImgConfig')
    expect(await p.diff()).toBe('')
    await p.both(sliderEl, { event: 'keydown', fields: { key: 'ArrowRight' } })
    same(p, 'NAIImgConfig')
    expect(await p.diff()).toBe('')
    await p.both(exact('Delete'))
    same(p, 'NAIImgConfig')
    expect(await p.diff()).toBe('')
    // 올바르지 않은 vibe 파일
    p.pickNext('w.naiv4vibe', new TextEncoder().encode(JSON.stringify({ version: 2 })))
    await p.both(uploadBox)
    expect(p.t.session.stores.alertStore.get()).toMatchObject({ type: 'error', msg: 'Invalid vibe file. Version must be 1.' })
    p.pickNext('x.naiv4vibe', new TextEncoder().encode('xx'))
    await p.both(uploadBox)
    same(p, 'NAIImgConfig')
    expect(p.t.session.stores.alertStore.get().type).toBe('error')
    expect(await p.diff()).toBe('')
  }, 180_000)

  it('NovelAI 캐릭터 참조와 I2I 그림: 올리고 지운다', async () => {
    const p = await pair({ sdProvider: 'novelai', NAIImgModel: 'nai-diffusion-4-5-full', NAII2I: true, NAIImgConfig: { ...plain((await prepareOriginalDb({ language: 'en' })).NAIImgConfig), reference_mode: 'character' } })
    await tab(p, en.imageGeneration)
    expect(await p.diff()).toBe('')
    const bytes = new Uint8Array([137, 80, 78, 71, 1, 2, 3])
    const pickers = (el: Element) => el.tagName === 'BUTTON' && el.className === 'mb-2'
    p.pickNext('c.png', bytes)
    await p.both(pickers, { nth: 0 }, { nth: 0 })
    p.pickNext('i.png', bytes)
    await p.both(pickers, { nth: 1 }, { nth: 1 })
    same(p, 'NAIImgConfig')
    expect(p.mineDb.NAIImgConfig.character_base64image).toBe(Buffer.from(bytes).toString('base64'))
    expect(await p.diff()).toBe('')
    await p.both(exact('Delete'), { nth: 0 }, { nth: 0 })
    await p.both(exact('Delete'), { nth: 0 }, { nth: 0 })
    same(p, 'NAIImgConfig')
    expect(await p.diff()).toBe('')
  }, 180_000)
})

describe('OtherBotSettings: WaveSpeed', () => {
  const lorasOf = (p: Pair) => plain(p.mineDb.wavespeedImage.loras)

  it('열 때 LoRA 효과가 DB 의 loras 를 비운다. 키가 없으면 모델 목록을 못 받는다', async () => {
    const p = await pair({ sdProvider: 'wavespeed', wavespeedImage: { key: '', model: '', loras: [{ path: 'x', scale: 1 }], reference_mode: '', reference_image: '', reference_base64image: '' } })
    await tab(p, en.imageGeneration)
    same(p, 'wavespeedImage')
    expect(await p.diff()).toBe('')
    await p.both(exact('Refresh Models'))
    expect(p.t.session.stores.alertStore.get()).toMatchObject({ type: 'error', msg: 'WaveSpeed API Key not set' })
    expect(await p.diff()).toBe('')
  }, 120_000)

  it('모델 목록을 받고 고른다. LoRA, 참조 그림 칸이 모델에 따라 달라진다', async () => {
    const p = await pair({ sdProvider: 'wavespeed', wavespeedImage: { key: 'k', model: '', loras: [], reference_mode: '', reference_image: '', reference_base64image: '' } })
    await tab(p, en.imageGeneration)
    await p.both(exact('Refresh Models'))
    same(p, 'wavespeedImage')
    expect(p.t.session.stores.alertStore.get()).toMatchObject({ type: 'normal', msg: 'Successfully loaded 3 models' })
    expect(await p.diff()).toBe('')
    expect(requests.at(-1)?.auth).toBe('Bearer k')
    // 모델 검색
    await typeInto(p, placeholder('Search models...'), 'mid')
    expect(await p.diff()).toBe('')
    await typeInto(p, placeholder('Search models...'), '')
    for (const model of ['z/zeta', 'a/alpha', 'm/mid', '']) {
      await selectBy(p, 1, model)
      same(p, 'wavespeedImage')
      expect(await p.diff()).toBe('')
    }
    // LoRA 를 받는 모델에서 LoRA 칸을 채운다
    await selectBy(p, 1, 'm/mid')
    await typeInto(p, textBox, 'owner/model', 2)
    await p.both(sliderEl, { event: 'keydown', fields: { key: 'ArrowRight' }, nth: 0 }, { event: 'keydown', fields: { key: 'ArrowRight' }, nth: 0 })
    same(p, 'wavespeedImage')
    expect(lorasOf(p)).toEqual(plain(p.originalDb.wavespeedImage.loras))
    expect(await p.diff()).toBe('')
    // 참조 방식
    await selectBy(p, 2, 'image')
    expect(await p.diff()).toBe('')
    await selectBy(p, 2, 'character')
    expect(await p.diff()).toBe('')
    await selectBy(p, 2, 'image')
    const bytes = new Uint8Array([1, 2, 3, 4])
    p.pickNext('r.png', bytes)
    await p.both((el) => el.tagName === 'BUTTON' && el.className === 'mb-2')
    same(p, 'wavespeedImage')
    expect(p.mineDb.wavespeedImage.reference_base64image).toBe(Buffer.from(bytes).toString('base64'))
    expect(await p.diff()).toBe('')
    await p.both(exact('Delete'))
    same(p, 'wavespeedImage')
    expect(await p.diff()).toBe('')
    expect(p.errors()).toEqual([])
  }, 240_000)

  it('받기가 실패하면 오류를 알린다', async () => {
    const p = await pair({ sdProvider: 'wavespeed', wavespeedImage: { key: 'bad', model: 'saved/model', loras: [], reference_mode: '', reference_image: '', reference_base64image: '' } })
    await tab(p, en.imageGeneration)
    expect(await p.diff()).toBe('')
    await p.both(exact('Refresh Models'))
    expect(p.t.session.stores.alertStore.get()).toMatchObject({ type: 'error', msg: 'Failed to fetch WaveSpeed models' })
    expect(await p.diff()).toBe('')
  }, 120_000)
})
