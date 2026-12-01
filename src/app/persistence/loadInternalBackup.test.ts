import { describe, expect, it } from 'vitest'
import type { Database } from '../../domain/database'
import { createPresetTemplate } from '../../domain/preset'
import { createDbSaver } from './dbSaver'
import { dbBackupKey } from './dbBackups'
import { loadInternalBackup } from './loadInternalBackup'
import { MemoryBlobStore, makeDatabase, makeDialog, makeFakeTime, makeKV, makeLogger, makeStore } from './persistence.testkit'

// 기대값 근거: 원본 reference/src/ts/globalApi.svelte.ts:2249-2290 (loadInternalBackup)
//   목록은 'Cancel' 다음에 백업마다 시각 글, 고른 번호 - 1 이 백업, 0('Cancel')이면 끝, 되살린 뒤 'Loaded backup' 알림
async function saveBackup(blob: MemoryBlobStore, username: string, nowMs: number) {
    const time = makeFakeTime(nowMs)
    const db = makeStore<Database | null>(makeDatabase())
    db.get()!.username = username
    const saver = createDbSaver({
        db, blobStore: blob, kv: makeKV(), clock: time.clock, sleep: time.sleep, timers: time.timers,
        dialog: makeDialog().dialog, logger: makeLogger().logger, stores: { saving: makeStore(false) },
    })
    await saver.start()
    await saver.flush()
    await saver.stop()
}

describe('loadInternalBackup', () => {
    async function setup(answer: string) {
        const blob = new MemoryBlobStore()
        await saveBackup(blob, '첫째', 1_700_000_000_000)
        await saveBackup(blob, '둘째', 1_700_000_100_000)
        const db = makeStore<Database | null>(makeDatabase())
        db.get()!.username = '지금'
        const kv = makeKV()
        const { dialog, calls } = makeDialog({ alertSelect: [answer] })
        const run = () => loadInternalBackup({
            blobStore: blob, kv, db, presetTemplate: createPresetTemplate(), dialog, logger: makeLogger().logger,
            clientInfo: { screenWidth: 1, screenHeight: 1, language: 'en-US', timeZone: 'Asia/Seoul' },
        })
        return { blob, db, calls, run }
    }

    it('목록은 Cancel 다음에 백업 시각을 사용자의 언어와 시간대로 보여 준다', async () => {
        const s = await setup('0')
        await s.run()
        const options = s.calls.find((c) => c.name === 'alertSelect')!.args[0] as string[]
        expect(options).toHaveLength(3)
        expect(options[0]).toBe('Cancel')
        const label = (ms: number) => new Date(Number((ms / 100).toFixed()) * 100).toLocaleString('en-US', { timeZone: 'Asia/Seoul' })
        expect(options.slice(1).sort()).toEqual([label(1_700_000_000_000), label(1_700_000_100_000)].sort())
    })

    it('Cancel 을 고르면 아무것도 바꾸지 않는다', async () => {
        const s = await setup('0')
        await s.run()
        expect(s.db.get()!.username).toBe('지금')
        expect(s.calls.map((c) => c.name)).toEqual(['alertSelect'])
    })

    it('백업을 고르면 그 백업으로 바꾸고 알린다', async () => {
        const s = await setup('1')
        // 가짜 저장소의 키는 넣은 순서라 목록의 첫 백업은 먼저 저장한 것이다
        expect((await s.blob.keys()).filter((k) => k.includes('dbbackup-'))[0]).toBe(dbBackupKey(1_700_000_000_000))
        await s.run()
        expect(s.db.get()!.username).toBe('첫째')
        expect(s.calls.at(-1)).toEqual({ name: 'alertNormal', args: ['Loaded backup'] })
    })

    it('두 번째를 고르면 목록의 두 번째 백업이다', async () => {
        const s = await setup('2')
        await s.run()
        expect(s.db.get()!.username).toBe('둘째')
    })
})
