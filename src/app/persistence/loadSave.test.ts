import { promises as fs } from 'node:fs'
import path from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createFileBlobStore } from '../../adapters/storage/fileBlobStore'
import type { Database } from '../../domain/database'
import { createPresetTemplate } from '../../domain/preset'
import type { BlobStore } from '../../ports/blobStore'
import { createDbSaver } from './dbSaver'
import { databaseKey, dbBackupKey } from './dbBackups'
import { loadSaveFile, type LoadSaveDeps } from './loadSave'
import {
    MemoryBlobStore, makeDatabase, makeDialog, makeFakeTime, makeKV, makeLogger, makeRecordingStore, makeStore,
} from './persistence.testkit'

// 기대값 근거: 원본 reference/src/ts/bootstrap.ts:121-149 (Node 서버판 읽기)
//   세이브가 없으면 빈 세이브를 만들어 쓰고(126-129), 읽지 못하면 백업을 새 것부터 시도해 처음 성공한 것에서 멈추며(134-145),
//   모두 실패하면 "Forage: Your save file is corrupted" 를 던진다(146-148).

// 임시 폴더는 프로젝트 안(node_modules/.tmp)에만, 이 테스트 파일 몫으로 하나 만든다
let tmpBase = ''
beforeAll(async () => {
    tmpBase = await fs.mkdtemp(path.resolve(__dirname, '../../../node_modules/.tmp/loadSave-'))
})
afterAll(async () => {
    await fs.rm(tmpBase, { recursive: true, force: true })
})

function loadDeps(blobStore: BlobStore, presetTemplate = createPresetTemplate()) {
    const db = makeStore<Database | null>(null)
    const kv = makeKV()
    const status = makeRecordingStore('')
    const { logger, errors } = makeLogger()
    const deps: LoadSaveDeps = { blobStore, kv, db, presetTemplate, logger, stores: { LoadingStatusState: status } }
    return { deps, db, kv, status, errors, presetTemplate }
}

async function saveWith(blob: BlobStore, mutate: (db: Database) => void, nowMs: number) {
    const time = makeFakeTime(nowMs)
    const db = makeStore<Database | null>(makeDatabase())
    const kv = makeKV()
    const { logger } = makeLogger()
    const { dialog } = makeDialog()
    const saver = createDbSaver({
        db, blobStore: blob, kv, clock: time.clock, sleep: time.sleep, timers: time.timers,
        dialog, logger, stores: { saving: makeStore(false) },
    })
    mutate(db.get()!)
    await saver.start()
    await saver.flush()
    await saver.stop()
}

describe('loadSaveFile', () => {
    it('세이브가 없으면 빈 세이브를 만들어 쓰고 기본값으로 시작한다', async () => {
        const blob = new MemoryBlobStore()
        const t = loadDeps(blob)
        await loadSaveFile(t.deps)
        expect(blob.map.has(databaseKey)).toBe(true)
        const db = t.db.get()!
        expect(db.characters).toEqual([])
        // 프리셋이 없으면 디코더가 프리셋 틀 하나를 넣는다(원본: risuSave.ts:652-654)
        expect(db.botPresets.map((p) => p.name)).toEqual(['New Preset'])
        expect(t.status.history).toEqual(['Loading Local Save File...', 'Decoding Local Save File...'])
    })

    it('저장한 세이브를 그대로 읽는다(가짜 저장소)', async () => {
        const blob = new MemoryBlobStore()
        await saveWith(blob, (db) => { db.username = '저장한 이름'; db.temperature = 33 }, 1_700_000_000_000)
        const t = loadDeps(blob)
        await loadSaveFile(t.deps)
        expect(t.db.get()!.username).toBe('저장한 이름')
        expect(t.db.get()!.temperature).toBe(33)
    })

    it('저장한 세이브를 그대로 읽는다(진짜 파일 어댑터)', async () => {
        const dir = path.join(tmpBase, 'persistence', 'roundtrip', 'save')
        await fs.rm(path.dirname(dir), { recursive: true, force: true })
        const blob = createFileBlobStore(dir)
        await saveWith(blob, (db) => { db.username = '파일에 저장한 이름' }, 1_700_000_000_000)
        expect(await blob.keys('database/')).toContain(databaseKey)
        const t = loadDeps(blob)
        await loadSaveFile(t.deps)
        expect(t.db.get()!.username).toBe('파일에 저장한 이름')
    })

    it('SaveKV 도 함께 읽는다', async () => {
        const blob = new MemoryBlobStore()
        const time = makeFakeTime()
        const db = makeStore<Database | null>(makeDatabase())
        const kv = makeKV()
        kv.set('ns', 'k', [1, 2])
        const saver = createDbSaver({
            db, blobStore: blob, kv, clock: time.clock, sleep: time.sleep, timers: time.timers,
            dialog: makeDialog().dialog, logger: makeLogger().logger, stores: { saving: makeStore(false) },
        })
        await saver.start()
        await saver.flush()
        const t = loadDeps(blob)
        await loadSaveFile(t.deps)
        expect(t.kv.get('ns', 'k')).toEqual([1, 2])
    })

    it('세이브가 깨졌으면 가장 새 백업에서 되살린다', async () => {
        const blob = new MemoryBlobStore()
        await saveWith(blob, (db) => { db.username = '옛 백업' }, 1_700_000_000_000)
        await saveWith(blob, (db) => { db.username = '새 백업' }, 1_700_000_100_000)
        blob.map.set(databaseKey, new Uint8Array([1, 2, 3]))
        const t = loadDeps(blob)
        await loadSaveFile(t.deps)
        expect(t.db.get()!.username).toBe('새 백업')
        expect(t.errors.length).toBeGreaterThan(0)
        expect(t.status.history.filter((s) => s.startsWith('Reading Backup File'))).toEqual([
            `Reading Backup File ${(1_700_000_100_000 / 100).toFixed()}...`,
        ])
    })

    it('가장 새 백업도 깨졌으면 그 다음 백업을 쓴다', async () => {
        const blob = new MemoryBlobStore()
        await saveWith(blob, (db) => { db.username = '옛 백업' }, 1_700_000_000_000)
        await saveWith(blob, (db) => { db.username = '새 백업' }, 1_700_000_100_000)
        blob.map.set(databaseKey, new Uint8Array([1, 2, 3]))
        blob.map.set(dbBackupKey(1_700_000_100_000), new Uint8Array([9, 9]))
        const t = loadDeps(blob)
        await loadSaveFile(t.deps)
        expect(t.db.get()!.username).toBe('옛 백업')
        expect(t.status.history.filter((s) => s.startsWith('Reading Backup File'))).toHaveLength(2)
    })

    it('백업도 모두 읽지 못하면 "Forage: Your save file is corrupted" 를 던진다', async () => {
        const blob = new MemoryBlobStore()
        blob.map.set(databaseKey, new Uint8Array([1, 2, 3]))
        blob.map.set(dbBackupKey(1_700_000_000_000), new Uint8Array([4, 5]))
        const t = loadDeps(blob)
        await expect(loadSaveFile(t.deps)).rejects.toBe('Forage: Your save file is corrupted')
    })

    it('백업이 하나도 없어도 같은 오류다', async () => {
        const blob = new MemoryBlobStore()
        blob.map.set(databaseKey, new Uint8Array([1, 2, 3]))
        const t = loadDeps(blob)
        await expect(loadSaveFile(t.deps)).rejects.toBe('Forage: Your save file is corrupted')
    })

    it('되살리는 중에도 백업을 20개로 정리한다', async () => {
        const blob = new MemoryBlobStore()
        await saveWith(blob, (db) => { db.username = '백업' }, 1_700_000_000_000)
        const good = blob.map.get(dbBackupKey(1_700_000_000_000))!
        for (let i = 1; i <= 24; i++) blob.map.set(`database/dbbackup-${i}.bin`, good)
        blob.map.set(databaseKey, new Uint8Array([1, 2, 3]))
        const t = loadDeps(blob)
        await loadSaveFile(t.deps)
        const backups = [...blob.map.keys()].filter((k) => k.startsWith('database/dbbackup-'))
        expect(backups).toHaveLength(20)
    })

    it('프리셋 틀은 받은 객체 하나를 그대로 쓴다', async () => {
        const blob = new MemoryBlobStore()
        const t = loadDeps(blob)
        await loadSaveFile(t.deps)
        // 디코더가 프리셋이 없을 때 틀 객체를 그대로 배열에 넣는다(원본: risuSave.ts:652-654)
        expect(t.db.get()!.botPresets[0]).toBe(t.presetTemplate)
    })
})
