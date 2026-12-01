// 공통 가짜 에셋 저장소. 바깥 세계(저장소)의 가짜이므로 경로 규칙만 원본에 맞춘다.
import { createHash } from 'node:crypto'

function sha256Hex(data: Uint8Array): string {
  return createHash('sha256').update(data).digest('hex')
}

export class MemoryAssetStore {
  map = new Map<string, Uint8Array>()

  // 원본 AutoStorage 의 realStorage 자리에 넣을 객체.
  // 원본: reference/src/ts/storage/autoStorage.ts:17-25 (setItem 은 realStorage.setItem 뒤 null), 180줄~ (Init 은 realStorage 가 있으면 아무것도 안 함)
  asForage(): any {
    return {
      setItem: async (k: string, v: Uint8Array) => {
        this.map.set(k, new Uint8Array(v))
        return v
      },
      getItem: async (k: string) => {
        const v = this.map.get(k)
        return v === undefined ? null : v
      },
      keys: async () => [...this.map.keys()],
      removeItem: async (k: string) => {
        this.map.delete(k)
      },
    }
  }

  // 이 프로젝트의 CardAssetStore 모양.
  // 경로 규칙: 원본 reference/src/ts/globalApi.svelte.ts:234-264 (customId 가 비어 있지 않으면 그것, 아니면 SHA-256 hex.
  // 확장자는 fileName 의 마지막 '.' 뒤, 기본 png). 해시: reference/src/ts/parser/parser.svelte.ts:1031-1033
  asCardAssetStore(): {
    saveAsset(data: Uint8Array, customId?: string, fileName?: string): Promise<string>
    readImage(path: string): Promise<Uint8Array | null | undefined>
    loadAsset(id: string): Promise<Uint8Array | null | undefined>
  } {
    return {
      saveAsset: async (data, customId = '', fileName = '') => {
        const id = customId !== '' ? customId : sha256Hex(data)
        let ext = 'png'
        if (fileName && fileName.split('.').length > 0) {
          ext = fileName.split('.').pop() as string
        }
        const form = `assets/${id}.${ext}`
        this.map.set(form, new Uint8Array(data))
        return form
      },
      readImage: async (p: string) => this.map.get(p),
      loadAsset: async (id: string) => this.map.get(id),
    }
  }

  clone(): MemoryAssetStore {
    const c = new MemoryAssetStore()
    for (const [k, v] of this.map) c.map.set(k, new Uint8Array(v))
    return c
  }
}
