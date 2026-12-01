import { describe, expect, it } from 'vitest'
import type { Database } from '../../domain/database'
import { createPresetTemplate } from '../../domain/preset'
import { encodeRisuSave } from '../../formats/save/encoder'
import { databaseKey } from './dbBackups'
import { reloadApp, type ReloadAppDeps } from './reloadApp'
import {
    MemoryBlobStore, makeDatabase, makeDialog, makeIds, makeKV, makeLogger, makeRecordingStore, makeStore,
} from './persistence.testkit'

// 기대값 근거: 원본 reference/src/ts/drive/backuplocal.ts:611 (페이지를 다시 띄움) → reference/src/ts/bootstrap.ts:56-272 (loadData 전체를 처음부터)

function setup() {
    const order: string[] = []
    const blob = new MemoryBlobStore()
    const db = makeStore<Database | null>(null)
    const { dialog, calls } = makeDialog()
    const { logger } = makeLogger()
    const loadedStore = makeRecordingStore(false)
    const hook = (name: string) => async (..._a: unknown[]) => { order.push(name) }
    const deps: ReloadAppDeps = {
        blobStore: blob, kv: makeKV(), db, presetTemplate: createPresetTemplate(),
        clock: { now: () => 1_700_000_000_000 }, ids: makeIds('u'), dialog, logger,
        saver: {
            start: async () => { order.push('saver.start') },
            stop: async () => { order.push('saver.stop') },
        },
        screenRefresh: { reloadGui: () => { order.push('reloadGui') } },
        unloadAllPlugins: async () => { order.push('unloadAllPlugins') },
        resetSessionScreens: () => { order.push('resetSessionScreens') },
        stores: {
            loadedStore,
            LoadingStatusState: makeRecordingStore(''),
            botMakerMode: makeRecordingStore(false),
            selectedCharID: makeRecordingStore(0),
        },
        hooks: {
            migratePluginStorage: hook('migratePluginStorage'),
            loadPlugins: hook('loadPlugins'),
            makeColdData: hook('makeColdData'),
            registerModelDynamic: hook('registerModelDynamic'),
            moduleUpdate: hook('moduleUpdate'),
            getUncleanables: async () => [],
        },
    }
    return { deps, order, blob, db, calls, loadedStore }
}

describe('reloadApp', () => {
    it('저장기를 멈추고, 처음 실행과 같은 순서로 불러오고, 저장을 다시 시작한 뒤 화면을 다시 그린다', async () => {
        const s = setup()
        await reloadApp(s.deps)
        expect(s.order).toEqual([
            'saver.stop', 'unloadAllPlugins', 'resetSessionScreens', 'migratePluginStorage', 'loadPlugins', 'makeColdData', 'registerModelDynamic', 'saver.start', 'moduleUpdate', 'reloadGui',
        ])
        expect(s.loadedStore.get()).toBe(true)
        expect(s.calls.filter((c) => c.name === 'alertError')).toHaveLength(0)
    })

    it('resetSessionScreens 가 불릴 때 loadedStore 는 아직 이전 값이고, 그 뒤에 거짓으로 돌린다', async () => {
        const s = setup()
        s.loadedStore.set(true)
        let seenAtReset: boolean | undefined
        s.deps.resetSessionScreens = () => { seenAtReset = s.loadedStore.get(); s.order.push('resetSessionScreens') }
        let seenAtUnload: boolean | undefined
        s.deps.unloadAllPlugins = async () => { seenAtUnload = s.loadedStore.get(); s.order.push('unloadAllPlugins') }
        await reloadApp(s.deps)
        expect(seenAtUnload).toBe(true)
        expect(seenAtReset).toBe(true)
        expect(s.order.indexOf('resetSessionScreens')).toBeLessThan(s.order.indexOf('migratePluginStorage'))
        expect(s.loadedStore.get()).toBe(true)
        // 기록 필드는 처음 값(false)을 담지 않는다: 처음 set(true), reloadApp 의 set(false), loadData 의 set(true)
        expect(s.loadedStore.history).toEqual([true, false, true])
    })

    it('이미 불러온 상태(loadedStore 참)여도 다시 불러온다', async () => {
        const s = setup()
        s.loadedStore.set(true)
        await reloadApp(s.deps)
        expect(s.order).toContain('makeColdData')
        expect(s.order).toContain('saver.start')
        expect(s.order.at(-1)).toBe('reloadGui')
        expect(s.loadedStore.get()).toBe(true)
    })

    it('세이브를 다시 읽어 데이터베이스가 새 객체가 된다', async () => {
        const s = setup()
        const old = makeDatabase()
        old.username = '옛 이름'
        s.db.set(old)
        s.loadedStore.set(true)
        const saved = makeDatabase()
        saved.username = '새 이름'
        s.blob.map.set(databaseKey, await encodeRisuSave(saved))
        await reloadApp(s.deps)
        expect(s.db.get()).not.toBe(old)
        expect(s.db.get()!.username).toBe('새 이름')
    })
})
