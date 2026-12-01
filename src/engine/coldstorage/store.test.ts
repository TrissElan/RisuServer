import { describe, expect, it } from 'vitest'
import { gunzipSync } from 'fflate'
import { createColdStorageStore } from './store'
import { MemoryBlobStore, silentLogger } from './coldstorage.testkit'

// 기대값은 원본 reference/src/ts/process/coldstorage.svelte.ts 의 Node 서버판 갈래(43-83, 116-132, 160-179, 222-228, 291-299)를 읽어 구했다.
function make(now = 1_700_000_000_000) {
    const blob = new MemoryBlobStore()
    const store = createColdStorageStore({ blobStore: blob, clock: { now: () => now }, logger: silentLogger })
    return { blob, store }
}

describe('coldstorage store', () => {
    it('저장한 값을 그대로 읽는다', async () => {
        const { store } = make()
        const value = { character: { name: '이름', chats: [] }, n: [1, 2, 3] }
        expect(await store.set('k1', value)).toBe(true)
        expect(await store.get('k1')).toEqual(value)
    })

    it("키는 'coldstorage/<키>' 이름으로 gzip 압축된 JSON 이다", async () => {
        const { store, blob } = make()
        await store.set('abc', { message: [] })
        expect([...blob.map.keys()]).toEqual(['coldstorage/abc'])
        const bytes = blob.map.get('coldstorage/abc')!
        expect(bytes[0]).toBe(0x1f)
        expect(bytes[1]).toBe(0x8b)
        expect(new TextDecoder().decode(gunzipSync(bytes))).toBe('{"message":[]}')
    })

    it('gzip 머리의 시각은 Clock 의 값이다', async () => {
        const { store, blob } = make(1_700_000_123_999)
        await store.set('abc', { message: [] })
        const b = blob.map.get('coldstorage/abc')!
        const mtime = (b[4] | (b[5] << 8) | (b[6] << 16) | (b[7] << 24)) >>> 0
        expect(mtime).toBe(1_700_000_123)
    })

    it('undefined 는 null 로 저장된다', async () => {
        const { store, blob } = make()
        expect(await store.set('u', undefined)).toBe(true)
        expect(new TextDecoder().decode(gunzipSync(blob.map.get('coldstorage/u')!))).toBe('null')
        expect(await store.get('u')).toBeNull()
    })

    it('없는 키와 깨진 데이터는 null 이다', async () => {
        const { store, blob } = make()
        expect(await store.get('none')).toBeNull()
        blob.map.set('coldstorage/bad', new Uint8Array([1, 2, 3, 4]))
        expect(await store.get('bad')).toBeNull()
    })

    it('압축은 되었지만 JSON 이 아니면 null 이다', async () => {
        const { store, blob } = make()
        const { gzipSync } = await import('fflate')
        blob.map.set('coldstorage/notjson', gzipSync(new TextEncoder().encode('{oops')))
        expect(await store.get('notjson')).toBeNull()
    })

    it('쓰기가 실패하면 거짓을 돌려준다', async () => {
        const { store, blob } = make()
        blob.failSet = true
        expect(await store.set('k', { a: 1 })).toBe(false)
        expect(blob.map.size).toBe(0)
    })

    it('값을 JSON 으로 만들 수 없으면 거짓을 돌려준다', async () => {
        const { store, blob } = make()
        const cyclic: any = {}
        cyclic.self = cyclic
        expect(await store.set('c', cyclic)).toBe(false)
        expect(blob.map.size).toBe(0)
    })

    it('목록은 coldstorage/ 아래 키만 접두어 없이 돌려준다', async () => {
        const { store, blob } = make()
        await store.set('a', 1)
        await store.set('b', 2)
        blob.map.set('assets/x.png', new Uint8Array([1]))
        expect((await store.list()).items.sort()).toEqual(['a', 'b'])
    })

    it('지운 키는 읽히지 않고, 지우기가 실패해도 던지지 않는다', async () => {
        const { store, blob } = make()
        await store.set('a', 1)
        await store.set('b', 2)
        await store.remove(['a', 'zzz'])
        expect(await store.get('a')).toBeNull()
        expect(await store.get('b')).toBe(2)
        blob.failRemove = true
        await expect(store.remove(['b'])).resolves.toBeUndefined()
        expect(await store.get('b')).toBe(2)
    })
})
