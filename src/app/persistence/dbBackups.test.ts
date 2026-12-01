import { describe, expect, it } from 'vitest'
import { dbBackupKey, getDbBackups, parseDbBackupKey } from './dbBackups'
import { MemoryBlobStore } from './persistence.testkit'

// 기대값 근거: 원본 reference/src/ts/globalApi.svelte.ts:471 (이름), 504-518 (해석), 639-686 (목록과 20개 제한)
describe('백업 이름', () => {
    it('이름은 현재 시각을 100 으로 나눠 반올림한 번호다', () => {
        expect(dbBackupKey(1_700_000_000_000)).toBe('database/dbbackup-17000000000.bin')
        // (Date.now() / 100).toFixed() 와 같은 값이어야 한다
        for (const now of [1_700_000_000_049, 1_700_000_000_050, 1_700_000_000_051, 1_700_000_000_149]) {
            expect(dbBackupKey(now)).toBe(`database/dbbackup-${(now / 100).toFixed()}.bin`)
        }
    })

    it('올바른 이름에서 번호를 읽고 아닌 것은 null 이다', () => {
        expect(parseDbBackupKey('database/dbbackup-123.bin')).toBe(123)
        expect(parseDbBackupKey('database/dbbackup-.bin')).toBeNull()
        expect(parseDbBackupKey('database/dbbackup-12a.bin')).toBeNull()
        expect(parseDbBackupKey('database/dbbackup-12.bin.meta')).toBeNull()
        expect(parseDbBackupKey('database/database.bin')).toBeNull()
        expect(parseDbBackupKey('dbbackup-12.bin')).toBeNull()
    })
})

describe('getDbBackups', () => {
    it('번호를 큰 것부터 돌려준다', async () => {
        const blob = new MemoryBlobStore()
        for (const n of [5, 30, 12]) blob.map.set(`database/dbbackup-${n}.bin`, new Uint8Array(1))
        blob.map.set('database/database.bin', new Uint8Array(1))
        expect(await getDbBackups(blob)).toEqual([30, 12, 5])
    })

    it('20개가 넘으면 오래된 것을 지운다', async () => {
        const blob = new MemoryBlobStore()
        for (let n = 1; n <= 25; n++) blob.map.set(`database/dbbackup-${n}.bin`, new Uint8Array(1))
        const got = await getDbBackups(blob)
        expect(got).toEqual(Array.from({ length: 20 }, (_, i) => 25 - i))
        const left = [...blob.map.keys()].sort()
        expect(left).toHaveLength(20)
        expect(left).not.toContain('database/dbbackup-5.bin')
        expect(left).toContain('database/dbbackup-6.bin')
    })

    it('번호가 아닌 파일은 세지도 지우지도 않는다', async () => {
        const blob = new MemoryBlobStore()
        for (let n = 1; n <= 21; n++) blob.map.set(`database/dbbackup-${n}.bin`, new Uint8Array(1))
        blob.map.set('database/dbbackup-x.bin', new Uint8Array(1))
        blob.map.set('database/database.bin', new Uint8Array(1))
        await getDbBackups(blob)
        expect(blob.map.has('database/dbbackup-x.bin')).toBe(true)
        expect(blob.map.has('database/database.bin')).toBe(true)
        expect(blob.map.has('database/dbbackup-1.bin')).toBe(false)
    })
})
