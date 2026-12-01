import { describe, expect, it } from 'vitest'
import {
    createClearLLMCache, createExportLLMCacheAsJSON, createGetLLMCache, createImportLLMCacheFromJSON,
    createLLMCacheStorage, createSearchLLMCache, createSetLLMCache, LLM_CACHE_PREFIX,
} from './llmCache'
import { makeMemoryBlobStore } from './translate.testkit'

describe('LLM 번역 캐시', () => {
    it('없는 키는 null, 넣은 키는 값을 돌려준다', async () => {
        const cache = createLLMCacheStorage(makeMemoryBlobStore())
        expect(await createGetLLMCache(cache)('a')).toBeNull()
        await createSetLLMCache(cache)('a', 'A')
        expect(await createGetLLMCache(cache)('a')).toBe('A')
        await createSetLLMCache(cache)('', 'E')
        expect(await createGetLLMCache(cache)('')).toBe('E')
        expect(await createGetLLMCache(cache)('b')).toBeNull()
    })

    it('찾기는 부분 글자를 포함한 키를 키 순서로 돌려준다(localforage iterate 순서)', async () => {
        const cache = createLLMCacheStorage(makeMemoryBlobStore())
        const set = createSetLLMCache(cache)
        await set('zebra', '1')
        await set('apple pie', '2')
        await set('pineapple', '3')
        expect(await createSearchLLMCache(cache)('apple')).toEqual([
            { key: 'apple pie', value: '2' },
            { key: 'pineapple', value: '3' },
        ])
        expect(await createSearchLLMCache(cache)('')).toHaveLength(3)
    })

    it('내보내기, 가져오기, 비우기', async () => {
        const store = makeMemoryBlobStore()
        const cache = createLLMCacheStorage(store)
        expect(await createImportLLMCacheFromJSON(cache)({ a: 'A', b: 'B' })).toEqual({ count: 2, failed: 0 })
        expect(await createExportLLMCacheAsJSON(cache)()).toEqual({ a: 'A', b: 'B' })
        expect([...store.map.keys()].every((k) => k.startsWith(LLM_CACHE_PREFIX))).toBe(true)
        await createClearLLMCache(cache)()
        expect(await createExportLLMCacheAsJSON(cache)()).toEqual({})
        expect(store.map.size).toBe(0)
    })

    it('가져올 때 저장이 실패한 항목은 failed 로 센다', async () => {
        const store = makeMemoryBlobStore()
        const cache = createLLMCacheStorage(store)
        let n = 0
        const origSet = store.set
        store.set = async (k, d) => { if (++n === 2) throw new Error('x'); return origSet(k, d) }
        expect(await createImportLLMCacheFromJSON(cache)({ a: '1', b: '2', c: '3' })).toEqual({ count: 2, failed: 1 })
    })
})
