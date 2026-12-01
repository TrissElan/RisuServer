// 원본이 realStorage(NodeStorage)로 쓰는 저장소의 가짜. 바깥 세계(서버 저장소)만 가짜다.
// 원본 coldstorage.svelte.ts 의 Node 갈래가 부르는 메서드: getItem, setItem, keys, removeItem(키 배열을 한 번에, 기다리지 않음).
// 원본: reference/src/ts/process/coldstorage.svelte.ts:63-76, 160-171, 222-228, 291-299
import { gunzipSync } from 'fflate'

export class FakeNodeStorage {
  map = new Map<string, Uint8Array>()
  failSet = false
  failGet = false
  async getItem(key: string): Promise<Uint8Array | null> {
    if (this.failGet) throw new Error('get failed')
    const v = this.map.get(key)
    return v === undefined ? null : new Uint8Array(v)
  }
  async setItem(key: string, value: Uint8Array): Promise<void> {
    if (this.failSet) throw new Error('set failed')
    this.map.set(key, new Uint8Array(value))
  }
  async keys(): Promise<string[]> {
    return [...this.map.keys()]
  }
  async removeItem(keys: string | string[]): Promise<void> {
    for (const k of Array.isArray(keys) ? keys : [keys]) this.map.delete(k)
  }
}

// 저장소에 든 'coldstorage/<키>' 항목을 풀어 {키 → 값} 으로 만든다. 형식(압축)이 아니라 뜻으로 비교하기 위해서다.
export function decodeColdItems(map: Map<string, Uint8Array>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const k of [...map.keys()].sort()) {
    if (!k.startsWith('coldstorage/')) {
      out[k] = `(coldstorage 가 아닌 항목 ${map.get(k)!.length}바이트)`
      continue
    }
    try {
      out[k.slice('coldstorage/'.length)] = JSON.parse(new TextDecoder().decode(gunzipSync(map.get(k)!)))
    } catch {
      // 압축이나 JSON 이 아닌 항목은 바이트 그대로 비교한다
      out[k.slice('coldstorage/'.length)] = { raw: [...map.get(k)!] }
    }
  }
  return out
}

// 같은 가짜 저장소를 이 프로젝트의 BlobStore 모양으로 감싼다(양쪽이 같은 실패 스위치를 쓰도록).
export function nodeStorageAsBlobStore(fake: FakeNodeStorage): {
  get(key: string): Promise<Uint8Array | null>
  set(key: string, data: Uint8Array): Promise<void>
  remove(key: string): Promise<void>
  keys(prefix?: string): Promise<string[]>
} {
  return {
    get: (key) => fake.getItem(key),
    set: (key, data) => fake.setItem(key, data),
    remove: (key) => fake.removeItem(key),
    keys: async (prefix) => (await fake.keys()).filter((k) => prefix === undefined || k.startsWith(prefix)),
  }
}
