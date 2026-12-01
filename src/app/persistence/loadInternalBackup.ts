// 안에 쌓아 둔 세이브 백업 중 하나를 골라 지금 데이터로 되살린다(사용자가 고른다).
import type { botPreset } from '../../domain/botpreset'
import type { Database } from '../../domain/database'
import { normalizeDatabase } from '../../domain/normalize'
import { decodeRisuSave } from '../../formats/save/decoder'
import type { SaveKVStore } from '../../formats/save/saveKV'
import type { BlobStore } from '../../ports/blobStore'
import type { ClientInfo } from '../../ports/clientInfo'
import type { Logger } from '../../ports/logger'
import type { Store } from '../../ports/store'
import type { UserDialog } from '../../ports/userDialog'
import { createRemoteFilesFromBlobStore } from './remoteFiles'

export interface LoadInternalBackupDeps {
    blobStore: BlobStore
    kv: SaveKVStore
    db: Store<Database | null>
    presetTemplate: botPreset
    dialog: UserDialog
    logger: Logger
    /** 백업 시각 표시는 사용자 브라우저의 언어와 시간대로 만든다(원본의 toLocaleString) */
    clientInfo: ClientInfo
}

// 원본: reference/src/ts/globalApi.svelte.ts:2249-2290 (Node 서버판 갈래)
export async function loadInternalBackup(deps: LoadInternalBackupDeps) {
    const keys = await deps.blobStore.keys()
    const internalBackups: string[] = []
    for (const key of keys) {
        if (key.includes('dbbackup-')) {
            internalBackups.push(key)
        }
    }

    const selectOptions = [
        'Cancel',
        ...(internalBackups.map((a) => {
            return (new Date(parseInt(a.replace('database/dbbackup-', '').replace('dbbackup-', '')) * 100))
                .toLocaleString(deps.clientInfo.language, { timeZone: deps.clientInfo.timeZone })
        }))
    ]

    const alertResult = parseInt(
        await deps.dialog.alertSelect(selectOptions)
    ) - 1

    if (alertResult === -1) {
        return
    }

    const selectedBackup = internalBackups[alertResult]

    const data = await deps.blobStore.get(selectedBackup)

    const decoded = await decodeRisuSave(data as Uint8Array, {
        presetTemplate: deps.presetTemplate,
        remoteFiles: createRemoteFilesFromBlobStore(deps.blobStore),
        log: deps.logger,
    })
    deps.db.set(normalizeDatabase(decoded.database, deps.presetTemplate))
    deps.kv.load(decoded.kv)

    deps.dialog.alertNormal('Loaded backup')
}
