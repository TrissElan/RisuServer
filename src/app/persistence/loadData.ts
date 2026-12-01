// 서버가 시작할 때 데이터를 불러오는 순서. 원본 loadData 의 Node 서버판 갈래다.
import type { botPreset } from '../../domain/botpreset'
import type { Database } from '../../domain/database'
import type { SaveKVStore } from '../../formats/save/saveKV'
import type { BlobStore } from '../../ports/blobStore'
import type { Clock } from '../../ports/clock'
import type { IdGenerator } from '../../ports/id'
import type { Logger } from '../../ports/logger'
import type { Store } from '../../ports/store'
import type { UserDialog } from '../../ports/userDialog'
import { languageFor } from '../../shared/lang'
import { assignIds } from './assignIds'
import { checkNewFormat } from './checkNewFormat'
import { cleanChunks } from './cleanChunks'
import type { DbSaver } from './dbSaver'
import { loadSaveFile } from './loadSave'

export interface LoadDataDeps {
    blobStore: BlobStore
    kv: SaveKVStore
    /** 지금 쓰는 데이터베이스(원본의 DBState.db) */
    db: Store<Database | null>
    /** 프리셋 틀. 프리셋 가져오기에도 같은 객체를 넘긴다 */
    presetTemplate: botPreset
    clock: Clock
    ids: IdGenerator
    dialog: UserDialog
    logger: Logger
    saver: Pick<DbSaver, 'start'>
    /** 원본의 스토어 이름 그대로 */
    stores: {
        loadedStore: Store<boolean>
        /** 원본의 LoadingStatusState.text */
        LoadingStatusState: Store<string>
        botMakerMode: Store<boolean>
        selectedCharID: Store<number>
    }
    /** 다른 영역이 하는 일을 받는다 */
    hooks: {
        /** 원본: reference/src/ts/process/coldstorage.svelte.ts:556 (migratePluginStorage). 진행 글을 받는다 */
        migratePluginStorage(onProgress: (message: string | null) => void): Promise<void>
        /** 원본: reference/src/ts/plugins/plugins.svelte.ts 의 loadPlugins */
        loadPlugins(): Promise<void>
        /** 원본: reference/src/ts/process/coldstorage.svelte.ts:567 (makeColdData) */
        makeColdData(): Promise<void>
        /** 원본: reference/src/ts/model/modellist.ts 의 registerModelDynamic */
        registerModelDynamic(): void | Promise<void>
        /** 원본: reference/src/ts/process/modules.ts:557 (moduleUpdate) */
        moduleUpdate(): void | Promise<void>
        /** 원본: reference/src/ts/globalApi.svelte.ts:1066 (getUncleanables) */
        getUncleanables(db: Database): Promise<string[]>
    }
}

/**
 * 세이브를 읽고, 형식을 고치고, 저장 반복을 시작한다.
 * 실패하면 원본처럼 오류를 알리고 끝낸다(던지지 않는다).
 */
// 원본: reference/src/ts/bootstrap.ts:56-272 (Node 서버판 갈래. 빠진 갈래는 보고서의 표에 있다)
export async function loadData(deps: LoadDataDeps): Promise<void> {
    const { stores, hooks, dialog, logger } = deps
    const loaded = stores.loadedStore.get()
    if (loaded) {
        return
    }
    try {
        await loadSaveFile(deps)

        //plugins stay unloaded until their storage is migrated
        stores.LoadingStatusState.set("Migrating Plugin Storage...")
        try {
            await hooks.migratePluginStorage((message) => {
                if (message) {
                    stores.LoadingStatusState.set(message)
                }
            })
        } catch (error) {
            logger.error('Failed to migrate plugin storage:', error)
        }
        stores.LoadingStatusState.set("Loading Plugins...")
        try {
            await hooks.loadPlugins()
        } catch (error) { }

        stores.LoadingStatusState.set("Checking For Format Update...")
        const loadedDb = deps.db.get() as Database
        await checkNewFormat({
            db: deps.db,
            presetTemplate: deps.presetTemplate,
            clock: deps.clock,
            ids: deps.ids,
            dialog,
            logger,
            language: languageFor(loadedDb.language),
        })
        const db = deps.db.get() as Database

        stores.LoadingStatusState.set("Updating States...")
        if (db.botSettingAtStart) {
            stores.botMakerMode.set(true)
        }
        await hooks.makeColdData()
        stores.loadedStore.set(true)
        stores.selectedCharID.set(-1)
        assignIds(deps.db.get(), deps.ids, logger)
        Promise.resolve(hooks.registerModelDynamic()).catch((error) => dialog.alertError(error))
        deps.saver.start().catch((error) => dialog.alertError(error))
        await hooks.moduleUpdate()
        cleanChunks({
            blobStore: deps.blobStore,
            clock: deps.clock,
            getUncleanables: hooks.getUncleanables,
        }, deps.db.get() as Database).catch((error) => dialog.alertError(error))
    } catch (error) {
        dialog.alertError(error as Error)
    }
}
