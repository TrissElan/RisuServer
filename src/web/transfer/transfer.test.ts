import { describe, expect, it } from 'vitest'
import { createClock } from '../../app/session/session.testkit'
import { BodyTooLargeError } from '../http/body'
import { createDownloadStore } from './downloadStore'
import { MAX_UPLOAD_BYTES_PER_SESSION, MAX_UPLOADS_PER_SESSION, createUploadStore } from './uploadStore'

function parts() {
    const clock = createClock(1000)
    let n = 0
    return { clock, ids: { uuid: () => `id${++n}` }, random: { random: () => 0.5 } }
}

const file = (name: string) => ({ name, type: 'text/plain', size: 1, bytes: new Uint8Array([1]) })

describe('올린 파일 보관', () => {
    it('세션별로 맡고, 한 번 받아 가면 지운다', () => {
        const store = createUploadStore({ ...parts(), ttlMs: 1000 })
        const ref = store.put('s1', file('a'))
        expect(ref).toMatchObject({ name: 'a', type: 'text/plain', size: 1 })
        expect(store.size()).toBe(1)
        expect(store.take('s2', [ref.uploadId])).toBeNull()
        expect(store.take('s1', [ref.uploadId])!.map((f) => f.name)).toEqual(['a'])
        expect(store.take('s1', [ref.uploadId])).toBeNull()
        expect(store.size()).toBe(0)
    })

    it('하나라도 못 받으면 아무것도 지우지 않는다. 같은 id 를 두 번 적어도 못 받는다', () => {
        const store = createUploadStore({ ...parts(), ttlMs: 1000 })
        const a = store.put('s1', file('a'))
        const b = store.put('s1', file('b'))
        expect(store.take('s1', [a.uploadId, 'missing'])).toBeNull()
        expect(store.take('s1', [a.uploadId, a.uploadId])).toBeNull()
        expect(store.size()).toBe(2)
        expect(store.take('s1', [b.uploadId, a.uploadId])!.map((f) => f.name)).toEqual(['b', 'a'])
    })

    it('수명이 지나면 받지 못하고 purge 가 치운다', () => {
        const p = parts()
        const store = createUploadStore({ ...p, ttlMs: 1000 })
        const a = store.put('s1', file('a'))
        store.put('s1', file('b'))
        p.clock.value += 999
        expect(store.take('s1', [a.uploadId])).not.toBeNull()
        const c = store.put('s1', file('c'))
        p.clock.value += 1000
        expect(store.take('s1', [c.uploadId])).toBeNull()
        store.purge()
        expect(store.size()).toBe(0)
    })

    it('세션을 치우면 그 세션의 것을 지운다', () => {
        const store = createUploadStore({ ...parts(), ttlMs: 1000 })
        store.put('s1', file('a'))
        const b = store.put('s2', file('b'))
        store.dropSession('s1')
        expect(store.size()).toBe(1)
        expect(store.take('s2', [b.uploadId])).not.toBeNull()
    })
})

describe('올린 파일의 세션별 한도', () => {
    const sized = (size: number) => ({ name: 'a', type: 'text/plain', size, bytes: new Uint8Array(0) })

    it('한도는 개수 64, 합계 256 MiB 이다', () => {
        expect(MAX_UPLOADS_PER_SESSION).toBe(64)
        expect(MAX_UPLOAD_BYTES_PER_SESSION).toBe(256 * 1024 * 1024)
    })

    it('개수가 한도를 넘으면 BodyTooLargeError, 다른 세션에는 영향이 없다', () => {
        const store = createUploadStore({ ...parts(), ttlMs: 1000 })
        for (let i = 0; i < 64; i++) {
            store.put('s1', sized(1))
        }
        expect(() => store.put('s1', sized(1))).toThrow(BodyTooLargeError)
        expect(store.size()).toBe(64)
        expect(() => store.put('s2', sized(1))).not.toThrow()
    })

    it('합계 크기가 한도를 넘으면 BodyTooLargeError(딱 한도까지는 받는다)', () => {
        const store = createUploadStore({ ...parts(), ttlMs: 1000 })
        const mib = 1024 * 1024
        store.put('s1', sized(100 * mib))
        store.put('s1', sized(100 * mib))
        expect(() => store.put('s1', sized(57 * mib))).toThrow(BodyTooLargeError)
        expect(() => store.put('s1', sized(56 * mib))).not.toThrow()
        expect(() => store.put('s1', sized(1))).toThrow(BodyTooLargeError)
    })

    it('받아 가거나 만료되거나 세션이 치워지면 그만큼 다시 받는다', () => {
        const p = parts()
        const store = createUploadStore({ ...p, ttlMs: 1000 })
        const ids: string[] = []
        for (let i = 0; i < 64; i++) {
            ids.push(store.put('s1', sized(1)).uploadId)
        }
        expect(() => store.put('s1', sized(1))).toThrow(BodyTooLargeError)
        store.take('s1', [ids[0]])
        expect(() => store.put('s1', sized(1))).not.toThrow()
        expect(() => store.put('s1', sized(1))).toThrow(BodyTooLargeError)
        p.clock.value += 1000
        expect(() => store.put('s1', sized(1))).not.toThrow()
        store.dropSession('s1')
        expect(store.size()).toBe(0)
    })
})

describe('내려받기 주소', () => {
    it('경로는 /_/dl/<id> 이고 id 는 식별자 생성기와 난수로 만든다', () => {
        const store = createDownloadStore({ ...parts(), ttlMs: 1000 })
        const url = store.create('s1', { name: 'a', mimeType: 'text/plain', bytes: new Uint8Array([1]) })
        expect(url).toBe('/_/dl/id1' + '7fffffff')
        const other = store.create('s1', { name: 'a', mimeType: 'text/plain', bytes: new Uint8Array([1]) })
        expect(other).not.toBe(url)
    })

    it('만든 세션만 한 번 받을 수 있다', () => {
        const store = createDownloadStore({ ...parts(), ttlMs: 1000 })
        const id = store.create('s1', { name: 'a', mimeType: 'text/plain', bytes: new Uint8Array([7]) }).slice('/_/dl/'.length)
        expect(store.consume('s2', id)).toBeNull()
        expect(store.size()).toBe(1)
        expect(Array.from(store.consume('s1', id)!.bytes)).toEqual([7])
        expect(store.consume('s1', id)).toBeNull()
        expect(store.consume('s1', 'nope')).toBeNull()
    })

    it('만료되면 받지 못하고 지워진다', () => {
        const p = parts()
        const store = createDownloadStore({ ...p, ttlMs: 1000 })
        const id = store.create('s1', { name: 'a', mimeType: 'text/plain', bytes: new Uint8Array() }).slice('/_/dl/'.length)
        p.clock.value += 1000
        expect(store.consume('s1', id)).toBeNull()
        expect(store.size()).toBe(0)
        store.create('s1', { name: 'b', mimeType: 'text/plain', bytes: new Uint8Array() })
        p.clock.value += 1000
        store.purge()
        expect(store.size()).toBe(0)
    })
})
