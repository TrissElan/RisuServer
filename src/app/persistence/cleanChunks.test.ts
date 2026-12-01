import { describe, expect, it } from 'vitest'
import type { Database } from '../../domain/database'
import { createBlankChar } from '../../domain/characterLookup'
import { cleanChunks } from './cleanChunks'
import { MemoryBlobStore, makeDatabase, makeIds } from './persistence.testkit'

// 기대값 근거: 원본 reference/src/ts/bootstrap.ts:524-651 (Node 서버판 갈래 605-650)
const NOW = 1_700_000_000_000
const day = 1000 * 60 * 60 * 24
const enc = (v: unknown) => new TextEncoder().encode(JSON.stringify(v))

function setup(over: Partial<Database> = {}, uncleanable: string[] = []) {
    const blob = new MemoryBlobStore()
    const db = makeDatabase()
    Object.assign(db, over)
    const run = (options?: { cleanColdStorage?: boolean }) =>
        cleanChunks({ blobStore: blob, clock: { now: () => NOW }, getUncleanables: async () => uncleanable }, db, options)
    return { blob, db, run }
}

describe('cleanChunks', () => {
    it('쓰지 않는 에셋 파일을 지우고 쓰는 것은 남긴다', async () => {
        const s = setup({ coldstorage: false }, ['keep.png'])
        s.blob.map.set('assets/keep.png', new Uint8Array(1))
        s.blob.map.set('assets/drop.png', new Uint8Array(1))
        s.blob.map.set('database/database.bin', new Uint8Array(1))
        await s.run()
        expect([...s.blob.map.keys()].sort()).toEqual(['assets/keep.png', 'database/database.bin'])
    })

    it('채팅 보관(coldstorage)을 쓰면 옵션이 없는 한 아무것도 지우지 않는다', async () => {
        const s = setup({ coldstorage: true })
        s.blob.map.set('assets/drop.png', new Uint8Array(1))
        await s.run()
        expect(s.blob.map.has('assets/drop.png')).toBe(true)
        await s.run({ cleanColdStorage: true })
        expect(s.blob.map.has('assets/drop.png')).toBe(false)
    })

    it('계정 동기화를 쓰는 세이브면 아무것도 지우지 않는다', async () => {
        const s = setup({ coldstorage: false, account: { useSync: true } as any })
        s.blob.map.set('assets/drop.png', new Uint8Array(1))
        await s.run()
        expect(s.blob.map.has('assets/drop.png')).toBe(true)
    })

    it('캐릭터가 있는 remote 파일은 그대로 둔다', async () => {
        const s = setup({ coldstorage: false })
        const c = createBlankChar(makeIds('c').uuid)
        s.db.characters = [c]
        s.blob.map.set(`remotes/${c.chaId}.local.bin`, new Uint8Array(1))
        await s.run()
        expect(s.blob.map.has(`remotes/${c.chaId}.local.bin`)).toBe(true)
        expect([...s.blob.map.keys()]).toEqual([`remotes/${c.chaId}.local.bin`])
    })

    it('캐릭터가 없는 remote 파일은 처음엔 쓴 시각 파일(.meta)만 만든다', async () => {
        const s = setup({ coldstorage: false })
        s.blob.map.set('remotes/gone.local.bin', new Uint8Array(1))
        await s.run()
        expect(s.blob.map.has('remotes/gone.local.bin')).toBe(true)
        expect(JSON.parse(new TextDecoder().decode(s.blob.map.get('remotes/gone.local.bin.meta')!))).toEqual({ lastUsed: NOW })
    })

    it('쓰지 않은 지 7일이 넘으면 remote 파일을 지운다(7일 정확히는 남긴다)', async () => {
        const s = setup({ coldstorage: false })
        s.blob.map.set('remotes/old.local.bin', new Uint8Array(1))
        s.blob.map.set('remotes/old.local.bin.meta', enc({ lastUsed: NOW - 7 * day - 1 }))
        s.blob.map.set('remotes/edge.local.bin', new Uint8Array(1))
        s.blob.map.set('remotes/edge.local.bin.meta', enc({ lastUsed: NOW - 7 * day }))
        await s.run()
        expect(s.blob.map.has('remotes/old.local.bin')).toBe(false)
        expect(s.blob.map.has('remotes/edge.local.bin')).toBe(true)
        // 원본은 .meta 를 지우지 않는다
        expect(s.blob.map.has('remotes/old.local.bin.meta')).toBe(true)
    })

    it('.meta 가 깨졌으면 지우지 않는다', async () => {
        const s = setup({ coldstorage: false })
        s.blob.map.set('remotes/bad.local.bin', new Uint8Array(1))
        s.blob.map.set('remotes/bad.local.bin.meta', new TextEncoder().encode('not json'))
        await s.run()
        expect(s.blob.map.has('remotes/bad.local.bin')).toBe(true)
    })

    it('경로 구분자가 \\ 인 에셋 이름도 마지막 조각으로 비교한다', async () => {
        const s = setup({ coldstorage: false }, ['a.png'])
        s.blob.map.set('assets/x\\a.png', new Uint8Array(1))
        await s.run()
        expect(s.blob.map.has('assets/x\\a.png')).toBe(true)
    })
})
