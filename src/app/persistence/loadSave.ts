// 세이브 파일을 읽어 데이터베이스로 만든다. 읽지 못하면 백업에서 새 것부터 되살린다.
import type { botPreset } from '../../domain/botpreset'
import type { Database } from '../../domain/database'
import { normalizeDatabase } from '../../domain/normalize'
import { decodeRisuSave } from '../../formats/save/decoder'
import { encodeRisuSave } from '../../formats/save/encoder'
import type { SaveKVStore } from '../../formats/save/saveKV'
import type { BlobStore } from '../../ports/blobStore'
import type { Logger } from '../../ports/logger'
import type { Store } from '../../ports/store'
import { checkNullish } from '../../shared/text'
import { databaseKey, dbBackupPrefix, dbBackupSuffix, getDbBackups } from './dbBackups'
import { createRemoteFilesFromBlobStore } from './remoteFiles'

export interface LoadSaveDeps {
    blobStore: BlobStore
    kv: SaveKVStore
    /** 지금 쓰는 데이터베이스(원본의 DBState.db) */
    db: Store<Database | null>
    /**
     * 프리셋 틀. normalizeDatabase, 세이브 디코더, 프리셋 가져오기에 같은 객체를 넘겨야 한다(AGENTS.md "연결할 때 지킬 것").
     */
    presetTemplate: botPreset
    logger: Logger
    stores: {
        /** 원본의 LoadingStatusState.text */
        LoadingStatusState: Store<string>
    }
}

/**
 * 세이브 바이트를 읽어 데이터베이스와 SaveKV 를 지금 것으로 바꾼다.
 */
// 원본: reference/src/ts/bootstrap.ts:518-522 (applyDecodedSave). setDatabase 는 normalizeDatabase 와 같다.
export async function applyDecodedSave(deps: LoadSaveDeps, data: Uint8Array) {
    const { database, kv } = await decodeRisuSave(data, {
        presetTemplate: deps.presetTemplate,
        remoteFiles: createRemoteFilesFromBlobStore(deps.blobStore),
        log: deps.logger,
    })
    deps.db.set(normalizeDatabase(database, deps.presetTemplate))
    deps.kv.load(kv)
}

/**
 * 현재 세이브 파일을 읽는다. 없으면 빈 세이브를 만들어 쓰고, 읽지 못하면 백업을 새 것부터 시도한다.
 */
// 원본: reference/src/ts/bootstrap.ts:121-149 (Node 서버판 갈래)
export async function loadSaveFile(deps: LoadSaveDeps): Promise<void> {
    const { blobStore, logger } = deps
    const status = deps.stores.LoadingStatusState

    status.set("Loading Local Save File...")
    let gotStorage: Uint8Array | null = await blobStore.get(databaseKey)
    status.set("Decoding Local Save File...")
    if (checkNullish(gotStorage)) {
        gotStorage = await encodeRisuSave({})
        await blobStore.set(databaseKey, gotStorage)
    }
    try {
        await applyDecodedSave(deps, gotStorage as Uint8Array)
    } catch (error) {
        logger.error(error)
        const backups = await getDbBackups(blobStore)
        let backupLoaded = false
        for (const backup of backups) {
            try {
                status.set(`Reading Backup File ${backup}...`)
                const backupData = await blobStore.get(`${dbBackupPrefix}${backup}${dbBackupSuffix}`)
                await applyDecodedSave(deps, backupData as Uint8Array)
                backupLoaded = true
                // Backups are newest first; stop at the newest one that loads
                break
            } catch (error) { }
        }
        if (!backupLoaded) {
            throw "Forage: Your save file is corrupted"
        }
    }
}
