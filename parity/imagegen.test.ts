// 이미지 생성 교차 확인: 원본(reference/src/ts/process/stableDiff.ts)을 실제로 실행해 이 프로젝트(src/engine/imagegen)와 비교한다.
// 같은 설정·같은 입력에 대해 (1) 바깥 서버가 받는 요청(주소, 메서드, 머리, 본문)과 그 횟수·순서, (2) 돌려준 값, (3) 던진 오류,
// (4) 감정 그림 저장(CharEmotion), (5) 뜬 알림과 순서, (6) 기다린 길이와 난수를 부른 횟수가 같은지 본다.
// 가짜로 바꾸는 것은 바깥 세계뿐이다: 네트워크(helpers/mediaOutside.ts. 원본 globalFetch 는 서버의 /proxy2 로 가고 가짜가 그 서버가 하는 일을 되돌려 기록한다),
// 서버 인증, 시계·기다림·난수(helpers/mediaTime.ts), 브라우저 그리기(helpers/mediaImage.ts), 알림(helpers/ui.ts), 저장소(helpers/assetStore.ts).
// 이 프로젝트 쪽 네트워크는 진짜 HttpClient(src/adapters/http)를 같은 가짜 fetch 위에 올렸다.
// stableDiff()가 부르는 AI 요청(requestChatData)은 다른 영역이라 양쪽에 같은 가짜(받은 인자를 기록하고 정해 둔 결과를 돌려줌)를 둔다.
import { get } from 'svelte/store'
import sharp from 'sharp'
import { zipSync } from 'fflate'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSharpImageProcessor } from '../src/adapters/image/sharpImageProcessor'
import { generateAIImage as projectGenerate } from '../src/engine/imagegen/generateAIImage'
import { stableDiff as projectStableDiff } from '../src/engine/imagegen/stableDiff'
import { applyImageOrientation as projectOrientation } from '../src/engine/imagegen/orientation'
import type { ImageGenContext } from '../src/engine/imagegen/types'
import { createOutside, installProxyAuthFake, type OutsideRequest, type OutsideResponse, type Responder } from './helpers/mediaOutside'
import { toChromiumErrorText } from './helpers/llmProvidersBrowserErrors'
import { installVirtualTime, makeFakeRandom } from './helpers/mediaTime'
import { installMediaImageFake } from './helpers/mediaImage'
import { loadFreshOriginalGraph } from './helpers/mediaFresh'
import { makeProjectHttp, makeProjectNotices, originalNotices, settle, toU8 } from './helpers/mediaCommon'
import { MemoryAssetStore } from './helpers/assetStore'
import { installOriginalAssetStore, prepareOriginalDb } from './helpers/originalDb'
import { alertHistory, installAlertFake } from './helpers/ui'

// fflate 는 브라우저 판(esm/browser.js)이 불려 비동기 압축 풀기가 Web Worker 를 쓰는데 happy-dom 에는 Worker 가 없고, setup.ts 가 불러올 때 붙잡아 둔 queueMicrotask 를 간직해 콜백이 영영 불리지 않는다.
// 같은 라이브러리의 Node 판(require 로 불러오면 lib/node.cjs, worker_threads 사용)으로 바꿔 끼운다. 원본 processZip(reference/src/ts/process/processzip.ts:19-44)과 이 프로젝트 processZip 이 같은 것을 쓴다.
vi.mock('fflate', async () => {
  const { createRequire } = await import('node:module')
  return createRequire(import.meta.url)('fflate')
})

// lodash 의 random 은 불러올 때의 Math.random 을 붙잡아 두어 바꿀 수 없다(원본 stableDiff.ts:10 의 import). 난수는 바깥 세계이므로,
// 정수 둘을 받을 때의 lodash 식(node_modules/lodash/_baseRandom.js: lower + floor(random * (upper - lower + 1)))을 부른 시점의 Math.random 으로 계산하게 한다.
vi.mock('lodash/random', () => ({ default: (lower: number, upper: number) => lower + Math.floor(Math.random() * (upper - lower + 1)) }))

const fakeRandom = makeFakeRandom()
// 원본 stableDiff 를 불러오기 전에 Math.random 을 정해 둔 수열로 바꾼다.
const nativeRandom = Math.random
Math.random = () => fakeRandom.next()

await loadFreshOriginalGraph()
const origSd = await import('src/ts/process/stableDiff')
const origRequest = await import('src/ts/process/request/request')
const origStores = await import('src/ts/stores.svelte')
const origDbModule = await import('src/ts/storage/database.svelte')
const origCards = await import('src/ts/characterCards')

const time = installVirtualTime()
const store = new MemoryAssetStore()
const outside = createOutside(() => ({ status: 500, text: 'no responder' }))
const savedFetch = globalThis.fetch
let restoreAuth = () => {}
let restoreImage = () => {}

beforeAll(async () => {
  await installAlertFake()
  await installOriginalAssetStore(store)
  restoreAuth = await installProxyAuthFake()
  restoreImage = installMediaImageFake()
})
afterAll(() => {
  restoreAuth()
  restoreImage()
  time.restore()
  Math.random = nativeRandom
})
beforeEach(() => {
  vi.stubGlobal('fetch', outside.fetch)
})
afterEach(() => {
  vi.stubGlobal('fetch', savedFetch)
})

// ---- 재료 ----
const solid = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: { r: 200, g: 30, b: 60 } } })
const img: Record<string, Uint8Array> = {}
beforeAll(async () => {
  img.png = new Uint8Array(await solid(100, 50).png().toBuffer())
  img.small = new Uint8Array(await solid(8, 6).png().toBuffer())
})
const b64 = (u: Uint8Array) => Buffer.from(u).toString('base64')

// ---- 응답 만들기 ----
type Match = string | RegExp | ((r: OutsideRequest) => boolean)
function matches(m: Match, r: OutsideRequest): boolean {
  if (typeof m === 'string') return r.url.startsWith(m)
  if (m instanceof RegExp) return m.test(r.url)
  return m(r)
}
// 주소에 맞는 첫 길의 응답. 응답이 배열이면 부를 때마다 앞에서부터 하나씩(마지막은 되풀이).
function route(table: [Match, OutsideResponse | OutsideResponse[] | ((r: OutsideRequest) => OutsideResponse)][]): Responder & { reset(): void } {
  const counters = new Map<number, number>()
  const responder = (req: OutsideRequest) => {
    for (let i = 0; i < table.length; i++) {
      const [m, res] = table[i]
      if (!matches(m, req)) continue
      if (typeof res === 'function') return res(req)
      if (Array.isArray(res)) {
        const n = counters.get(i) ?? 0
        counters.set(i, n + 1)
        return res[Math.min(n, res.length - 1)]
      }
      return res
    }
    return { status: 404, text: 'no route ' + req.url }
  }
  return Object.assign(responder, { reset: () => counters.clear() })
}
const j = (json: unknown, status = 200, headers: Record<string, string> = {}): OutsideResponse => ({ status, json, headers })
const zipOf = (name: string, data: Uint8Array) => zipSync({ [name]: data })

// ---- 양쪽을 같은 모양으로 돌리는 틀 ----
interface ChatFake {
  // requestChatData 가 돌려줄 결과
  result: { type: string; result: string }
}
interface Scenario {
  db: Record<string, any>
  responder: Responder
  char?: Record<string, any>
  prompt?: string
  neg?: string
  returnSdData?: string
  options?: { orientation?: 'landscape' | 'portrait' }
  assets?: Record<string, Uint8Array>
  // stableDiff() 를 부르는 경우의 채팅 글과 AI 요청 결과
  chat?: { prompt: string } & ChatFake
  // 원본이 Node 위에서 스스로 만든 오류 글을 Chromium 의 글로 바꿔(helpers/llmProvidersBrowserErrors.ts) 비교한다. 이 프로젝트는 Chromium 글을 낸다(AGENTS.md '순수 서버 기반이라서 생기는 차이').
  chromiumText?: boolean
}

interface Outcome {
  result: unknown
  requests: OutsideRequest[]
  notices: { type: string; msg: string }[]
  emotions: Record<string, unknown>
  sleeps: number[]
  randomCalls: number
  chatCalls: unknown[]
}

function makeChar(over: Record<string, any> = {}) {
  return {
    type: 'character',
    chaId: 'cha-1',
    image: 'assets/char.png',
    newGenData: { instructions: 'make a prompt', prompt: 'masterpiece, {{slot}}, best quality', negative: 'lowres' },
    ...over,
  }
}

function resetWorld(s: Scenario) {
  outside.reset()
  ;(s.responder as any).reset?.()
  outside.setResponder(s.responder)
  time.reset()
  fakeRandom.reset()
  store.map.clear()
  for (const [k, v] of Object.entries(s.assets ?? {})) store.map.set(k, v)
  origStores.CharEmotion.set({})
}

async function runOriginal(s: Scenario): Promise<Outcome> {
  await prepareOriginalDb(structuredClone(s.db))
  resetWorld(s)
  outside.setSide('original')
  const mark = alertHistory.length
  const chatCalls: unknown[] = []
  const spy = vi.spyOn(origRequest, 'requestChatData').mockImplementation((async (args: any, mode: any) => {
    chatCalls.push({ formated: args.formated, temperature: args.temperature, maxTokens: args.maxTokens, bias: args.bias, useStreaming: args.useStreaming, noMultiGen: args.noMultiGen, chaId: args.currentChar?.chaId, mode })
    return s.chat!.result
  }) as any)
  try {
    const char = structuredClone(makeChar(s.char))
    const result = s.chat
      ? await settle(() => origSd.stableDiff(char as any, s.chat!.prompt))
      : await settle(() => origSd.generateAIImage(s.prompt ?? 'a (cat) \\(sitting\\)', char as any, s.neg ?? 'bad', s.returnSdData ?? '', s.options))
    return { result, requests: [...outside.requests], notices: originalNotices(mark), emotions: structuredClone(get(origStores.CharEmotion)) as any, sleeps: [...time.sleeps], randomCalls: fakeRandom.calls, chatCalls }
  } finally {
    spy.mockRestore()
  }
}

async function runProject(s: Scenario, db: any): Promise<Outcome> {
  resetWorld(s)
  outside.setSide('project')
  const notices = makeProjectNotices()
  const emotions: Record<string, unknown> = {}
  const chatCalls: unknown[] = []
  const ctx: ImageGenContext = {
    db,
    dialog: { alertError: (m) => notices.alertError(m) },
    http: makeProjectHttp(() => !!db.usePlainFetch),
    plainFetch: (url, init) => fetch(url, init as any) as any,
    clock: { now: () => Date.now() },
    random: { random: () => Math.random() },
    sleep: (ms) => new Promise<void>((r) => setTimeout(r, ms)),
    charEmotion: { set: (chaId, e) => { emotions[chaId] = e } },
    readImage: store.asCardAssetStore().readImage,
    image: createSharpImageProcessor(),
    hubUrl: origCards.hubURL,
  }
  const char = structuredClone(makeChar(s.char))
  const requestChat = (async (args: any, mode: any) => {
    chatCalls.push({ formated: args.formated, temperature: args.temperature, maxTokens: args.maxTokens, bias: args.bias, useStreaming: args.useStreaming, noMultiGen: args.noMultiGen, chaId: args.currentChar?.chaId, mode })
    return s.chat!.result
  }) as any
  const result = s.chat
    ? await settle(() => projectStableDiff(ctx, requestChat, char as any, s.chat!.prompt))
    : await settle(() => projectGenerate(ctx, s.prompt ?? 'a (cat) \\(sitting\\)', char as any, s.neg ?? 'bad', s.returnSdData ?? '', s.options))
  return { result, requests: [...outside.requests], notices: notices.list, emotions, sleeps: [...time.sleeps], randomCalls: fakeRandom.calls, chatCalls }
}

// 요청 본문 안의 PNG(base64)는 바이트가 아니라 그린 그림(크기와 화소)으로 비교한다. 두 쪽이 같은 그림을 그렸는지가 중요하다.
async function pngView(b: string): Promise<unknown> {
  const { data, info } = await sharp(Buffer.from(b, 'base64')).raw().toBuffer({ resolveWithObject: true })
  return { w: info.width, h: info.height, ch: info.channels, sum: createHashLite(data) }
}
function createHashLite(d: Buffer): string {
  let h = 2166136261
  for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619) >>> 0
  return `${h}:${d.length}`
}
async function normalizeImages(o: Outcome): Promise<void> {
  for (const r of o.requests) {
    const p = (r.body as any)?.parameters
    if (p?.director_reference_images) p.director_reference_images = await Promise.all(p.director_reference_images.map(pngView))
  }
}

async function compare(s: Scenario, name = ''): Promise<{ o: Outcome; p: Outcome }> {
  await prepareOriginalDb(structuredClone(s.db))
  const dbSnap = structuredClone(origDbModule.getDatabase({ snapshot: true })) as any
  const o = await runOriginal(s)
  const p = await runProject(s, dbSnap)
  await normalizeImages(o)
  await normalizeImages(p)
  expect(p.requests, `${name} 요청`).toEqual(o.requests)
  expect(p.result, `${name} 결과`).toEqual(s.chromiumText ? toChromiumErrorText(o.result) : o.result)
  expect(p.notices, `${name} 알림`).toEqual(s.chromiumText ? toChromiumErrorText(o.notices) : o.notices)
  expect(p.emotions, `${name} 감정 그림`).toEqual(o.emotions)
  expect(p.sleeps, `${name} 기다림`).toEqual(o.sleeps)
  expect(p.randomCalls, `${name} 난수 횟수`).toEqual(o.randomCalls)
  expect(p.chatCalls, `${name} AI 요청`).toEqual(o.chatCalls)
  return { o, p }
}

// ---- 공급자가 없을 때와 모르는 값 ----
describe('공급자 고르기', () => {
  it("sdProvider 가 '' 이면 아무것도 보내지 않고 '' 를 돌려준다", async () => {
    const { o } = await compare({ db: { sdProvider: '' }, responder: route([]) })
    expect(o.requests).toEqual([])
    expect(o.result).toEqual({ ok: '' })
  })
  it('모르는 공급자 이름도 같다', async () => {
    const { o } = await compare({ db: { sdProvider: 'foo' }, responder: route([]) })
    expect(o.result).toEqual({ ok: '' })
  })
})

// ---- webui ----
describe('webui', () => {
  const ok = j({ images: ['QUJD', 'REVG'] })
  const db = { sdProvider: 'webui' }
  it('inlay, 정상', async () => {
    const { o } = await compare({ db, returnSdData: 'inlay', responder: route([['http://127.0.0.1:7860/sdapi/v1/txt2img', ok]]) })
    expect(o.requests.length).toBe(1)
  })
  it('감정 그림에 넣기, 정상', async () => {
    const { o } = await compare({ db, returnSdData: 'ret', responder: route([['http://127.0.0.1', ok]]) })
    expect(Object.keys(o.emotions)).toEqual(['cha-1'])
  })
  it('오류 응답(inlay, 아님)', async () => {
    await compare({ db, returnSdData: 'inlay', responder: route([['http://127.0.0.1', j({ error: 'bad' }, 500)]]) })
    await compare({ db, returnSdData: '', responder: route([['http://127.0.0.1', j({ error: 'bad' }, 422)]]) })
  })
  it('JSON 이 아닌 응답과 던지는 네트워크 오류', async () => {
    await compare({ db, returnSdData: 'inlay', responder: route([['http://127.0.0.1', { status: 200, text: '<html>x</html>' }]]) })
    // 원본은 브라우저 fetch(stableDiff.ts:73 globalFetch → globalApi.svelte.ts:845 knownHostes 라 plain fetch)라 처음부터 Chromium 의 오류를 받는다.
    const { o } = await compare({ db, returnSdData: '', responder: () => ({ networkFailure: true }) })
    expect(o.notices).toEqual([{ type: 'error', msg: '"TypeError: Failed to fetch"' }])
  })
  it('설정 변형: 해상도, 샘플러, 고해상도 보정, 다른 주소', async () => {
    await compare({
      db: { sdProvider: 'webui', webUiUrl: 'http://10.0.0.5:9000/some/path?x=1', sdSteps: 12, sdCFG: 3.5, sdConfig: { width: 640, height: 384, sampler_name: 'DPM++', script_name: '', denoising_strength: 0.3, enable_hr: true, hr_scale: 2, hr_upscaler: 'R-ESRGAN' } },
      responder: route([['http://10.0.0.5:9000', ok]]),
      returnSdData: 'inlay',
    })
  })
  it('주소가 올바르지 않으면 같은 오류로 끝난다', async () => {
    await compare({ db: { sdProvider: 'webui', webUiUrl: 'not a url' }, responder: route([]) })
  })
  it('프롬프트에 인용·특수 글자', async () => {
    await compare({ db, prompt: '한국어 "quote" \n 줄바꿈 \\(x\\)', neg: '', returnSdData: 'inlay', responder: route([['http://127.0.0.1', ok]]) })
  })
})

// ---- NovelAI ----
describe('novelai', () => {
  const zipOk = { status: 200, bytes: zipOf('image_0.png', new Uint8Array([137, 80, 78, 71, 1, 2, 3])) }
  const base = { sdProvider: 'novelai' }
  const models = ['nai-diffusion-3', 'nai-diffusion-furry-3', 'nai-diffusion-2', 'nai-diffusion-4-full', 'nai-diffusion-4-curated-preview', 'nai-diffusion-4-5-full', 'nai-diffusion-4-5-curated']
  for (const model of models) {
    it(`모델 ${model}: 요청 본문과 난수`, async () => {
      const { o } = await compare({ db: { ...base, NAIImgModel: model }, returnSdData: 'inlay', responder: route([['https://image.novelai.net', zipOk]]) })
      expect(o.randomCalls).toBe(2)
    })
  }
  it('감정 그림에 넣기와 반환값', async () => {
    await compare({ db: base, returnSdData: 'ret', responder: route([['https://image.novelai.net', zipOk]]) })
  })
  it('zip 에 그림이 없거나 zip 이 아닌 응답', async () => {
    await compare({ db: base, returnSdData: 'inlay', responder: route([['https://', { status: 200, bytes: zipOf('a.txt', toU8('x')) }]]) })
    await compare({ db: base, returnSdData: '', responder: route([['https://', { status: 200, bytes: toU8('not a zip') }]]) })
  })
  it('오류 응답(글 바이트)', async () => {
    await compare({ db: base, returnSdData: 'inlay', responder: route([['https://', { status: 401, bytes: toU8('{"statusCode":401}') }]]) })
    await compare({ db: base, returnSdData: '', responder: route([['https://', { status: 500, bytes: toU8('boom') }]]) })
  })
  it('방향: landscape, portrait', async () => {
    await compare({ db: base, options: { orientation: 'landscape' }, returnSdData: 'inlay', responder: route([['https://', zipOk]]) })
    await compare({ db: base, options: { orientation: 'portrait' }, returnSdData: 'inlay', responder: route([['https://', zipOk]]) })
  })
  it('variety_plus: 모델마다 skip_cfg_above_sigma', async () => {
    for (const model of ['nai-diffusion-3', 'nai-diffusion-4-full', 'nai-diffusion-4-5-full', 'nai-diffusion-4-5-curated', 'nai-diffusion-2']) {
      await compare({ db: { ...base, NAIImgModel: model, NAIImgConfig: nai({ variety_plus: true }) }, returnSdData: 'inlay', responder: route([['https://', zipOk]]) }, model)
    }
  })
  it('바이브 참조', async () => {
    const vibe = {
      encodings: {
        v4full: { a: { encoding: 'ENC-A', params: { information_extracted: 1 } }, b: { encoding: 'ENC-B', params: { information_extracted: 0.5 } } },
        'v4-5full': { c: { encoding: 'ENC-C', params: { information_extracted: 1 } } },
      },
    }
    for (const [model, over] of [
      ['nai-diffusion-4-full', {}],
      ['nai-diffusion-4-full', { vibe_model_selection: 'v4full', InfoExtracted: 0.5, reference_strength_multiple: [0.9] }],
      ['nai-diffusion-4-5-full', { reference_strength_multiple: [] }],
      ['nai-diffusion-4-5-curated', {}],
      ['nai-diffusion-3', {}],
    ] as const) {
      await compare({ db: { ...base, NAIImgModel: model, NAIImgConfig: nai({ reference_mode: 'vibe', vibe_data: vibe, ...over }) }, returnSdData: 'inlay', responder: route([['https://', zipOk]]) }, `${model} ${JSON.stringify(over)}`)
    }
  })
  it('캐릭터 참조: 캐릭터 그림을 읽어 크기를 맞춘다', async () => {
    const { o } = await compare({
      db: { ...base, NAIImgConfig: nai({ reference_mode: 'character', style_aware: true }) },
      assets: { 'assets/char.png': img.png },
      returnSdData: 'inlay',
      responder: route([['https://', zipOk]]),
    })
    expect((o.requests[0].body as any).parameters.director_reference_images.length).toBe(1)
  })
  it('캐릭터 참조: 직접 고른 그림, 그림 없음, 모델이 아님', async () => {
    await compare({
      db: { ...base, NAIImgConfig: nai({ reference_mode: 'character', character_image: 'x.png', character_base64image: b64(img.png) }) },
      returnSdData: 'inlay',
      responder: route([['https://', zipOk]]),
    })
    await compare({
      db: { ...base, NAIImgModel: 'nai-diffusion-4-full', NAIImgConfig: nai({ reference_mode: 'character' }) },
      assets: { 'assets/char.png': img.png },
      returnSdData: 'inlay',
      responder: route([['https://', zipOk]]),
    })
  })
  it('캐릭터 참조: 그릴 수 없는 그림은 원본이 영원히 끝나지 않는다. 서버판은 오류로 알리고 끝낸다(AGENTS.md 고치는 원본 결함, stableDiff.ts:276-279)', async () => {
    const s: Scenario = { db: { ...base, NAIImgConfig: nai({ reference_mode: 'character' }) }, returnSdData: 'inlay', responder: route([['https://', zipOk]]) }
    await prepareOriginalDb(structuredClone(s.db))
    const dbSnap = structuredClone(origDbModule.getDatabase({ snapshot: true })) as any
    const p = await runProject(s, dbSnap)
    expect(p.result).toEqual({ ok: false })
    expect(p.requests).toEqual([])
    expect(p.notices.length).toBe(1)
    expect(p.notices[0].type).toBe('error')
  })
  it('img2img: 캐릭터 그림, 직접 고른 그림, 그림 없음', async () => {
    const calls: Scenario[] = [
      { db: { ...base, NAII2I: true }, assets: { 'assets/char.png': img.png }, returnSdData: 'inlay', responder: route([['https://', zipOk]]) },
      { db: { ...base, NAII2I: true, NAIImgConfig: nai({ image: 'a.png', base64image: b64(img.small), strength: 0, noise: 0 }) }, returnSdData: 'inlay', responder: route([['https://', zipOk]]) },
      { db: { ...base, NAII2I: true }, returnSdData: 'inlay', responder: route([['https://', zipOk]]) },
    ]
    for (const c of calls) {
      const { o } = await compare(c)
      expect(o.randomCalls).toBeGreaterThanOrEqual(3)
    }
  })
  it('끝 주소를 바꾼 경우', async () => {
    await compare({ db: { ...base, NAIImgUrl: 'https://custom.example/gen' }, returnSdData: 'inlay', responder: route([['https://custom.example', zipOk]]) })
  })
})

function nai(over: Record<string, any>) {
  return {
    width: 832, height: 1216, sampler: 'k_euler', noise_schedule: 'native', steps: 28, scale: 5, cfg_rescale: 0.1, sm: true, sm_dyn: true,
    noise: 0, strength: 0.7, image: '', base64image: '', InfoExtracted: 1, autoSmea: false, use_coords: false, legacy_uc: false,
    variety_plus: false, decrisp: true, reference_mode: '', character_image: '', character_base64image: '', style_aware: false,
    v4_prompt: { caption: { base_caption: '', char_captions: [] }, use_coords: false, use_order: true },
    v4_negative_prompt: { caption: { base_caption: '', char_captions: [] }, legacy_uc: false },
    ...over,
  }
}

// ---- DALL-E ----
describe('dalle', () => {
  const base = { sdProvider: 'dalle', openAIKey: 'sk-oai' }
  const good = j({ data: [{ b64_json: 'QUJD' }] })
  it('정상(inlay, 감정 그림)과 화질 설정', async () => {
    await compare({ db: base, returnSdData: 'inlay', responder: route([['https://api.openai.com', good]]) })
    await compare({ db: { ...base, dallEQuality: 'hd' }, returnSdData: 'ret', responder: route([['https://api.openai.com', good]]) })
    await compare({ db: { ...base, dallEQuality: '' }, returnSdData: 'ret', responder: route([['https://api.openai.com', good]]) })
  })
  it('설정에서 바로 보내기를 켠 경우', async () => {
    await compare({ db: { ...base, usePlainFetch: true }, returnSdData: 'inlay', responder: route([['https://api.openai.com', good]]) })
    await compare({ db: { ...base, usePlainFetch: true }, returnSdData: '', responder: route([['https://api.openai.com', { status: 200, text: 'not json' }]]) })
  })
  it('그림이 없는 정상 응답', async () => {
    await compare({ db: base, returnSdData: 'inlay', responder: route([['https://', j({ data: [] })]]) })
    await compare({ db: base, returnSdData: '', responder: route([['https://', j({ data: [] })]]) })
  })
  it('오류 응답: 원본이 글이 아닌 값에 Buffer.from 을 불러 던지는 것도 같다', async () => {
    await compare({ db: base, returnSdData: 'inlay', responder: route([['https://', j({ error: { message: 'no' } }, 400)]]) })
    await compare({ db: base, returnSdData: '', responder: route([['https://', j({ error: { message: 'no' } }, 400)]]) })
    await compare({ db: base, returnSdData: '', responder: route([['https://', { status: 500, text: 'plain text error' }]]) })
  })
})

// ---- Stability ----
describe('stability', () => {
  const base = { sdProvider: 'stability', stabilityKey: 'stkey' }
  const png = { status: 200, bytes: new Uint8Array([137, 80, 78, 71, 9, 8, 7]), headers: { 'content-type': 'image/png' } }
  for (const [model, style] of [['sd3-large', ''], ['sd3-medium', ''], ['core', 'anime'], ['core', ''], ['ultra', 'ignored']] as const) {
    it(`모델 ${model} 스타일 '${style}'`, async () => {
      const { o } = await compare({ db: { ...base, stabilityModel: model, stabllityStyle: style }, returnSdData: 'ret', responder: route([['https://api.stability.ai', png]]) })
      expect(o.requests.length).toBe(1)
    })
  }
  it('inlay, 오류 응답, JSON 응답', async () => {
    await compare({ db: base, returnSdData: 'inlay', responder: route([['https://', png]]) })
    await compare({ db: base, returnSdData: 'inlay', responder: route([['https://', { status: 403, text: '{"errors":["x"]}' }]]) })
    await compare({ db: base, returnSdData: '', responder: route([['https://', { status: 200, text: '{"a":1}', headers: { 'content-type': 'application/json' } }]]) })
  })
  it('네트워크 오류', async () => {
    await compare({ db: base, returnSdData: '', responder: () => ({ throws: new TypeError('fetch failed') }) })
  })
})

// ---- ComfyUI ----
describe('comfy', () => {
  const workflow = JSON.stringify({
    '3': { inputs: { seed: 5, text: 'pos {{risu_prompt}}' }, class_type: 'KSampler' },
    '4': { inputs: { text: 'neg {{risu_neg}}', other: 3 }, class_type: 'CLIPTextEncode' },
    '5': { inputs: { text: 'fixed', note: 'both {{risu_prompt}} {{risu_neg}}' }, class_type: 'CLIPTextEncode' },
  })
  const legacyCfg = { workflow, posNodeID: '5', posInputName: 'text', negNodeID: '4', negInputName: 'text', timeout: 30 }
  const hist = { p1: { outputs: { '9': { images: [{ filename: 'a.png', subfolder: 'sub', type: 'output' }] } } } }
  const viewOk = { status: 200, bytes: new Uint8Array([1, 2, 3, 4]) }
  const flow = (histResponses: OutsideResponse[]) =>
    route([
      ['http://127.0.0.1:8188/prompt', j({ prompt_id: 'p1' })],
      ['http://127.0.0.1:8188/history', histResponses],
      ['http://127.0.0.1:8188/view', viewOk],
    ])
  for (const provider of ['comfyui', 'comfy']) {
    it(`${provider}: 바로 끝남, inlay, 감정 그림`, async () => {
      const db = { sdProvider: provider, comfyUiUrl: 'http://127.0.0.1:8188', comfyConfig: legacyCfg }
      const { o } = await compare({ db, returnSdData: 'inlay', responder: flow([j(hist)]) })
      expect(o.requests.map((r) => r.url.split('?')[0])).toEqual(['http://127.0.0.1:8188/prompt', 'http://127.0.0.1:8188/history', 'http://127.0.0.1:8188/view'])
      await compare({ db, returnSdData: 'ret', responder: flow([j(hist)]) })
    })
    it(`${provider}: 기록이 늦게 나옴(기다림 기록)`, async () => {
      const db = { sdProvider: provider, comfyUiUrl: 'http://127.0.0.1:8188', comfyConfig: legacyCfg }
      const { o } = await compare({ db, returnSdData: 'inlay', responder: flow([j({}), j({}), j(hist)]) })
      expect(o.sleeps).toEqual([1000, 1000])
    })
    it(`${provider}: 시간 초과`, async () => {
      const db = { sdProvider: provider, comfyUiUrl: 'http://127.0.0.1:8188', comfyConfig: { ...legacyCfg, timeout: 3 } }
      const { o } = await compare({ db, returnSdData: 'inlay', responder: flow([j({})]) })
      expect(o.result).toEqual({ ok: false })
    })
  }
  it('/api 로 끝나는 주소, 다른 주소 모양', async () => {
    const cfg = { ...legacyCfg }
    const responder = route([
      ['http://127.0.0.1:8188/api/prompt', j({ prompt_id: 'p1' })],
      ['http://127.0.0.1:8188/api/history', j(hist)],
      ['http://127.0.0.1:8188/api/view', viewOk],
    ])
    await compare({ db: { sdProvider: 'comfyui', comfyUiUrl: 'http://127.0.0.1:8188/api', comfyConfig: cfg }, returnSdData: 'inlay', responder })
  })
  it('프롬프트 접수 실패, 작업 파일이 올바르지 않음, 응답에 prompt_id 없음', async () => {
    const db = { sdProvider: 'comfyui', comfyUiUrl: 'http://127.0.0.1:8188', comfyConfig: legacyCfg }
    await compare({ db, returnSdData: 'inlay', responder: route([['http://127.0.0.1:8188/prompt', j({ error: 'x' }, 400)]]) })
    await compare({ db: { ...db, comfyConfig: { ...legacyCfg, workflow: '{not json' } }, returnSdData: 'inlay', responder: route([]) })
    await compare({ db, returnSdData: 'inlay', responder: route([['http://127.0.0.1:8188/prompt', j({})], ['http://127.0.0.1:8188/history', j({})]]) })
  })
  it('기존 방식은 지정한 노드 번호가 없으면 오류', async () => {
    const db = { sdProvider: 'comfy', comfyUiUrl: 'http://127.0.0.1:8188', comfyConfig: { ...legacyCfg, posNodeID: '99' } }
    await compare({ db, returnSdData: 'inlay', responder: flow([j(hist)]) })
  })
  it('시드가 숫자인 노드는 난수로 바뀐다(comfyui)', async () => {
    const db = { sdProvider: 'comfyui', comfyUiUrl: 'http://127.0.0.1:8188', comfyConfig: legacyCfg }
    const { o } = await compare({ db, returnSdData: 'inlay', responder: flow([j(hist)]) })
    expect(o.randomCalls).toBe(1)
    expect((o.requests[0].body as any).prompt['3'].inputs.seed).toBe(Math.floor(0.1234 * 1000000000))
  })
})

// ---- Kei ----
describe('kei', () => {
  // 계정이 없을 때의 원본 동작을 따른다(AGENTS.md 제외하는 기능 > Risu 계정 동기화). 원본은 계정이 없으면 브라우저 저장소의 fallbackRisuToken 을 읽는데 비워 둔다.
  const base = { sdProvider: 'kei', keiServerURL: 'https://kei.example/kei' }
  beforeEach(() => {
    localStorage.removeItem('fallbackRisuToken')
  })
  it('계정이 없으면 원본은 db.account 에 null 을 넣고 이 프로젝트도 같다', async () => {
    const s: Scenario = { db: base, returnSdData: 'inlay', responder: route([['https://kei.example', j({ success: true, data: 'data:image/png;base64,QUJD' })]]) }
    await prepareOriginalDb(structuredClone(s.db))
    const dbSnap = structuredClone(origDbModule.getDatabase({ snapshot: true })) as any
    const o = await runOriginal(s)
    expect((origDbModule.getDatabase() as any).account).toBeNull()
    const p = await runProject(s, dbSnap)
    expect(dbSnap.account).toBeNull()
    expect(p.requests).toEqual(o.requests)
    expect(p.result).toEqual(o.result)
  })
  it('이 프로젝트 db 에만 계정 토큰이 있어도 보내지 않아 요청·결과·알림이 계정 없는 원본과 같다', async () => {
    const s: Scenario = { db: base, returnSdData: 'inlay', responder: route([['https://', j({ success: false, message: 'quota' })]]) }
    await prepareOriginalDb(structuredClone(s.db))
    const dbSnap = structuredClone(origDbModule.getDatabase({ snapshot: true })) as any
    const account = { token: 'kei-token', id: 'u', data: {} }
    dbSnap.account = account
    const o = await runOriginal(s)
    const p = await runProject(s, dbSnap)
    expect(o.requests.length).toBe(1)
    expect(p.requests).toEqual(o.requests)
    expect(p.result).toEqual(o.result)
    expect(p.notices).toEqual(o.notices)
    expect(dbSnap.account).toBe(account)
  })
  it('정상(inlay, 감정 그림)', async () => {
    const good = j({ success: true, data: 'data:image/png;base64,QUJD' })
    await compare({ db: base, returnSdData: 'inlay', responder: route([['https://kei.example', good]]) })
    await compare({ db: base, returnSdData: 'ret', responder: route([['https://kei.example', good]]) })
  })
  it('실패 응답: message 가 있음, 없음', async () => {
    await compare({ db: base, returnSdData: 'inlay', responder: route([['https://', j({ success: false, message: 'quota' })]]) })
    await compare({ db: base, returnSdData: 'inlay', responder: route([['https://', j({ success: false })]]) })
    await compare({ db: base, returnSdData: 'inlay', responder: route([['https://', j({ message: 'e' }, 500)]]) })
  })
  it('주소를 정하지 않으면 허브 주소 + /kei (원본은 상대 주소라 같은 오류로 끝난다. 오류 글은 Chromium 기준)', async () => {
    // 오류는 원본 코드의 new URL('/hub-proxy/kei/imaggen')(globalApi.svelte.ts:843)이 Node 위에서 만든 글이라 표로 Chromium 글로 바꿔 비교한다.
    const { o } = await compare({ db: { ...base, keiServerURL: '' }, returnSdData: 'inlay', responder: route([]), chromiumText: true })
    expect(o.notices).toEqual([{ type: 'error', msg: 'TypeError: Invalid URL' }])
  })
})

// ---- fal ----
describe('fal', () => {
  const base = { sdProvider: 'fal', falToken: 'fk', falModel: 'fal-ai/flux/dev' }
  const good = j({ images: [{ url: 'https://fal.media/x.png' }] })
  it('정상: inlay 는 주소, 아니면 감정 그림에 넣고 \'\' 로 끝난다', async () => {
    const { o } = await compare({ db: base, returnSdData: 'inlay', responder: route([['https://fal.run/', good]]) })
    expect(o.result).toEqual({ ok: 'https://fal.media/x.png' })
    const r = await compare({ db: base, returnSdData: 'ret', responder: route([['https://fal.run/', good]]) })
    expect(r.o.result).toEqual({ ok: '' })
  })
  it('flux-lora: 주소 그대로, civitai/urn 주소 바꾸기', async () => {
    for (const lora of ['https://x/y.safetensors', 'urn:air:flux:lora:civitai:123@456', 'civitai:1@789']) {
      await compare({ db: { ...base, falModel: 'fal-ai/flux-lora', falLora: lora, falLoraScale: 0.8 }, returnSdData: 'inlay', responder: route([['https://fal.run/', good]]) }, lora)
    }
  })
  it('flux-pro: 안전 검사 항목을 뺀다', async () => {
    await compare({ db: { ...base, falModel: 'fal-ai/flux-pro' }, returnSdData: 'inlay', responder: route([['https://fal.run/', good]]) })
  })
  it('오류와 그림 없는 응답', async () => {
    await compare({ db: base, returnSdData: 'inlay', responder: route([['https://fal.run/', j({ detail: 'x' }, 403)]]) })
    await compare({ db: base, returnSdData: 'inlay', responder: route([['https://fal.run/', j({ images: [] })]]) })
  })
})

// ---- Imagen ----
describe('Imagen', () => {
  const base = { sdProvider: 'Imagen', google: { accessToken: 'gkey', projectId: '' } }
  it('정상: mime 기본값과 지정값, 모델 갈래', async () => {
    for (const model of ['imagen-4.0-generate-001', 'imagen-4.0-ultra-generate-001', 'imagen-3.0-generate-002']) {
      await compare({ db: { ...base, ImagenModel: model, ImagenImageSize: '2K', ImagenAspectRatio: '16:9', ImagenPersonGeneration: 'dont_allow' }, responder: route([['https://generativelanguage.googleapis.com', j({ predictions: [{ bytesBase64Encoded: 'QUJD' }] })]]) }, model)
    }
    await compare({ db: base, responder: route([['https://', j({ predictions: [{ bytesBase64Encoded: 'QUJD', mimeType: 'image/jpeg' }] })]]), returnSdData: 'ret' })
  })
  it('오류 응답, 그림 없는 응답', async () => {
    await compare({ db: base, responder: route([['https://', j({ error: { message: 'bad key' } }, 400)]]) })
    await compare({ db: base, responder: route([['https://', j({ predictions: [] })]]) })
  })
})

// ---- OpenAI 호환 ----
describe('openai-compat', () => {
  const base = { sdProvider: 'openai-compat' }
  const cfg = (over: Record<string, any>) => ({ url: 'https://compat.example/v1/images', key: '', model: '', size: '', quality: '', ...over })
  const good = j({ data: [{ b64_json: 'QUJD' }] })
  it('주소 없음', async () => {
    await compare({ db: { ...base, openaiCompatImage: cfg({ url: '' }) }, responder: route([]) })
  })
  it('정상: 설정 변형(키, 모델, 크기, 화질)', async () => {
    await compare({ db: { ...base, openaiCompatImage: cfg({}) }, returnSdData: 'inlay', responder: route([['https://compat.example', good]]) })
    await compare({ db: { ...base, openaiCompatImage: cfg({ key: 'k1', model: 'm1', size: '512x512', quality: 'high' }) }, returnSdData: 'ret', responder: route([['https://compat.example', good]]) })
  })
  it('오류와 그림 없는 응답(inlay, 아님)', async () => {
    const db = { ...base, openaiCompatImage: cfg({}) }
    await compare({ db, returnSdData: 'inlay', responder: route([['https://', j({ data: [] })]]) })
    await compare({ db, returnSdData: '', responder: route([['https://', j({ data: [] })]]) })
    await compare({ db, returnSdData: '', responder: route([['https://', j({ error: 'x' }, 500)]]) })
    await compare({ db, returnSdData: 'inlay', responder: route([['https://', j({ error: 'x' }, 500)]]) })
  })
})

// ---- wavespeed ----
describe('wavespeed', () => {
  const cfg = (over: Record<string, any> = {}) => ({ key: 'wk', model: 'wavespeed-ai/flux-dev', loras: [], reference_mode: '', reference_image: '', reference_base64image: '', ...over })
  const submit = j({ code: 200, message: 'success', data: { id: 'task1' } })
  const resultUrl = 'https://cdn.wavespeed.ai/out.png'
  const done = j({ data: { status: 'completed', outputs: [resultUrl] } })
  const processing = j({ data: { status: 'processing', outputs: [] } })
  const flow = (task: OutsideResponse[], result: OutsideResponse = { status: 200, bytes: new Uint8Array([1, 2, 3]), headers: { 'content-type': 'image/png; charset=utf-8' } }) =>
    route([
      ['https://api.wavespeed.ai/api/v3/predictions/', task],
      ['https://api.wavespeed.ai/api/v3/', submit],
      [resultUrl, result],
    ])
  it('키가 없으면 알림', async () => {
    await compare({ db: { sdProvider: 'wavespeed', wavespeedImage: cfg({ key: '' }) }, responder: route([]) })
  })
  it('정상: 바로 끝남, 두 번 기다림, 형식 기본값', async () => {
    const db = { sdProvider: 'wavespeed', wavespeedImage: cfg() }
    await compare({ db, returnSdData: 'inlay', responder: flow([done]) })
    const { o } = await compare({ db, returnSdData: 'ret', responder: flow([processing, processing, done]) })
    expect(o.sleeps).toEqual([3000, 3000])
    await compare({ db, returnSdData: 'inlay', responder: flow([done], { status: 200, bytes: new Uint8Array([5, 6]) }) })
  })
  it('참조 그림: 올린 그림, 캐릭터 그림(읽힘, 없음)', async () => {
    await compare({ db: { sdProvider: 'wavespeed', wavespeedImage: cfg({ reference_mode: 'image', reference_base64image: 'QUJD' }) }, returnSdData: 'inlay', responder: flow([done]) })
    await compare({ db: { sdProvider: 'wavespeed', wavespeedImage: cfg({ reference_mode: 'character' }) }, assets: { 'assets/char.png': img.small }, returnSdData: 'inlay', responder: flow([done]) })
    await compare({ db: { sdProvider: 'wavespeed', wavespeedImage: cfg({ reference_mode: 'character' }) }, returnSdData: 'inlay', responder: flow([done]) })
  })
  it('LoRA 걸러내기', async () => {
    const loras = [{ path: 'a/b', scale: 0.5 }, { path: '  ', scale: 1 }, { path: 'c/d' }, null, { path: 'e', scale: '2' }]
    await compare({ db: { sdProvider: 'wavespeed', wavespeedImage: cfg({ loras }) }, returnSdData: 'inlay', responder: flow([done]) })
  })
  it('접수 실패, 상태 확인 실패, 작업 실패', async () => {
    const db = { sdProvider: 'wavespeed', wavespeedImage: cfg() }
    await compare({ db, returnSdData: 'inlay', responder: route([['https://api.wavespeed.ai', j({ message: 'no credit' }, 402)]]) })
    await compare({ db, returnSdData: 'inlay', responder: flow([j({ message: 'x' }, 500)]) })
    await compare({ db, returnSdData: 'inlay', responder: flow([j({ data: { status: 'failed', outputs: [] } })]) })
  })
  it('결과 내려받기 실패', async () => {
    const db = { sdProvider: 'wavespeed', wavespeedImage: cfg() }
    await compare({ db, returnSdData: 'inlay', responder: flow([done], { status: 404, bytes: toU8('nope') }) })
  })
  it('접수 응답에 data.id 가 없으면 같은 오류로 끝난다', async () => {
    const db = { sdProvider: 'wavespeed', wavespeedImage: cfg() }
    await compare({ db, returnSdData: 'inlay', responder: route([['https://api.wavespeed.ai', j({ code: 200 })]]) })
  })
  it('10분이 지나도 끝나지 않음', async () => {
    const db = { sdProvider: 'wavespeed', wavespeedImage: cfg() }
    const { o } = await compare({ db, returnSdData: 'inlay', responder: flow([processing]) })
    expect(o.sleeps.length).toBeGreaterThan(100)
  })
})

// ---- stableDiff(): 채팅 글에서 프롬프트 뽑기 ----
describe('stableDiff', () => {
  const webui = { sdProvider: 'webui' }
  const ok = route([['http://127.0.0.1', j({ images: ['QUJD'] })]])
  it('공급자가 없으면 AI 에 묻지 않는다', async () => {
    const { o } = await compare({ db: { sdProvider: '' }, responder: route([]), chat: { prompt: 'hello', result: { type: 'success', result: 'x' } } })
    expect(o.chatCalls).toEqual([])
  })
  it('정상: <Thoughts> 를 지우고 {{slot}} 에 넣는다', async () => {
    const { o } = await compare({ db: webui, responder: ok, chat: { prompt: 'user: hi', result: { type: 'success', result: '<Thoughts>\nthink\n</Thoughts>\n  a cat, sitting  ' } } })
    expect((o.requests[0].body as any).prompt).toBe('masterpiece, a cat, sitting, best quality')
    expect(o.chatCalls.length).toBe(1)
  })
  it('{{slot}} 이 여러 번이거나 없음', async () => {
    await compare({ db: webui, responder: ok, char: { newGenData: { instructions: 'i', prompt: '{{slot}} and {{slot}}', negative: 'n' } }, chat: { prompt: 'p', result: { type: 'success', result: 'X' } } })
    await compare({ db: webui, responder: ok, char: { newGenData: { instructions: 'i', prompt: 'no slot', negative: 'n' } }, chat: { prompt: 'p', result: { type: 'success', result: 'X' } } })
  })
  it('AI 요청 실패, 스트리밍·여러 줄 응답', async () => {
    await compare({ db: webui, responder: ok, chat: { prompt: 'p', result: { type: 'fail', result: 'model error' } } })
    await compare({ db: webui, responder: ok, chat: { prompt: 'p', result: { type: 'streaming', result: '' } } })
    await compare({ db: webui, responder: ok, chat: { prompt: 'p', result: { type: 'multiline', result: '' } } })
  })
})

// ---- applyImageOrientation ----
describe('applyImageOrientation', () => {
  it('원본 함수와 같은 결과', () => {
    for (const [w, h] of [[832, 1216], [1216, 832], [512, 512], [0, 5]]) {
      for (const o of [undefined, 'landscape', 'portrait'] as const) {
        expect(projectOrientation(w, h, o)).toEqual(origSd.applyImageOrientation(w, h, o))
      }
    }
  })
})
