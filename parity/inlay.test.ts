// 인레이 교차 확인: 원본(reference/src/ts/process/files/inlays.ts, inlayScreen.ts, multisend.ts)을 실제로 실행해
// 이 프로젝트(src/engine/inlay)와 비교한다. 같은 입력에 대해 돌려준 값, 저장소에 든 것의 뜻(몇 개가 어떤 이름·종류·크기·바이트로 들었는지, 다시 읽은 내용),
// 던진 오류, 부른 바깥 함수의 인자를 비교한다.
// 가짜로 바꾸는 것은 바깥 세계뿐이다: 브라우저 그리기(Image·canvas: helpers/storeImageFake.ts, 같은 sharp 변환), 이미지 생성 서버(generateAIImage), 임베딩 서버(네트워크), 파일 내려받기·선택(helpers/ui.ts).
// 원본의 브라우저 저장소(localforage)는 진짜를 쓴다(happy-dom 에는 indexedDB 가 없어 localStorage 드라이버를 쓰고, 값을 IndexedDB 처럼 그대로 복제해 두게만 바꿨다. helpers/storeHarness.ts 머리말 참고).
// 식별자는 양쪽이 같은 번호를 받도록 부르기 전에 parityIds 를 되돌린다.
import localforage from 'localforage'
import sharp from 'sharp'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSharpImageProcessor } from '../src/adapters/image/sharpImageProcessor'
import { createInlayStore } from '../src/engine/inlay/inlayStore'
import { runInlayScreen as projectRunInlayScreen, updateInlayScreen as projectUpdateInlayScreen } from '../src/engine/inlay/inlayScreen'
import { postChatFile as projectPostChatFile } from '../src/engine/inlay/chatFiles'
import { supportsInlayImage as projectSupportsInlayImage } from '../src/engine/inlay/supportsInlayImage'
import { createBlankChar } from '../src/domain/characterLookup'
import { HypaProcesser as ProjectProcesser } from '../src/engine/memory/embedding/hypaProcesser'
import { fakeEmbeddingServer } from '../src/engine/memory/embedding/embedding.testkit'
import { parityIds } from './helpers/ids'
import { prepareOriginalDb } from './helpers/originalDb'
import { installOriginalInlayImageFake, prepareDataUrl, type OriginalImageFake } from './helpers/storeImageFake'
import {
  clearOriginalInlayStore,
  delayedOriginalFetch,
  makeProjectEmbeddingSide,
  makeMemoryBlobStore,
  normalizeList,
  normalizeRead,
  PARITY_EMBEDDING_CUSTOM,
  installIdbLikeStorage,
  sha256,
  tick,
} from './helpers/storeHarness'
import { projectModelCatalog } from './helpers/tokenizerProject'
import { alertHistory, installAlertFake, queueFileChoice, takeDownloads } from './helpers/ui'

const orig = await import('src/ts/process/files/inlays')
const origScreen = await import('src/ts/process/inlayScreen')
const origMulti = await import('src/ts/process/files/multisend')
const origModels = await import('src/ts/model/modellist')
const origHypa = await import('src/ts/process/memory/hypamemory')

// ---- 그림 재료 ----
const solid = (w: number, h: number) => sharp({ create: { width: w, height: h, channels: 3, background: { r: 200, g: 30, b: 60 } } })
const img: Record<string, Uint8Array> = {}
beforeAll(async () => {
  const toU8 = (b: Buffer) => new Uint8Array(b)
  img.png = toU8(await solid(10, 6).png().toBuffer())
  img.jpg = toU8(await solid(20, 10).jpeg().toBuffer())
  img.webp = toU8(await solid(12, 12).webp().toBuffer())
  img.gif = toU8(await solid(8, 8).gif().toBuffer())
  img.avif = toU8(await solid(16, 16).avif().toBuffer())
  img.big = toU8(await solid(2000, 1500).png().toBuffer()) // 3,000,000 화소: 줄인다
  img.big2 = toU8(await solid(1400, 1400).jpeg().toBuffer())
  img.exact = toU8(await solid(1024, 1024).png().toBuffer()) // 정확히 1024*1024: 줄이지 않는다
  img.over = toU8(await solid(1025, 1024).png().toBuffer()) // 1024 화소 넘음: 줄인다
  img.tall = toU8(await solid(300, 4000).png().toBuffer())
  img.garbage = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])
  // 서로 다른 그림 셋(인레이 식별자를 내용으로 구별하려고)
  img.a = toU8(await sharp({ create: { width: 4, height: 4, channels: 3, background: '#f00' } }).png().toBuffer())
  img.b = toU8(await sharp({ create: { width: 5, height: 3, channels: 3, background: '#0f0' } }).png().toBuffer())
  img.c = toU8(await sharp({ create: { width: 6, height: 2, channels: 3, background: '#00f' } }).png().toBuffer())
  for (const k of ['jpg', 'webp', 'gif', 'avif', 'big2']) await prepareDataUrl(img[k])
})

let imageFake: OriginalImageFake
beforeAll(async () => {
  await installIdbLikeStorage()
  imageFake = installOriginalInlayImageFake()
})
afterAll(() => imageFake.restore())
beforeEach(async () => {
  await clearOriginalInlayStore()
  parityIds.reset()
})

// ---- 양쪽을 같은 모양으로 부르는 얇은 틀 ----
type Settled<T> = { ok: T } | { err: string }
async function settle<T>(fn: () => Promise<T>): Promise<Settled<T>> {
  try {
    return { ok: await fn() }
  } catch (e) {
    return { err: (typeof e === 'string' ? 'string:' : 'error:') + (e instanceof Error ? e.message : String(e)) }
  }
}

interface Desc {
  name: string
  ext: string
  type: 'image' | 'video' | 'audio' | 'signature'
  width?: number
  height?: number
  data: string | { bytes: Uint8Array; mime: string } | null
}

interface Driver {
  post(name: string, data: Uint8Array): Promise<string | null>
  writeImage(data: Uint8Array, arg?: { name?: string; ext?: string; id?: string }): Promise<string>
  createFromData(data: Uint8Array | string, name?: string): Promise<string>
  saveSignature(id: string, sig: any): Promise<string>
  getAsset(id: string): Promise<unknown>
  getBlob(id: string): Promise<unknown>
  list(): Promise<unknown>
  set(id: string, d: Desc): Promise<void>
  remove(id: string): Promise<void>
  reencode(data: Uint8Array): Promise<{ length: number; sha256: string }>
}

const origDriver: Driver = {
  post: (name, data) => orig.postInlayAsset({ name, data }),
  async writeImage(data, arg) {
    const im = new Image()
    im.src = URL.createObjectURL(new Blob([data]))
    return await orig.writeInlayImage(im, arg)
  },
  createFromData: (data, name) => orig.createInlayFromData(data, name),
  saveSignature: (id, sig) => orig.saveInlayedSignature(id, sig),
  async getAsset(id) {
    const a = await orig.getInlayAsset(id)
    return a === null ? null : { ...a }
  },
  async getBlob(id) {
    return normalizeRead(await orig.getInlayAssetBlob(id))
  },
  async list() {
    return normalizeList(await orig.listInlayAssets())
  },
  async set(id, d) {
    const data = d.data === null ? null : typeof d.data === 'string' ? d.data : new Blob([d.data.bytes], { type: d.data.mime })
    const { data: _d, ...rest } = d
    await orig.setInlayAsset(id, { ...rest, data } as any)
  },
  remove: (id) => orig.removeInlayAsset(id),
  async reencode(data) {
    const r = await orig.reencodeImage(data)
    const u = new Uint8Array(r)
    return { length: u.length, sha256: sha256(u) }
  },
}

function newProject() {
  const blobs = makeMemoryBlobStore()
  const store = createInlayStore({ blobs, ids: { uuid: () => parityIds.next() }, image: createSharpImageProcessor() })
  const driver: Driver = {
    post: (name, data) => store.postInlayAsset({ name, data }),
    writeImage: (data, arg) => store.writeInlayImage(data, arg),
    createFromData: (data, name) => store.createInlayFromData(data, name),
    saveSignature: (id, sig) => store.saveInlayedSignature(id, sig),
    async getAsset(id) {
      const a = await store.getInlayAsset(id)
      return a === null ? null : { ...a }
    },
    async getBlob(id) {
      return normalizeRead(await store.getInlayAssetBlob(id))
    },
    async list() {
      return normalizeList(await store.listInlayAssets())
    },
    async set(id, d) {
      const data = d.data === null ? null : typeof d.data === 'string' ? d.data : { data: d.data.bytes, type: d.data.mime }
      const { data: _d, ...rest } = d
      await store.setInlayAsset(id, { ...rest, data } as any)
    },
    remove: (id) => store.removeInlayAsset(id),
    async reencode(data) {
      const u = await store.reencodeImage(data)
      return { length: u.length, sha256: sha256(u) }
    },
  }
  return { store, blobs, driver }
}

// 같은 사례를 원본과 이 프로젝트에서 각각 처음 상태(빈 저장소)에서 돌려 결과를 비교한다. 결과에는 돌려준 값과 저장소에 든 것을 함께 담는다.
async function both<T>(scenario: (d: Driver) => Promise<T>, opts: { prepare?: (d: Driver) => Promise<void> } = {}) {
  await clearOriginalInlayStore()
  parityIds.reset()
  if (opts.prepare) await opts.prepare(origDriver)
  const o = await settle(() => scenario(origDriver))
  const p = newProject()
  parityIds.reset()
  if (opts.prepare) await opts.prepare(p.driver)
  const r = await settle(() => scenario(p.driver))
  expect(r).toEqual(o)
  return o
}

// 저장소에 든 것을 비교용으로 모은다. getBlob 은 문자열 본문을 바이트로 바꿔 다시 저장하므로 마지막에 부른다.
async function state(d: Driver, ids: string[]) {
  const list = await d.list()
  const assets: unknown[] = []
  for (const id of ids) assets.push(await d.getAsset(id))
  const blobs: unknown[] = []
  for (const id of ids) blobs.push(await d.getBlob(id))
  return { list, assets, blobs }
}

describe('postInlayAsset: 종류마다', () => {
  const cases: [string, string][] = [
    ['a.png', 'png'],
    ['a.jpg', 'jpg'],
    ['a.jpeg', 'jpg'],
    ['a.webp', 'webp'],
    ['a.gif', 'gif'],
    ['a.avif', 'avif'],
    ['a.b.png', 'png'],
  ]
  for (const [name, key] of cases) {
    it(`그림 ${name}`, async () => {
      const r = await both(async (d) => {
        const id = await d.post(name, img[key])
        return { id, ...(await state(d, id ? [id] : [])) }
      })
      expect(r).toMatchObject({ ok: { id: '00000000-0000-4000-8000-000000000001' } })
    })
  }

  for (const name of ['a.wav', 'a.mp3', 'a.ogg', 'a.flac']) {
    it(`소리 ${name}`, async () => {
      await both(async (d) => {
        const id = await d.post(name, new Uint8Array([9, 8, 7, 6, 5, 4]))
        return { id, ...(await state(d, id ? [id] : [])) }
      })
    })
  }

  for (const name of ['a.webm', 'a.mp4', 'a.mkv']) {
    it(`영상 ${name}`, async () => {
      await both(async (d) => {
        const id = await d.post(name, new Uint8Array([1, 2, 3, 4, 5, 6, 7]))
        return { id, ...(await state(d, id ? [id] : [])) }
      })
    })
  }

  // 원본 inlayImageExts 등에는 mpeg·avi 가 없다(chatFiles 의 확장자 목록과 다르다).
  for (const name of ['a.txt', 'a.bmp', 'a.mpeg', 'a.avi', 'a.PNG', 'a.Mp3', 'noext', 'a.', '.png']) {
    it(`지원하지 않는 이름 ${JSON.stringify(name)}`, async () => {
      await both(async (d) => {
        const id = await d.post(name, img.png)
        return { id, list: await d.list() }
      })
    })
  }

  it('여러 개를 차례로 넣으면 식별자가 차례로 나온다', async () => {
    await both(async (d) => {
      const ids = [
        await d.post('1.png', img.png),
        await d.post('2.mp3', new Uint8Array([1])),
        await d.post('3.webm', new Uint8Array([2])),
        await d.post('4.txt', new Uint8Array([3])),
        await d.post('5.jpg', img.jpg),
      ]
      return { ids, ...(await state(d, ids.filter((x): x is string => x !== null))) }
    })
  })
})

describe('postInlayAsset: 큰 그림 줄이기', () => {
  for (const key of ['big', 'big2', 'exact', 'over', 'tall']) {
    it(`${key}`, async () => {
      const r: any = await both(async (d) => {
        const id = await d.post(`${key}.png`, img[key])
        return { id, ...(await state(d, id ? [id] : [])) }
      })
      // 원본이 정한 크기를 직접 확인한다(1024*1024 화소를 넘으면 줄인다)
      const { width, height } = r.ok.list[0]
      expect(width * height).toBeLessThanOrEqual(1024 * 1024)
      if (key === 'exact') expect([width, height]).toEqual([1024, 1024])
      else if (key === 'big') expect([width, height]).toEqual([1182, 886])
    })
  }
})

describe('writeInlayImage, createInlayFromData', () => {
  it('writeInlayImage: id 와 이름을 주면 그대로 쓴다', async () => {
    await both(async (d) => {
      const id = await d.writeImage(img.png, { id: 'fixed-id', name: 'x.png' })
      return { id, ...(await state(d, [id])) }
    })
  })

  it('writeInlayImage: 이름이 없으면 id 가 이름이다', async () => {
    await both(async (d) => {
      const id = await d.writeImage(img.jpg)
      return { id, ...(await state(d, [id])) }
    })
  })

  it('createInlayFromData: 바이트', async () => {
    await both(async (d) => {
      const id = await d.createFromData(img.jpg, 'from-bytes')
      return { id, ...(await state(d, [id])) }
    })
  })

  it('createInlayFromData: 바이트, 이름 없음', async () => {
    await both(async (d) => {
      const id = await d.createFromData(img.webp)
      return { id, ...(await state(d, [id])) }
    })
  })

  it('createInlayFromData: 데이터 URI 글자', async () => {
    const uri = `data:image/png;base64,${Buffer.from(img.png).toString('base64')}`
    await both(async (d) => {
      const id = await d.createFromData(uri, 'from-uri')
      return { id, ...(await state(d, [id])) }
    })
  })

  for (const s of ['https://example.com/a.png', 'blob:x/1', '', 'DATA:image/png;base64,AAAA']) {
    it(`createInlayFromData: 데이터 URI 가 아닌 글자 ${JSON.stringify(s)} 는 오류`, async () => {
      const r: any = await both(async (d) => d.createFromData(s))
      expect(r.err).toBe('error:String input must be an image data URI')
    })
  }

  it('createInlayFromData: 읽을 수 없는 바이트는 오류', async () => {
    const r: any = await both(async (d) => d.createFromData(img.garbage, 'bad'))
    expect(r.err).toBe('error:Failed to decode inlay image data')
  })

  it('createInlayFromData: 읽을 수 없는 데이터 URI 는 오류', async () => {
    const r: any = await both(async (d) => d.createFromData('data:image/png;base64,AAECAwQF'))
    expect(r.err).toBe('error:Failed to decode inlay image data')
  })

  it('실패한 뒤에도 저장소에는 아무것도 남지 않는다', async () => {
    await both(async (d) => {
      await settle(() => d.createFromData(img.garbage))
      return await d.list()
    })
  })
})

// 원본은 data 주소를 new Image().src 에 넣어 브라우저가 푼다(inlays.ts:148-159). 브라우저는 fetch 표준의 data: URL 처리를 쓴다:
// 조각('#' 뒤) 버림, 퍼센트 해독, forgiving-base64(공백 제거, 길이 %4==1 이면 실패, 영문·숫자·+·/ 밖의 글자가 있으면 실패).
// 이 프로젝트가 같게 푸는지 본다. 원본 쪽 Image 가짜(helpers/storeImageFake.ts browserDataUrlBytes)는 그 순서를 Node 의 URL·atob 로 따라 한다.
// 그 모형이 Node 24 의 fetch('data:...') 와 같은 값을 내는 것은 25개 입력으로 확인했다(보고서의 표).
describe('그림을 담은 data 주소의 경계 사례', () => {
  const b64Of = (bytes: Uint8Array) => Buffer.from(bytes).toString('base64')
  const mid = (s: string) => Math.floor(s.length / 2)
  // 같은 그림이 +, / 를 담은 것이 따로 필요하다(img.a 에는 둘 다 없다): img.b 는 '+', img.c 는 '/' 를 담는다.
  const cases: [string, () => string][] = [
    ['그대로', () => `data:image/png;base64,${b64Of(img.a)}`],
    ['가운데 !', () => { const b = b64Of(img.a); return `data:image/png;base64,${b.slice(0, mid(b))}!${b.slice(mid(b))}` }],
    ["base64url('+' → '-')", () => `data:image/png;base64,${b64Of(img.b).replace(/\+/g, '-')}`],
    ["base64url('/' → '_')", () => `data:image/png;base64,${b64Of(img.c).replace(/\//g, '_')}`],
    ["'=' 뺌", () => `data:image/png;base64,${b64Of(img.a).replace(/=+$/, '')}`],
    ['가운데 공백', () => { const b = b64Of(img.a); return `data:image/png;base64,${b.slice(0, mid(b))} ${b.slice(mid(b))}` }],
    ['가운데 줄바꿈', () => { const b = b64Of(img.a); return `data:image/png;base64,${b.slice(0, mid(b))}\n${b.slice(mid(b))}` }],
    ["'+' 를 %2B 로", () => `data:image/png;base64,${b64Of(img.b).replace(/\+/g, '%2B')}`],
    ['뒤에 #frag', () => `data:image/png;base64,${b64Of(img.a)}#frag`],
    ["앞에 'data:image/png; base64,'", () => `data:image/png; base64,${b64Of(img.a)}`],
  ]
  it('재료: img.b 는 +, img.c 는 / 를 담고, img.a 는 = 로 끝난다', () => {
    expect(b64Of(img.b)).toContain('+')
    expect(b64Of(img.c)).toContain('/')
    expect(b64Of(img.a)).toMatch(/=$/)
  })
  for (const [label, make] of cases) {
    it(label, async () => {
      await both(async (d) => {
        const r = await settle(() => d.createFromData(make(), 'edge'))
        return { r, list: await d.list() }
      })
    })
  }
})

describe('읽을 수 없는 그림(AGENTS.md "고치는 원본 결함")', () => {
  it('원본은 끝나지 않고, 이 프로젝트는 오류로 끝난다', async () => {
    const before = imageFake.decodeFailures
    // 원본: onload 만 기다려 영원히 끝나지 않는다(inlays.ts:83-110)
    const state = await Promise.race([
      origDriver.post('bad.png', img.garbage).then(() => 'settled' as const, () => 'settled' as const),
      new Promise<'pending'>((r) => setTimeout(() => r('pending'), 400)),
    ])
    expect(state).toBe('pending')
    expect(imageFake.decodeFailures).toBe(before + 1)
    expect(await origDriver.list()).toEqual([])
    // 이 프로젝트: 오류. 저장소에는 아무것도 남지 않는다.
    const p = newProject()
    await expect(p.driver.post('bad.png', img.garbage)).rejects.toThrow()
    expect(await p.driver.list()).toEqual([])
    await expect(p.driver.writeImage(img.garbage)).rejects.toThrow()
  })
})

describe('저장·읽기·지우기', () => {
  const sample = (over: Partial<Desc> = {}): Desc => ({
    name: 'n.png',
    ext: 'png',
    type: 'image',
    width: 3,
    height: 4,
    data: { bytes: new Uint8Array([1, 2, 3, 250, 251]), mime: 'image/png' },
    ...over,
  })

  it('없는 id 는 null', async () => {
    await both(async (d) => ({ asset: await d.getAsset('nope'), blob: await d.getBlob('nope'), list: await d.list() }))
  })

  it('setInlayAsset 뒤 읽기, 덮어쓰기, 지우기', async () => {
    await both(async (d) => {
      await d.set('a', sample())
      await d.set('b', sample({ name: 'b.mp3', ext: 'mp3', type: 'audio', width: undefined, height: undefined, data: { bytes: new Uint8Array([7, 7]), mime: 'audio/mp3' } }))
      const s1 = await state(d, ['a', 'b'])
      await d.set('a', sample({ name: 'second.png', width: 9 }))
      const s2 = await state(d, ['a', 'b'])
      await d.remove('a')
      const s3 = await state(d, ['a', 'b'])
      await d.remove('없는 id')
      const s4 = await state(d, ['a', 'b'])
      return { s1, s2, s3, s4 }
    })
  })

  it('MIME 이 빈 바이트 덩어리를 읽으면 octet-stream 이다', async () => {
    await both(async (d) => {
      await d.set('x', sample({ data: { bytes: new Uint8Array([1, 2]), mime: '' } }))
      return await state(d, ['x'])
    })
  })

  it('본문이 null 인 항목', async () => {
    await both(async (d) => {
      await d.set('z', sample({ data: null }))
      return { list: await d.list(), asset: await d.getAsset('z') }
    })
  })

  it('본문이 데이터 URI 글자이면 getInlayAsset 은 그대로, getInlayAssetBlob 은 바이트로 바꿔 다시 저장한다', async () => {
    const uri = `data:image/png;base64,${Buffer.from(img.png).toString('base64')}`
    const r: any = await both(async (d) => {
      await d.set('s', sample({ data: uri }))
      const asset = await d.getAsset('s')
      const listBefore = await d.list()
      const blob = await d.getBlob('s')
      await tick(120) // 원본은 다시 저장하는 것을 기다리지 않는다(inlays.ts:236)
      return { asset, listBefore, blob, listAfter: await d.list() }
    })
    expect(r.ok.listBefore[0].data.kind).toBe('string')
    expect(r.ok.listAfter[0].data).toMatchObject({ kind: 'bytes', mime: 'image/png' })
  })

  it('본문이 데이터 URI 가 아닌 글자(서명 JSON)이면 getInlayAssetBlob 은 같은 오류를 낸다', async () => {
    const sig = { signatures: [{ type: 'text', content: 'abc' }, { type: 'function', content: 'f' }], sourceFormat: 1, source: 'gemini' }
    const r: any = await both(async (d) => {
      const id = await d.saveSignature('sig-1', sig)
      return { id, asset: await d.getAsset(id), list: await d.list(), blob: await settle(() => d.getBlob(id)) }
    })
    expect(r.ok.blob).toHaveProperty('err')
  })

  it('목록은 id 오름차순으로 돌려준다(원본은 IndexedDB 라 키 순서)', async () => {
    // 이 프로젝트는 정렬해서 돌려준다. 원본의 parity 환경은 localStorage 라 순서가 보장되지 않으므로 이 프로젝트만 직접 본다.
    const p = newProject()
    for (const id of ['c', 'a', 'b', 'aa', 'B']) await p.driver.set(id, { name: id, ext: 'png', type: 'image', data: null })
    const ids = ((await p.store.listInlayAssets()) as any[]).map((x) => x[0])
    expect(ids).toEqual(['B', 'a', 'aa', 'b', 'c'])
  })
})

describe('reencodeImage', () => {
  it('PNG 는 그대로', async () => {
    await both((d) => d.reencode(img.png))
  })
  for (const k of ['jpg', 'webp', 'gif', 'avif']) {
    it(`${k} 는 PNG 로`, async () => {
      const r: any = await both((d) => d.reencode(img[k]))
      expect(r.ok.length).toBeGreaterThan(8)
    })
  }
})

describe('supportsInlayImage', () => {
  it('모든 모델에서 같은 값', async () => {
    const ids = [...origModels.LLMModels.map((m: any) => m.id), 'unknown-model-id', '']
    const settings: Record<string, any> = { aiModel: '' }
    const catalog = projectModelCatalog(settings)
    const mismatch: string[] = []
    let trueCount = 0
    for (const id of ids) {
      await prepareOriginalDb({ aiModel: id })
      settings.aiModel = id
      const o = origModels.getModelInfo(id).flags.includes(origModels.LLMFlags.hasImageInput)
      expect(orig.supportsInlayImage()).toBe(o)
      const p = projectSupportsInlayImage({ getSettings: () => settings as any, getModelInfo: (m) => catalog.getModelInfo(m) as any })
      if (p !== orig.supportsInlayImage()) mismatch.push(id)
      if (p) trueCount++
    }
    expect(mismatch).toEqual([])
    expect(trueCount).toBeGreaterThan(5)
  })
})

describe('runInlayScreen, updateInlayScreen', () => {
  const mkChar = (over: Record<string, any>) => {
    const c: any = createBlankChar(() => 'chaid-1')
    c.name = 'C'
    Object.assign(c, over)
    return c
  }
  let spy: ReturnType<typeof vi.spyOn> | undefined
  afterEach(() => spy?.mockRestore())

  const PNG_URI = () => `data:image/png;base64,${Buffer.from(img.png).toString('base64')}`

  // 이미지 생성 서버(바깥 세계)는 prompt 를 보고 정해진 값을 준다. 양쪽이 같은 함수로 답한다.
  function fakeGenerator(map: (prompt: string) => string | false) {
    const calls: unknown[][] = []
    const fn = async (prompt: string, char: any, neg: string, ret: string) => {
      calls.push([prompt, char.name, neg, ret])
      return map(prompt)
    }
    return { calls, fn }
  }

  // 인레이 식별자는 여러 그림을 동시에 처리하는 중 끝난 순서대로 붙는다(원본도 이 프로젝트도 순서가 매번 같지 않다: 그림 읽기가 동시에 돌고 끝나는 순서는 sharp 의 일하는 순서에 달렸다).
  // 그래서 식별자를 저장된 그림의 내용(해시)으로 바꿔 비교한다. 어느 자리에 어떤 그림이 들어갔는지는 그대로 비교된다.
  function canon(r: { text: string; hasPromise: boolean; promise?: Settled<string>; list: any[] }) {
    const tag = new Map<string, string>(r.list.map((x: any) => [x.id, 'img:' + (x.data.kind === 'bytes' ? x.data.sha256.slice(0, 8) : x.data.kind)]))
    const sub = (s: string) => {
      for (const [id, tg] of tag) s = s.split(id).join(tg)
      return s
    }
    return {
      text: sub(r.text),
      hasPromise: r.hasPromise,
      promise: r.promise === undefined ? undefined : 'ok' in r.promise ? { ok: sub(r.promise.ok) } : r.promise,
      list: r.list.map(({ id, ...rest }: any) => ({ ...rest, name: sub(rest.name), tag: tag.get(id) })).sort((x: any, y: any) => (x.tag < y.tag ? -1 : x.tag > y.tag ? 1 : 0)),
    }
  }

  async function runOriginal(char: any, data: string, gen: ReturnType<typeof fakeGenerator>) {
    const sd: any = await import('src/ts/process/stableDiff')
    spy = vi.spyOn(sd, 'generateAIImage').mockImplementation(gen.fn as any)
    await clearOriginalInlayStore()
    parityIds.reset()
    const r = origScreen.runInlayScreen(structuredClone(char), data)
    const promise = r.promise === undefined ? undefined : await settle(() => r.promise as Promise<string>)
    const list = await origDriver.list()
    spy.mockRestore()
    return canon({ text: r.text, hasPromise: r.promise !== undefined, promise, list })
  }
  async function runProject(char: any, data: string, gen: ReturnType<typeof fakeGenerator>) {
    const p = newProject()
    parityIds.reset()
    const r = projectRunInlayScreen({ generateAIImage: gen.fn as any, writeInlayImageFromSrc: (src, arg) => p.store.writeInlayImageFromSrc(src, arg) }, structuredClone(char), data)
    const promise = r.promise === undefined ? undefined : await settle(() => r.promise as Promise<string>)
    const list = await p.driver.list()
    return canon({ text: r.text, hasPromise: r.promise !== undefined, promise, list })
  }
  async function bothScreen(char: any, data: string, map: (prompt: string) => string | false) {
    const g1 = fakeGenerator(map)
    const o = await runOriginal(char, data, g1)
    const g2 = fakeGenerator(map)
    const p = await runProject(char, data, g2)
    expect(p).toEqual(o)
    expect(g2.calls).toEqual(g1.calls)
    return { o, calls: g1.calls }
  }

  const imggen = (over: Record<string, any> = {}) =>
    mkChar({ inlayViewScreen: true, viewScreen: 'imggen', newGenData: { prompt: 'best quality, {{slot}}', negative: 'bad', instructions: '', emotionInstructions: '' }, ...over })

  it('inlayViewScreen 이 꺼져 있으면 그대로', async () => {
    await bothScreen(mkChar({ inlayViewScreen: false, viewScreen: 'imggen' }), 'a <ImgGen="x"> b', () => PNG_URI())
  })

  it('viewScreen 이 emotion 이면 <Emotion="..."> 만 바꾼다(대소문자 무시)', async () => {
    await bothScreen(mkChar({ inlayViewScreen: true, viewScreen: 'emotion' }), 'hi <Emotion="Agree"> and <emotion="Sad"> <ImgGen="x">', () => PNG_URI())
  })

  it('viewScreen 이 다른 값이면 그대로', async () => {
    for (const v of ['none', 'theme', 'vn']) {
      await bothScreen(mkChar({ inlayViewScreen: true, viewScreen: v }), 'x <Emotion="A"> <ImgGen="y">', () => PNG_URI())
    }
  })

  it('imggen: 두 문법 모두 [Generating...] 으로 바꾸고, 끝나면 인레이 문법으로 바꾼다', async () => {
    const uri = (k: string) => `data:image/png;base64,${Buffer.from(img[k]).toString('base64')}`
    const r = await bothScreen(imggen(), 'one <ImgGen="cat"> two {{ImgGen="dog"}} three <imggen="bird">', (p) => (p.includes('cat') ? uri('a') : p.includes('dog') ? uri('b') : uri('c')))
    expect(r.o.text).toBe('one [Generating...] two [Generating...] three [Generating...]')
    expect(r.calls).toEqual([
      ['best quality, cat', 'C', 'bad', 'inlay'],
      ['best quality, bird', 'C', 'bad', 'inlay'],
      ['best quality, dog', 'C', 'bad', 'inlay'],
    ])
    expect(r.o.list).toHaveLength(3)
  })

  it('imggen: 생성이 실패하면(false, 빈 글) 그 자리는 빈 글이 된다', async () => {
    await bothScreen(imggen(), 'a <ImgGen="ok"> b <ImgGen="fail"> c {{ImgGen="empty"}}', (p) => (p.includes('ok') ? PNG_URI() : p.includes('fail') ? false : ''))
  })

  it('imggen: 문법이 없으면 생성하지 않는다', async () => {
    const r = await bothScreen(imggen(), 'nothing here', () => PNG_URI())
    expect(r.calls).toEqual([])
  })

  it('imggen: {{slot}} 치환과 따옴표 안의 특수문자', async () => {
    await bothScreen(imggen({ newGenData: { prompt: '{{slot}}, {{slot}} again', negative: '', instructions: '', emotionInstructions: '' } }), 'x <ImgGen="a $1 b"> y', () => PNG_URI())
  })

  it('imggen: 읽을 수 없는 그림이 오면 원본은 끝나지 않고 이 프로젝트는 오류(고치는 원본 결함)', async () => {
    const g = fakeGenerator(() => 'data:image/png;base64,AAECAwQF')
    const sd: any = await import('src/ts/process/stableDiff')
    spy = vi.spyOn(sd, 'generateAIImage').mockImplementation(g.fn as any)
    const r = origScreen.runInlayScreen(structuredClone(imggen()), 'a <ImgGen="x">')
    const state = await Promise.race([
      (r.promise as Promise<string>).then(() => 'settled', () => 'settled'),
      new Promise((res) => setTimeout(() => res('pending'), 400)),
    ])
    expect(state).toBe('pending')
    const p = newProject()
    const pr = projectRunInlayScreen({ generateAIImage: g.fn as any, writeInlayImageFromSrc: (s, a) => p.store.writeInlayImageFromSrc(s, a) }, structuredClone(imggen()), 'a <ImgGen="x">')
    await expect(pr.promise).rejects.toThrow()
  })

  const viewScreens = ['emotion', 'imggen', 'none', 'theme', undefined, '']
  for (const vs of viewScreens) {
    for (const inlay of [true, false, undefined]) {
      it(`updateInlayScreen: viewScreen=${JSON.stringify(vs)} inlayViewScreen=${inlay}`, () => {
        const mk = () => mkChar({ viewScreen: vs, inlayViewScreen: inlay, newGenData: { prompt: 'p', negative: 'n', instructions: 'i', emotionInstructions: 'e' } })
        const a = origScreen.updateInlayScreen(mk())
        const b = projectUpdateInlayScreen(mk())
        expect(b).toEqual(a)
      })
    }
  }
})

describe('postChatFile', () => {
  const plain = (name: string, bytes: Uint8Array | string) => ({ name, data: typeof bytes === 'string' ? new TextEncoder().encode(bytes) : bytes })

  // 임베딩 서버(바깥 세계)는 양쪽에 같은 가짜를 쓴다. 양쪽 모두 응답에 같은 시간(helpers/storeHarness.ts 의 EMBEDDING_DELAY_MS)이 걸린다(실제 네트워크처럼).
  // 원본 sendTxtFile 등은 addText 를 기다리지 않고 검색을 시작하므로 응답 속도가 결과를 좌우한다(multisend.ts:140-156).
  let origServer: ReturnType<typeof fakeEmbeddingServer>
  const savedFetch = globalThis.fetch
  beforeEach(async () => {
    origServer = fakeEmbeddingServer()
    vi.stubGlobal('fetch', delayedOriginalFetch(origServer))
    await localforage.createInstance({ name: 'hypaVector' }).clear()
    await prepareOriginalDb({ hypaModel: 'custom', hypaCustomSettings: structuredClone(PARITY_EMBEDDING_CUSTOM), usePlainFetch: true })
  })
  afterEach(() => {
    vi.stubGlobal('fetch', savedFetch)
  })

  function projectDeps(p: ReturnType<typeof newProject>, side: ReturnType<typeof makeProjectEmbeddingSide>, extra: Record<string, any> = {}) {
    const errors: unknown[] = []
    return {
      errors,
      deps: {
        selectMultipleFile: async () => null,
        postInlayAsset: (f: any) => p.store.postInlayAsset(f),
        createFileIndex: () => new ProjectProcesser(side.env),
        logger: { error: (...a: unknown[]) => void errors.push(a[0]) },
        extractPdfText: async () => {
          throw new Error('이 사례는 pdf 를 쓰지 않는다')
        },
        extractXmlNodeTexts: () => [],
        getCurrentChat: () => ({ message: [] }) as any,
        resetDoingChat: () => {},
        sendChat: async () => {},
        downloadFile: async () => {},
        ...extra,
      } as any,
    }
  }

  // warm: 후보 벡터가 저장소에 이미 있는 상태. 원본처럼 이 프로젝트도 비교할 호출 앞에 한 번 불러 벡터를 저장소에 채워 둔다(그 호출의 결과는 쓰지 않는다).
  // 벡터가 없는 처음 상태(warm=false)에서는 원본이 addText 를 기다리지 않아 빈 결과가 나오고, 이 프로젝트도 같은 순서라 같아야 한다.
  // 비교할 호출 뒤에 양쪽 모두 tick(600) 으로 뒤에서 도는 addText 가 끝나게 한 다음 요청 목록 전체를 비교한다.
  async function bothFile(file: { name: string; data: Uint8Array } | string, queued?: { name: string; bytes: Uint8Array }, warm = false, extraDeps: Record<string, any> = {}, custom?: { url: string; key: string; model: string }) {
    if (custom) await prepareOriginalDb({ hypaModel: 'custom', hypaCustomSettings: structuredClone(custom), usePlainFetch: true })
    await clearOriginalInlayStore()
    parityIds.reset()
    const choose = () => {
      if (queued) queueFileChoice(queued.name, queued.bytes)
    }
    const side = makeProjectEmbeddingSide(custom)
    if (warm) {
      choose()
      await settle(() => origMulti.postChatFile(file as any))
      await tick(600)
      origServer.requests.length = 0
      await clearOriginalInlayStore()
      parityIds.reset()
    }
    choose()
    const o = await settle(() => origMulti.postChatFile(file as any))
    await tick(600)
    const oList = await origDriver.list()
    const oReq = origServer.requests.map((r) => ({ url: r.url, authorization: r.authorization, body: r.body }))
    const queuedDeps = queued ? { selectMultipleFile: async () => [{ name: queued.name, data: queued.bytes }] } : {}
    if (warm) {
      const pw = newProject()
      parityIds.reset()
      await settle(() => projectPostChatFile(projectDeps(pw, side, { ...queuedDeps, ...extraDeps }).deps, file))
      await tick(600)
      side.server.requests.length = 0
    }
    const p = newProject()
    parityIds.reset()
    const { errors, deps } = projectDeps(p, side, { ...queuedDeps, ...extraDeps })
    const r = await settle(() => projectPostChatFile(deps, file))
    await tick(600)
    const pList = await p.driver.list()
    expect(r).toEqual(o)
    expect(pList).toEqual(oList)
    const pReq = side.server.requests.map((x: any) => ({ url: x.url, authorization: x.authorization, body: x.body }))
    expect(pReq).toEqual(oReq)
    expect(errors).toEqual([])
    return { o, oList, requests: oReq }
  }

  it('그림 파일은 인레이로 올리고 asset 으로 돌려준다', async () => {
    const r = await bothFile(plain('p.png', img.png))
    expect(r.o).toEqual({ ok: [{ data: '00000000-0000-4000-8000-000000000001', type: 'asset' }] })
    expect(r.oList).toHaveLength(1)
  })

  for (const name of ['a.mp3', 'a.wav', 'a.ogg', 'a.flac', 'a.mp4', 'a.webm']) {
    it(`소리·영상 ${name}`, async () => {
      const r: any = await bothFile(plain(name, new Uint8Array([5, 4, 3])))
      expect(r.oList).toHaveLength(1)
    })
  }

  // postInlayAsset 이 mpeg·avi 를 모르므로 null 이고 결과에 담지 않는다(원본 continue)
  for (const name of ['a.mpeg', 'a.avi']) {
    it(`postChatFile 은 받지만 postInlayAsset 이 모르는 ${name} 은 결과에 담지 않는다`, async () => {
      const r = await bothFile(plain(name, new Uint8Array([5, 4, 3])))
      expect(r.o).toEqual({ ok: [] })
    })
  }

  for (const name of ['a.bmp', 'a.zip', 'noext', 'a.PNG']) {
    it(`모르는 확장자 ${name} 는 아무것도 하지 않는다`, async () => {
      const r = await bothFile(plain(name, img.png))
      expect(r.o).toEqual({ ok: [] })
    })
  }

  // 처음 상태(벡터가 저장소에 없음)와 미리 채운 상태 모두 원본과 비교한다.
  for (const warm of [false, true]) {
    const tag = warm ? '벡터를 미리 채운 상태' : '벡터가 없는 처음 상태'
    // 결과 글이 비어 있지 않은지는 벡터가 채워진 경우에만 확인한다(처음 상태는 원본도 빈 <File> 이다).
    it(`글 파일(txt): 유사도 검색으로 뽑은 줄을 <File> 로 싸서 base64 로 돌려준다 (${tag})`, async () => {
      const text = 'apple pie recipe\n\nzzzz yyyy\napple tart recipe\n한국어 문장\nbanana bread\n'
      const r: any = await bothFile(plain('notes.txt', text), undefined, warm)
      expect(r.o.ok[0].type).toBe('text')
      expect(r.o.ok[0].name).toBe('notes.txt')
      expect(r.requests.length).toBeGreaterThan(0)
      if (warm) expect(Buffer.from(r.o.ok[0].data, 'base64').toString()).not.toBe('<File>\n\n</File>\n')
    })

    it(`글 파일(txt): 줄이 여덟 개 넘으면 앞의 일곱 개만 (${tag})`, async () => {
      const lines = Array.from({ length: 12 }, (_, i) => `line number ${i} about topic ${i % 3}`)
      // query 가 문자열일 때만 질의가 있다. 객체로 넘기면 질의는 빈 글이다(원본 xquery).
      const r: any = await bothFile(plain('long.txt', lines.join('\n')), undefined, warm)
      const decoded = Buffer.from(r.o.ok[0].data, 'base64').toString()
      expect(decoded.startsWith('<File>\n')).toBe(true)
      if (warm) expect(decoded.split('\n').filter((l) => l.startsWith('line number')).length).toBe(7)
    })

    it(`글 파일(txt): 빈 파일 (${tag})`, async () => {
      await bothFile(plain('empty.txt', ''), undefined, warm)
    })

    it(`파일 선택창을 거치는 경로(질의 글자): 고른 파일이 txt 이면 질의로 검색한다 (${tag})`, async () => {
      const text = 'apple pie recipe\nbanana bread\nzzzz yyyy\n'
      await bothFile('apple', { name: 'q.txt', bytes: new TextEncoder().encode(text) }, warm)
    })
  }

  // 사용자 지정(custom) 임베딩 서버 설정이 요청 주소·Authorization 머리·본문 model 에 어떻게 반영되는지(원본 hypamemory.ts:94-113)를 원본과 비교한다.
  // 서버 주소가 빈 경우는 여기에 두지 않는다: 원본 sendTxtFile 등은 hypa.addText 를 기다리지 않아(multisend.ts:127,145,167)
  // 처리되지 않은 거부가 생기고 vitest 가 그것을 오류로 잡는다. 그 사례는 parity/toolsInternal.test.ts 의 graphmem 에 있다.
  for (const warm of [false, true]) {
    const tag = warm ? '벡터를 미리 채운 상태' : '벡터가 없는 처음 상태'
    const txt = plain('c.txt', 'apple pie recipe\nbanana bread\nzzzz yyyy\napple tart recipe\n')
    it(`글 파일(txt): 키와 요청 모델 이름이 있으면 Authorization 머리와 본문 model 이 간다 (${tag})`, async () => {
      const r = await bothFile(txt, undefined, warm, {}, { url: 'http://embed.test/v1', key: ' k1 ', model: ' m1 ' })
      expect(r.requests.length).toBeGreaterThan(0)
      for (const q of r.requests) {
        expect(q.authorization).toBe('Bearer k1')
        expect(q.body.model).toBe('m1')
        expect(q.url).toBe('http://embed.test/v1/embeddings')
      }
    })
    it(`글 파일(txt): 키가 없으면 Authorization 머리가 없고, 모델 이름이 없으면 본문에 model 이 없다 (${tag})`, async () => {
      const r = await bothFile(txt, undefined, warm, {}, PARITY_EMBEDDING_CUSTOM)
      expect(r.requests.length).toBeGreaterThan(0)
      for (const q of r.requests) {
        expect(q.authorization).toBeUndefined()
        expect(q.body).not.toHaveProperty('model')
      }
    })
    it(`글 파일(txt): 주소 끝이 /embeddings 이면 그대로 쓴다 (${tag})`, async () => {
      const r = await bothFile(txt, undefined, warm, {}, { url: 'http://embed.test/v1/embeddings', key: '', model: '' })
      expect(r.requests.length).toBeGreaterThan(0)
      for (const q of r.requests) expect(q.url).toBe('http://embed.test/v1/embeddings')
    })
  }

  it('파일 선택창을 거치는 경로: 고른 그림', async () => {
    const r = await bothFile('anything', { name: 'q.png', bytes: img.png })
    expect(r.oList).toHaveLength(1)
  })

  it('파일 선택창을 거치는 경로: 허용되지 않은 확장자는 걸러져 빈 결과', async () => {
    // 원본 selectFileByDom 은 허용 목록에 없는 확장자를 걸러낸다(util.ts:187-190). 이 프로젝트는 연결하는 쪽이 하는 일이라 선택 결과가 비었다고 가정한다.
    await clearOriginalInlayStore()
    queueFileChoice('q.zip', img.png)
    const o = await settle(() => origMulti.postChatFile('x'))
    expect(o).toEqual({ ok: [] })
    const p = newProject()
    const { deps } = projectDeps(p, makeProjectEmbeddingSide(), { selectMultipleFile: async () => [] })
    expect(await settle(() => projectPostChatFile(deps, 'x'))).toEqual(o)
  })

  // 원본 DOMParser(happy-dom)로 모든 요소의 textContent 를 문서 순서로 모으는 함수. 이 프로젝트는 이것을 넘겨받는다(src/ports/htmlDom.ts 에 XML 해석이 없다).
  // 서버판 XML 해석 구현이 생기면 그것으로 바꾼다.
  const extractXmlNodeTexts = (s: string) => {
    const doc = new DOMParser().parseFromString(s, 'text/xml')
    return Array.from(doc.getElementsByTagName('*')).map((n) => n.textContent as string)
  }

  for (const warm of [false, true]) {
    it(`xml: 요소 글을 모아 검색한다 (${warm ? '벡터를 미리 채운 상태' : '벡터가 없는 처음 상태'})`, async () => {
      await bothFile(plain('d.xml', '<root><a>apple pie</a><b>banana bread</b><c>zzzz</c></root>'), undefined, warm, { extractXmlNodeTexts })
    })
  }

  it('처음 한 번(벡터가 저장소에 없을 때)은 원본과 같이 빈 <File> 을 돌려준다: addText 를 기다리지 않는 원본의 순서', async () => {
    // 원본 multisend.ts:140-156 sendTxtFile 은 `hypa.addText(lines)` 를 기다리지 않고 바로 similaritySearch 를 부른다.
    // 후보 벡터가 아직 없을 때 검색이 끝나므로 결과가 비어 있다. 이 프로젝트(chatFiles.ts searchAndWrap)도 같은 순서라 같은 값이 나온다.
    const lines = 'apple pie recipe\nbanana bread\nzzzz yyyy\n'
    const file = plain('first.txt', lines)
    await clearOriginalInlayStore()
    const o: any = await settle(() => origMulti.postChatFile(file))
    expect(Buffer.from(o.ok[0].data, 'base64').toString()).toBe('<File>\n\n</File>\n')
    const p = newProject()
    const { deps } = projectDeps(p, makeProjectEmbeddingSide())
    const r: any = await settle(() => projectPostChatFile(deps, file))
    expect(Buffer.from(r.ok[0].data, 'base64').toString()).toBe('<File>\n\n</File>\n')
    expect(r).toEqual(o)
  })
})

describe('po 번역(multisend.ts sendPofile)', () => {
  // 원본은 전역 DB 의 선택된 캐릭터의 채팅에 메시지를 넣고 sendChat(-1) 을 부른 뒤 마지막 메시지를 번역으로 읽는다.
  // sendChat(AI 요청까지 가는 채팅 처리 전체)은 다른 영역이라 가짜로 바꾼다. 가짜는 마지막 메시지를 보고 정해진 답을 채팅 끝에 넣는다.
  const reply = (last: string) => `번역:${last}
"따옴표" 둘째 줄

셋째`
  const PO = [
    '# header',
    '#. Note = 메모 하나',
    '#. Speaker = Alice',
    'msgid "Hello"',
    'msgstr ""',
    '',
    'msgid ""',
    '"Multi "',
    '"line \\"q\\""',
    'msgstr ""',
    '"old translation"',
    '',
    '',
    'msgid "No note"',
    'msgstr "x"',
    '',
    '# trailing comment',
  ].join('\n')

  async function runOriginalPo(po: string) {
    const stores = await import('src/ts/stores.svelte')
    const idx: any = await import('src/ts/process/index.svelte')
    const char: any = createBlankChar(() => 'po-chaid')
    char.name = 'Poc'
    char.chats[0].message = [{ role: 'char', data: '첫 메시지' }]
    await prepareOriginalDb({ characters: [char] })
    stores.selectedCharID.set(0)
    let calls = 0
    const spy = vi.spyOn(idx, 'sendChat').mockImplementation((async (n: number) => {
      calls++
      expect(n).toBe(-1)
      const c: any = (await import('src/ts/storage/database.svelte')).getDatabase().characters[0]
      const m = c.chats[c.chatPage].message
      m.push({ role: 'char', data: reply(m[m.length - 1].data) })
    }) as any)
    const mark = alertHistory.length
    let r: any
    try {
      r = await settle(() => origMulti.postChatFile({ name: 'a.po', data: new TextEncoder().encode(po) }))
    } finally {
      spy.mockRestore()
    }
    const c: any = (await import('src/ts/storage/database.svelte')).getDatabase().characters[0]
    return {
      r,
      calls,
      messages: JSON.parse(JSON.stringify(c.chats[c.chatPage].message)),
      downloads: (await takeDownloads()).map((d) => ({ name: d.name, text: new TextDecoder().decode(d.data) })),
      alerts: alertHistory.slice(mark),
    }
  }

  async function runProjectPo(po: string) {
    const chat: any = { message: [{ role: 'char', data: '첫 메시지' }] }
    let calls = 0
    let resets = 0
    const downloads: { name: string; text: string }[] = []
    const p = newProject()
    const { deps } = (function () {
      return {
        deps: {
          selectMultipleFile: async () => null,
          postInlayAsset: (f: any) => p.store.postInlayAsset(f),
          createFileIndex: () => ({ addText: async () => {}, similaritySearch: async () => [] }),
          logger: { error: () => {} },
          extractPdfText: async () => [],
          extractXmlNodeTexts: () => [],
          getCurrentChat: () => chat,
          resetDoingChat: () => void resets++,
          sendChat: async (n: number) => {
            calls++
            expect(n).toBe(-1)
            chat.message.push({ role: 'char', data: reply(chat.message[chat.message.length - 1].data) })
          },
          downloadFile: async (name: string, data: string) => void downloads.push({ name, text: data }),
        } as any,
      }
    })()
    const r = await settle(() => projectPostChatFile(deps, { name: 'a.po', data: new TextEncoder().encode(po) }))
    return { r, calls, messages: JSON.parse(JSON.stringify(chat.message)), downloads, resets }
  }

  for (const [label, po] of [
    ['여러 항목(메모, 화자, 여러 줄 msgid, 이미 번역된 msgstr)', PO],
    ['빈 파일', ''],
    ['빈 줄만', '\n\n\n'],
    ['항목 하나, 끝에 빈 줄 없음(마지막 항목은 보내지 않는다)', 'msgid "last"\nmsgstr ""'],
    ['100줄이 넘는 파일(중간에 멈춘다)', Array.from({ length: 130 }, (_, i) => (i % 40 === 39 ? 'msgid "m' + i + '"\nmsgstr ""\n' : '# c' + i)).join('\n')],
  ] as [string, string][]) {
    it(label, async () => {
      const o = await runOriginalPo(po)
      const p = await runProjectPo(po)
      expect(p.r).toEqual(o.r)
      expect(p.calls).toBe(o.calls)
      expect(p.messages).toEqual(o.messages)
      expect(p.downloads).toEqual(o.downloads)
      expect(o.alerts).toEqual([])
      if (po === PO) {
        expect(o.calls).toBe(3)
        expect(o.downloads).toHaveLength(1)
      }
    })
  }
})

describe('알림', () => {
  it('인레이 저장·읽기에서는 알림이 뜨지 않고 내려받기도 없다', async () => {
    await installAlertFake()
    const mark = alertHistory.length
    const id = (await origDriver.post('a.png', img.png)) as string
    await origDriver.getAsset(id)
    await origDriver.post('bad.txt', img.png)
    await origDriver.getBlob(id)
    expect(alertHistory.slice(mark)).toEqual([])
    expect(await takeDownloads()).toEqual([])
  })
})
