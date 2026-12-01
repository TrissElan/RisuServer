// LLM 번역 캐시. 원본은 localforage 의 "LLMTranslateCache" 저장소에 번역할 글을 키로 번역 결과를 넣었다.
// 여기서는 BlobStore 에 둔다. 항목 이름은 키 글의 SHA-256, 값은 msgpack 이다(저장 형식은 이 프로젝트가 정한다).
// 키 글이 길고 아무 글자나 들어 있어도 되도록 이름은 해시로 하고, 값에 원래 키를 함께 넣어 둔다.
import type { BlobStore } from '../../ports/blobStore'
import { hasher } from '../../shared/crypto'
import { decode, encode } from '../../shared/msgpack'

// 원본: reference/src/ts/translator/translator.ts:29-31 (localforage 인스턴스 이름 "LLMTranslateCache")
export const LLM_CACHE_PREFIX = 'LLMTranslateCache/'

// 원본: reference/src/ts/translator/translator.ts:29-31 (LLMCacheStorage 중 쓰는 메서드)
export interface LLMCacheStorage {
    // 없으면 null (localforage 와 같다)
    getItem(key: string): Promise<string | null>
    setItem(key: string, value: string): Promise<void>
    clear(): Promise<void>
    // localforage 의 iterate 가 키 순서(문자열의 UTF-16 코드 단위 순)로 돌려주는 것과 같게 정렬해 돌려준다.
    entries(): Promise<{ key: string, value: string }[]>
}

interface StoredEntry {
    key: string
    value: string
}

// 원본: reference/src/ts/translator/translator.ts:29-31
export function createLLMCacheStorage(store: BlobStore): LLMCacheStorage {
    const blobKey = async (key: string) => LLM_CACHE_PREFIX + await hasher(new TextEncoder().encode(key))

    async function readEntry(name: string): Promise<StoredEntry | null> {
        const data = await store.get(name)
        if (data === null) {
            return null
        }
        return decode(data) as StoredEntry
    }

    return {
        async getItem(key) {
            const entry = await readEntry(await blobKey(key))
            if (entry === null || entry.key !== key) {
                return null
            }
            return entry.value
        },
        async setItem(key, value) {
            await store.set(await blobKey(key), encode({ key, value } satisfies StoredEntry))
        },
        async clear() {
            for (const name of await store.keys(LLM_CACHE_PREFIX)) {
                await store.remove(name)
            }
        },
        async entries() {
            const result: StoredEntry[] = []
            for (const name of await store.keys(LLM_CACHE_PREFIX)) {
                const entry = await readEntry(name)
                if (entry !== null) {
                    result.push(entry)
                }
            }
            result.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
            return result
        },
    }
}

// 원본: reference/src/ts/translator/translator.ts:579-581
export function createGetLLMCache(cache: LLMCacheStorage) {
    return async (text: string): Promise<string | null> => await cache.getItem(text)
}

// 원본: reference/src/ts/translator/translator.ts:583-591
export function createSearchLLMCache(cache: LLMCacheStorage) {
    return async (partialKey: string): Promise<{ key: string, value: string }[]> => {
        const results: { key: string, value: string }[] = []
        for (const { key, value } of await cache.entries()) {
            if (key.includes(partialKey)) {
                results.push({ key, value })
            }
        }
        return results
    }
}

// 원본: reference/src/ts/translator/translator.ts:593-595
export function createSetLLMCache(cache: LLMCacheStorage) {
    return async (key: string, value: string): Promise<void> => {
        await cache.setItem(key, value)
    }
}

// 원본: reference/src/ts/translator/translator.ts:597-603
export function createExportLLMCacheAsJSON(cache: LLMCacheStorage) {
    return async (): Promise<Record<string, string>> => {
        const result: Record<string, string> = {}
        for (const { key, value } of await cache.entries()) {
            result[key] = value
        }
        return result
    }
}

// 원본: reference/src/ts/translator/translator.ts:605-617
export function createImportLLMCacheFromJSON(cache: LLMCacheStorage) {
    return async (data: Record<string, string>): Promise<{ count: number, failed: number }> => {
        let count = 0
        let failed = 0
        for (const [key, value] of Object.entries(data)) {
            try {
                await cache.setItem(key, value)
                count++
            } catch {
                failed++
            }
        }
        return { count, failed }
    }
}

// 원본: reference/src/ts/translator/translator.ts:619-621
export function createClearLLMCache(cache: LLMCacheStorage) {
    return async (): Promise<void> => {
        await cache.clear()
    }
}
