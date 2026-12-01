// 플러그인 저장 테스트 전용 도우미.
import type { BlobStore } from '../../../ports/blobStore'

export class MemoryBlobStore implements BlobStore {
    readonly map = new Map<string, Uint8Array>()
    async get(key: string) { return this.map.get(key) ?? null }
    async set(key: string, data: Uint8Array) { this.map.set(key, data) }
    async remove(key: string) { this.map.delete(key) }
    async keys(prefix?: string) {
        return [...this.map.keys()].filter(k => !prefix || k.startsWith(prefix))
    }
}
