import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { createVectorCache } from './vectorCache'
import { memoryBlobStore } from './embedding.testkit'

// 기대값의 근거: 원본은 localforage(구조화 복제)에 넣어 같은 값·같은 타입을 돌려준다
// (reference/src/ts/process/memory/hypamemory.ts:46-48, reference/src/ts/process/memory/hypamemoryv2.ts:35-36).
function make() {
    const blobStore = memoryBlobStore()
    return { blobStore, cache: createVectorCache(blobStore) }
}

describe('벡터 캐시 왕복', () => {
    it('Float32Array 는 비트까지 같게 Float32Array 로 돌아온다', async () => {
        const { cache } = make()
        const embedding = new Float32Array([0.1, -0.2, 1e-40, -0, Infinity, NaN])
        await cache.setItem('k', { content: 'a', embedding })
        const r = await cache.getItem<{ content: string, embedding: Float32Array }>('k')
        expect(r!.embedding instanceof Float32Array).toBe(true)
        expect(r!.embedding.length).toBe(6)
        for (let i = 0; i < embedding.length; i++) {
            expect(Object.is(r!.embedding[i], embedding[i])).toBe(true)
        }
    })

    it('byteOffset 이 0 이 아닌 subarray', async () => {
        const { cache } = make()
        const embedding = new Float32Array([9, 1, 2, 3, 9]).subarray(1, 4)
        await cache.setItem('k', { content: 'a', embedding })
        const r = await cache.getItem<{ embedding: Float32Array }>('k')
        expect(r!.embedding instanceof Float32Array).toBe(true)
        expect(Array.from(r!.embedding)).toEqual([1, 2, 3])
    })

    it('빈 Float32Array', async () => {
        const { cache } = make()
        await cache.setItem('k', { content: 'a', embedding: new Float32Array(0) })
        const r = await cache.getItem<{ embedding: Float32Array }>('k')
        expect(r!.embedding instanceof Float32Array).toBe(true)
        expect(r!.embedding.length).toBe(0)
    })

    it('number[] 는 배열로 같은 값이 돌아온다', async () => {
        const { cache } = make()
        const embedding = [0.1, 0.2, 0.30000000000000004]
        await cache.setItem('k', { content: 'a', embedding })
        const r = await cache.getItem<{ embedding: number[] }>('k')
        expect(Array.isArray(r!.embedding)).toBe(true)
        expect(r!.embedding instanceof Float32Array).toBe(false)
        expect(r!.embedding).toEqual(embedding)
    })

    it('값이 undefined 인 키도 남는다', async () => {
        const { cache } = make()
        await cache.setItem('k', { content: 'e', embedding: new Float32Array([1]), metadata: undefined })
        const r = await cache.getItem<Record<string, unknown>>('k')
        expect('metadata' in r!).toBe(true)
        expect(r!.metadata).toBeUndefined()
        expect(Object.keys(r!)).toEqual(['content', 'embedding', 'metadata'])
    })

    it('없는 키는 null', async () => {
        const { cache } = make()
        expect(await cache.getItem('none')).toBeNull()
    })

    it('같은 키에 두 번 넣으면 나중 값, 다른 키는 서로 덮지 않는다', async () => {
        const { cache } = make()
        await cache.setItem('a', { content: 'first' })
        await cache.setItem('a', { content: 'second' })
        await cache.setItem('b', { content: 'other' })
        expect(await cache.getItem('a')).toEqual({ content: 'second' })
        expect(await cache.getItem('b')).toEqual({ content: 'other' })
    })

    it('저장소 키 모양', async () => {
        const { cache, blobStore } = make()
        await cache.setItem('a', { content: 'x' })
        await cache.setItem('b', { content: 'y' })
        expect(blobStore.map.size).toBe(2)
        for (const k of blobStore.map.keys()) {
            expect(k).toMatch(/^hypaVector\/[0-9a-f]{64}$/)
        }
    })

    it('저장소 키는 원본 키 문자열(UTF-8)의 SHA-256 hex 이다', async () => {
        for (const key of ['apple|custom', '한국어|custom-m1']) {
            const { cache, blobStore } = make()
            await cache.setItem(key, { content: 'x' })
            const expected = 'hypaVector/' + createHash('sha256').update(key, 'utf8').digest('hex')
            expect([...blobStore.map.keys()]).toEqual([expected])
            expect(await cache.getItem(key)).toEqual({ content: 'x' })
        }
    })

    it('읽기는 실제 시간을 쓰지 않는다(메모리 저장소 위에서 setTimeout 보다 먼저 끝난다)', async () => {
        const { cache } = make()
        let timer = false
        setTimeout(() => { timer = true }, 0)
        await cache.getItem('x')
        for (let i = 0; i < 10; i++) await Promise.resolve()
        expect(timer).toBe(false)
    })

    it('배열 안 객체의 Float32Array', async () => {
        const { cache } = make()
        await cache.setItem('k', [{ embedding: new Float32Array([0.5]) }])
        const r = await cache.getItem<{ embedding: Float32Array }[]>('k')
        expect(r![0].embedding instanceof Float32Array).toBe(true)
        expect(Array.from(r![0].embedding)).toEqual([0.5])
    })
})
