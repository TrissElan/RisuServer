// 채팅 보관 테스트 전용 도우미.
import type { BlobStore } from '../../ports/blobStore'
import type { UserDialog } from '../../ports/userDialog'
import type { Logger } from '../../ports/logger'
import { languageFor } from '../../shared/lang'
import { createColdStorageStore } from './store'
import type { ColdPluginStorage, ColdStorageDeps } from './types'

export class MemoryBlobStore implements BlobStore {
    readonly map = new Map<string, Uint8Array>()
    failSet = false
    failRemove = false
    async get(key: string) { return this.map.get(key) ?? null }
    async set(key: string, data: Uint8Array) {
        if (this.failSet) throw new Error('set failed')
        this.map.set(key, data)
    }
    async remove(key: string) {
        if (this.failRemove) throw new Error('remove failed')
        this.map.delete(key)
    }
    async keys(prefix?: string) {
        return [...this.map.keys()].filter(k => !prefix || k.startsWith(prefix))
    }
}

export const silentLogger: Logger = { debug() {}, info() {}, warn() {}, error() {} }

// 부른 메서드 이름과 인자를 기록하는 UserDialog. alertConfirm 은 confirmAnswer 를 돌려준다.
export function makeRecordingDialog(confirmAnswer = true) {
    const calls: { name: string, args: unknown[] }[] = []
    const dialog = new Proxy({} as Record<string, unknown>, {
        get(_t, name: string) {
            return (...args: unknown[]) => {
                calls.push({ name, args })
                if (name === 'alertConfirm') return Promise.resolve(confirmAnswer)
                return undefined
            }
        },
    }) as unknown as UserDialog
    return { dialog, calls }
}

export function makePluginStorage(over: Partial<ColdPluginStorage> = {}): ColdPluginStorage & { loaded: number, flushed: number } {
    const p = {
        loaded: 0,
        flushed: 0,
        async load() { p.loaded++ },
        needsMigration: () => false,
        async migrate() {},
        async flush() { p.flushed++ },
        async referencedIds() { return [] as string[] },
        protectedIds: () => [] as string[],
        ...over,
    }
    return p
}

export function makeColdDeps(opts: { now?: number, confirmAnswer?: boolean, pluginStorage?: ColdPluginStorage } = {}) {
    const blob = new MemoryBlobStore()
    const now = { value: opts.now ?? 2_000_000_000_000 }
    const clock = { now: () => now.value }
    let n = 0
    const ids = { uuid: () => `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}` }
    const { dialog, calls } = makeRecordingDialog(opts.confirmAnswer ?? true)
    const store = createColdStorageStore({ blobStore: blob, clock, logger: silentLogger })
    const reloads = { count: 0 }
    const liveDb = {}
    const deps: ColdStorageDeps = {
        store, clock, ids, dialog, logger: silentLogger,
        getLanguage: () => languageFor('en'),
        pluginStorage: opts.pluginStorage ?? makePluginStorage(),
        requestFullEncoderReload: () => { reloads.count++ },
        liveDb,
    }
    return { deps, blob, now, calls, reloads, liveDb }
}
