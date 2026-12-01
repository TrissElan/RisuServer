// 인레이 교차 확인 도우미. 원본의 브라우저 저장소(localforage)를 parity 환경에서 쓸 수 있게 하고, 양쪽 저장 내용을 같은 모양으로 바꾼다.
// 원본 저장소: reference/src/ts/process/files/inlays.ts:30-33 (localforage.createInstance({name:'inlay', storeName:'inlay'}))
// 원본은 브라우저의 IndexedDB 에 Blob 이 든 객체를 그대로 넣는다(구조화 복제). parity 환경(happy-dom)에는 indexedDB 가 없어 localforage 가 localStorage 드라이버를 쓰는데(확인함),
// 그 드라이버는 값을 JSON 글자로 바꾸므로 객체 안의 Blob 이 {type} 만 남고 사라진다(확인함). 그래서 드라이버가 값을 글자로 바꾸는 자리(serializer)만
// 'IndexedDB 처럼 값을 그대로 복제해 두는' 가짜로 바꾼다. localforage 와 원본 코드는 바꾸지 않는다. 바깥 세계(브라우저 저장소)의 가짜다.
import { createHash } from 'node:crypto'
import localforage from 'localforage'
import type { BlobStore } from '../../src/ports/blobStore'
import { fakeEmbeddingServer, makeEnv } from '../../src/engine/memory/embedding/embedding.testkit'

// 구조화 복제와 비슷하게: 일반 객체·배열은 새로 만들고, Blob·ArrayBuffer·TypedArray 는 그대로 둔다(변하지 않는 값이다).
function cloneValue(v: any): any {
  if (v === null || typeof v !== 'object') return v
  if (v instanceof (globalThis as any).Blob || v instanceof ArrayBuffer || ArrayBuffer.isView(v)) return v
  if (Array.isArray(v)) return v.map(cloneValue)
  const out: any = {}
  for (const k of Object.keys(v)) {
    if (v[k] !== undefined) out[k] = cloneValue(v[k])
  }
  return out
}

let installed = false
export async function installIdbLikeStorage(): Promise<void> {
  if (installed) return
  installed = true
  const probe = localforage.createInstance({ name: '__probe', storeName: '__probe' })
  await probe.ready()
  const ser = (probe as any)._dbInfo.serializer
  const table = new Map<string, unknown>()
  const PREFIX = 'idb-fake:'
  let n = 0
  const origDeserialize = ser.deserialize
  ser.serialize = (value: unknown, cb: (s: string | null, e?: unknown) => void) => {
    const key = PREFIX + ++n
    table.set(key, cloneValue(value))
    cb(key)
  }
  ser.deserialize = (s: string) => (typeof s === 'string' && s.startsWith(PREFIX) ? cloneValue(table.get(s)) : origDeserialize(s))
}

// 원본 인레이 저장소를 비운다(localStorage 드라이버라 이 저장소의 키만 지운다).
export async function clearOriginalInlayStore(): Promise<void> {
  await localforage.createInstance({ name: 'inlay', storeName: 'inlay' }).clear()
}

export function makeMemoryBlobStore(): BlobStore & { map: Map<string, Uint8Array> } {
  const map = new Map<string, Uint8Array>()
  return {
    map,
    async get(key) {
      const v = map.get(key)
      return v === undefined ? null : new Uint8Array(v)
    },
    async set(key, data) {
      map.set(key, new Uint8Array(data))
    },
    async remove(key) {
      map.delete(key)
    },
    async keys(prefix) {
      return [...map.keys()].filter((k) => prefix === undefined || k.startsWith(prefix))
    },
  }
}

export function sha256(data: Uint8Array): string {
  return createHash('sha256').update(data).digest('hex')
}

// 저장된 인레이 한 건의 뜻. 본문(data)이 문자열이면 그 값, 바이트 덩어리(Blob)이면 MIME·길이·해시, null 이면 null.
export interface NormInlay {
  id: string
  name: string
  ext: string
  type: string
  width?: number
  height?: number
  data: { kind: 'string'; value: string } | { kind: 'bytes'; mime: string; length: number; sha256: string } | { kind: 'null' }
}

export async function normalizeData(data: unknown): Promise<NormInlay['data']> {
  if (data === null || data === undefined) return { kind: 'null' }
  if (typeof data === 'string') return { kind: 'string', value: data }
  if (data instanceof (globalThis as any).Blob) {
    const b = data as Blob
    const bytes = new Uint8Array(await b.arrayBuffer())
    return { kind: 'bytes', mime: b.type, length: bytes.length, sha256: sha256(bytes) }
  }
  const d = data as { data: Uint8Array; type: string }
  return { kind: 'bytes', mime: d.type, length: d.data.length, sha256: sha256(d.data) }
}

export async function normalizeAsset(id: string, a: any): Promise<NormInlay> {
  const out: NormInlay = {
    id,
    name: a.name,
    ext: a.ext,
    type: a.type,
    data: await normalizeData(a.data),
  }
  if (a.width !== undefined) out.width = a.width
  if (a.height !== undefined) out.height = a.height
  return out
}

// 'listInlayAssets' 결과를 id 순서로 정규화한다. 원본은 브라우저가 키 오름차순으로 돌려주는 IndexedDB 를 쓰지만 parity 환경은 localStorage 라 순서가 보장되지 않아 id 로 정렬한다.
export async function normalizeList(list: [string, any][]): Promise<NormInlay[]> {
  const out: NormInlay[] = []
  for (const [id, a] of list) out.push(await normalizeAsset(id, a))
  return out.sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0))
}

// 읽은 결과(getInlayAssetBlob 의 data 가 Blob 또는 {data,type})를 같은 모양으로 바꾼다.
export async function normalizeRead(a: any): Promise<unknown> {
  if (a === null) return null
  const { data, ...rest } = a
  return { ...rest, data: await normalizeData(data) }
}

export const tick = (ms = 50) => new Promise<void>((r) => setTimeout(r, ms))

// 임베딩 서버(바깥 세계) 응답 시간. 양쪽(원본·이 프로젝트)에 같은 값을 쓴다.
// 30밀리초. 원본은 addText 를 기다리지 않아 응답 속도가 결과를 좌우하지만, 원본 localforage 읽기와 이 프로젝트의 캐시 읽기(src/engine/memory/embedding/vectorCache.ts)는
// 둘 다 실제 시간을 쓰지 않으므로 지연 값과 상관없이 결과가 같아야 한다.
export const EMBEDDING_DELAY_MS = 30

// 원본 쪽 임베딩 서버(바깥 세계)의 fetch 가짜. 실제 네트워크처럼 응답에 시간이 걸린다.
// 원본 sendTxtFile·sendPDFFile·sendXMLFile 은 addText 를 기다리지 않고 검색을 시작하므로 응답 속도가 결과를 좌우한다(reference/src/ts/process/files/multisend.ts:126-168).
export function delayedOriginalFetch(server: ReturnType<typeof fakeEmbeddingServer>) {
  return async (url: any, init: any) => {
    const body = JSON.parse(init.body)
    const r = server.respond(String(url), init.headers?.Authorization, body)
    await tick(EMBEDDING_DELAY_MS)
    return new Response(JSON.stringify(r.data), { status: r.status })
  }
}

// 양쪽이 같은 사용자 지정 임베딩 서버로 보내게 하는 설정. AGENTS.md 바꾸는 기능: 임베딩 모델은 custom 만 쓴다.
export const PARITY_EMBEDDING_CUSTOM = { url: 'http://embed.test/v1', key: '', model: '' }

// 이 프로젝트 쪽 임베딩 환경. 원본 쪽과 같은 지연을 넣는다(응답을 받는 순서가 같아야 비교가 된다).
// 같은 환경(저장소 포함)을 두 번 부르면 두 번째는 벡터가 이미 저장된 상태가 된다.
export function makeProjectEmbeddingSide(custom: { url: string; key: string; model: string } = PARITY_EMBEDDING_CUSTOM) {
  const made = makeEnv({ hypaModel: 'custom', hypaCustomSettings: structuredClone(custom) })
  const http = {
    ...made.server.http,
    globalFetch: async (...a: Parameters<typeof made.server.http.globalFetch>) => {
      const r = await made.server.http.globalFetch(...a)
      await tick(EMBEDDING_DELAY_MS)
      return r
    },
  }
  return { env: { ...made.env, http }, server: made.server }
}
