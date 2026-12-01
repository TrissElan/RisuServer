import { describe, expect, it } from 'vitest'
import type { Database } from '../../domain/database'
import { createPresetTemplate } from '../../domain/preset'
import { encodeRisuSave } from '../../formats/save/encoder'
import { databaseKey } from './dbBackups'
import { loadData, type LoadDataDeps } from './loadData'
import {
    MemoryBlobStore, makeDatabase, makeDialog, makeIds, makeKV, makeLogger, makeRecordingStore, makeStore,
} from './persistence.testkit'

// 기대값 근거: 원본 reference/src/ts/bootstrap.ts:56-272 (Node 서버판 갈래)
//   순서: 세이브 읽기 → 플러그인 저장소 이전 → 플러그인 불러오기 → 형식 고치기 → botSettingAtStart → makeColdData →
//   loadedStore=true, selectedCharID=-1 → assignIds → registerModelDynamic → 저장 시작 → moduleUpdate → cleanChunks.
//   실패하면 alertError. 이미 불러왔으면(loadedStore) 아무것도 하지 않는다.

function setup(opts: { fail?: Partial<Record<string, Error>>, blob?: MemoryBlobStore, loaded?: boolean } = {}) {
    const order: string[] = []
    const blob = opts.blob ?? new MemoryBlobStore()
    const db = makeStore<Database | null>(null)
    const { dialog, calls } = makeDialog()
    const { logger, errors } = makeLogger()
    const loadedStore = makeRecordingStore(opts.loaded ?? false)
    const selectedCharID = makeRecordingStore(0)
    const botMakerMode = makeRecordingStore(false)
    const LoadingStatusState = makeRecordingStore('')
    const hook = (name: string) => async (..._a: unknown[]) => {
        order.push(name)
        if (opts.fail?.[name]) throw opts.fail[name]
    }
    const deps: LoadDataDeps = {
        blobStore: blob, kv: makeKV(), db, presetTemplate: createPresetTemplate(),
        clock: { now: () => 1_700_000_000_000 }, ids: makeIds('u'), dialog, logger,
        saver: { start: async () => { order.push('saver.start') } },
        stores: { loadedStore, LoadingStatusState, botMakerMode, selectedCharID },
        hooks: {
            migratePluginStorage: hook('migratePluginStorage'),
            loadPlugins: hook('loadPlugins'),
            makeColdData: hook('makeColdData'),
            registerModelDynamic: hook('registerModelDynamic'),
            moduleUpdate: hook('moduleUpdate'),
            getUncleanables: async () => { order.push('getUncleanables'); return [] },
        },
    }
    return { deps, order, blob, db, calls, errors, loadedStore, selectedCharID, botMakerMode, LoadingStatusState }
}

describe('loadData', () => {
    it('원본의 순서대로 불러오고 시작한다', async () => {
        const s = setup()
        await loadData(s.deps)
        await new Promise((r) => setTimeout(r, 20)) // cleanChunks 는 뒤에서 돈다
        expect(s.order).toEqual([
            'migratePluginStorage', 'loadPlugins', 'makeColdData', 'registerModelDynamic', 'saver.start', 'moduleUpdate',
        ])
        // 새 세이브는 채팅 보관(coldstorage)이 켜져 있어 정리 작업은 아무것도 하지 않는다(원본: bootstrap.ts:532-534)
        expect(s.loadedStore.get()).toBe(true)
        expect(s.selectedCharID.history).toEqual([-1])
        expect(s.db.get()).not.toBeNull()
        expect(s.calls.filter((c) => c.name === 'alertError')).toHaveLength(0)
    })

    it('불러온 데이터는 형식이 고쳐진 상태다(formatversion 5)', async () => {
        const s = setup()
        await loadData(s.deps)
        expect(s.db.get()!.formatversion).toBe(5)
    })

    it('이미 불러왔으면 아무것도 하지 않는다', async () => {
        const s = setup({ loaded: true })
        await loadData(s.deps)
        expect(s.order).toEqual([])
        expect(s.db.get()).toBeNull()
    })

    it('진행 글을 원본과 같은 글로 알린다', async () => {
        const s = setup()
        await loadData(s.deps)
        expect(s.LoadingStatusState.history).toEqual([
            'Loading Local Save File...', 'Decoding Local Save File...',
            'Migrating Plugin Storage...', 'Loading Plugins...', 'Checking For Format Update...', 'Updating States...',
        ])
    })

    it('플러그인 저장소 이전이 실패해도 계속하고 로그만 남긴다', async () => {
        const s = setup({ fail: { migratePluginStorage: new Error('migrate failed') } })
        await loadData(s.deps)
        expect(s.errors.some((e) => e[0] === 'Failed to migrate plugin storage:')).toBe(true)
        expect(s.loadedStore.get()).toBe(true)
    })

    it('플러그인 불러오기가 실패해도 조용히 계속한다', async () => {
        const s = setup({ fail: { loadPlugins: new Error('plugin failed') } })
        await loadData(s.deps)
        expect(s.loadedStore.get()).toBe(true)
        expect(s.calls.filter((c) => c.name === 'alertError')).toHaveLength(0)
    })

    it('botSettingAtStart 가 켜져 있으면 봇 만들기 모드를 켠다', async () => {
        const blob = new MemoryBlobStore()
        const db = makeDatabase()
        db.botSettingAtStart = true as false
        blob.map.set(databaseKey, await encodeRisuSave(db))
        const s = setup({ blob })
        await loadData(s.deps)
        expect(s.botMakerMode.history).toEqual([true])
    })

    it('채팅 보관이 꺼져 있으면 정리 작업이 쓰는 에셋 목록을 받아 쓰지 않는 에셋을 지운다', async () => {
        const blob = new MemoryBlobStore()
        const db = makeDatabase()
        db.coldstorage = false
        blob.map.set(databaseKey, await encodeRisuSave(db))
        blob.map.set('assets/drop.png', new Uint8Array(1))
        const s = setup({ blob })
        await loadData(s.deps)
        await new Promise((r) => setTimeout(r, 20))
        expect(s.order).toContain('getUncleanables')
        expect(blob.map.has('assets/drop.png')).toBe(false)
    })

    it('꺼져 있으면 봇 만들기 모드를 건드리지 않는다', async () => {
        const s = setup()
        await loadData(s.deps)
        expect(s.botMakerMode.history).toEqual([])
    })

    it('세이브와 백업이 모두 깨졌으면 오류를 알리고 불러온 것으로 치지 않는다', async () => {
        const blob = new MemoryBlobStore()
        blob.map.set(databaseKey, new Uint8Array([1, 2, 3]))
        const s = setup({ blob })
        await loadData(s.deps)
        const alerts = s.calls.filter((c) => c.name === 'alertError')
        expect(alerts).toHaveLength(1)
        expect(alerts[0].args[0]).toBe('Forage: Your save file is corrupted')
        expect(s.loadedStore.get()).toBe(false)
        expect(s.order).toEqual([])
    })

    it('makeColdData 가 실패하면 오류를 알리고 저장을 시작하지 않는다', async () => {
        const s = setup({ fail: { makeColdData: new Error('cold failed') } })
        await loadData(s.deps)
        expect(s.calls.filter((c) => c.name === 'alertError')).toHaveLength(1)
        expect(s.order).not.toContain('saver.start')
        expect(s.loadedStore.get()).toBe(false)
    })

    it('registerModelDynamic 은 기다리지 않고, 실패하면 오류를 알린다', async () => {
        const s = setup({ fail: { registerModelDynamic: new Error('model failed') } })
        await loadData(s.deps)
        await new Promise((r) => setTimeout(r, 20))
        expect(s.calls.filter((c) => c.name === 'alertError').map((c) => (c.args[0] as Error).message)).toEqual(['model failed'])
        expect(s.order).toContain('saver.start')
    })
})
