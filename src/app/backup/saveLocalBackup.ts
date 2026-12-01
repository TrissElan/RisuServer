// 로컬 백업 파일을 만든다(전체 백업과 부분 백업). 무엇을 모아 어떤 순서로 쓰는지, 진행 표시, 확인창, 알림을 맡는다.
import type { Database } from '../../domain/database'
import {
    collectColdStorageBackupPayloads,
    confirmIncompleteColdStorageOperation,
} from '../../engine/coldstorage/keys'
import { databaseEntryName, encryptionEntryName } from '../../formats/backup/entry'
import { encodeEncryptionMeta, encryptBackupDatabase } from '../../formats/backup/encryption'
import { encodeRisuSave } from '../../formats/save/encoder'
import { collectFullAssetMap, collectPartialAssetMap, type AssetMap } from './assetMap'
import { createBackupWriter } from './backupWriter'
import { missingAssetsReport, skippingNote } from './skipReport'
import type { ByteSink } from '../shared/fileTransfer'
import type { LocalBackupDeps } from './types'

export interface SaveLocalBackupArgs {
    /** 백업 파일을 받을 곳을 연다. 열지 못하면(사용자가 취소 등) null 을 돌려준다. 원본의 `writer.init()` 자리 */
    openSink(): Promise<ByteSink | null>
    /**
     * 데이터베이스를 암호화할 키. 있으면 database.risudat 를 암호화하고 encryption.risudat 를 함께 쓴다.
     * 원본은 이 키를 운영자 서버에서 받아 왔다. 이 프로젝트는 사용자가 직접 넣는다. 없으면 암호화하지 않는다.
     */
    encryptionKey?: string
}

export type SavePartialLocalBackupArgs = Omit<SaveLocalBackupArgs, 'encryptionKey'>

/** 전체 백업과 부분 백업이 다른 점 */
interface BackupKind {
    /** 맨 처음 알림 */
    startMessage: string
    /** 에셋 진행 표시의 앞부분(뒤에 " (i / n)" 이 붙는다) */
    assetProgress: string
    /** 채팅 보관 데이터 진행 표시의 앞부분 */
    coldProgress: string
    /** 데이터베이스를 쓸 때 알림 */
    databaseMessage: string
    /** 빠진 에셋이 있을 때 마지막 알림의 머리 */
    skippedHeader: string
    assetMap(db: Database): AssetMap
    /** 백업에 넣을 후보 키(그중 .png 로 끝나는 것만 넣는다) */
    assetKeys(deps: LocalBackupDeps, assetMap: AssetMap): Promise<string[]>
    /** 데이터베이스를 암호화할 수 있는가 */
    encryptable: boolean
}

// 원본: reference/src/ts/drive/backuplocal.ts:24-193 (SaveLocalBackup. Node 서버판 갈래)
export async function saveLocalBackup(deps: LocalBackupDeps, args: SaveLocalBackupArgs): Promise<void> {
    await runBackup(deps, args, {
        startMessage: 'Saving local backup...',
        assetProgress: 'Saving local Backup...',
        coldProgress: 'Saving local Backup Cold data...',
        databaseMessage: 'Saving local Backup... (Saving database)',
        skippedHeader: 'Backup Successful, but the following assets were missing and skipped:\n\n',
        assetMap: collectFullAssetMap,
        // 원본: forageStorage.keys() 전부
        assetKeys: (d) => d.blobStore.keys(),
        encryptable: true,
    }, args.encryptionKey)
}

/**
 * 중요한 에셋(프로필 그림 등)만 넣는 부분 백업.
 * 전체 백업과 다른 점: 캐릭터·그룹의 프로필 그림, 사용자 아이콘, 배경, 페르소나 아이콘, 폴더 그림, 봇 프리셋 그림만 넣는다.
 * 표정 그림, 추가 에셋, VITS 파일, CC 에셋은 넣지 않는다. 암호화하지 않는다.
 */
// 원본: reference/src/ts/drive/backuplocal.ts:205-405 (SavePartialLocalBackup. Node 서버판 갈래)
export async function savePartialLocalBackup(
    deps: LocalBackupDeps,
    args: SavePartialLocalBackupArgs,
): Promise<void> {
    const language = deps.getLanguage()
    // First confirmation: Explain the difference from regular backup
    const firstConfirm = await deps.dialog.alertConfirm(language.partialBackupFirstConfirm)

    if (!firstConfirm) {
        return
    }

    // Second confirmation: Final warning about not saving assets
    const secondConfirm = await deps.dialog.alertConfirm(language.partialBackupSecondConfirm)

    if (!secondConfirm) {
        return
    }

    await runBackup(deps, args, {
        startMessage: 'Saving partial local backup...',
        assetProgress: 'Saving partial local backup...',
        coldProgress: 'Saving partial local Backup Cold data...',
        databaseMessage: 'Saving partial local backup... (Saving database)',
        skippedHeader: 'Partial backup successful, but the following profile images were missing and skipped:\n\n',
        assetMap: collectPartialAssetMap,
        assetKeys: async (_d, assetMap) => Array.from(assetMap.keys()),
        encryptable: false,
    }, undefined)
}

async function runBackup(
    deps: LocalBackupDeps,
    args: Pick<SaveLocalBackupArgs, 'openSink'>,
    kind: BackupKind,
    encryptionKey: string | undefined,
): Promise<void> {
    const { dialog } = deps
    dialog.alertWait(kind.startMessage)
    const db = deps.db.get()
    if (!db) {
        throw new Error('Database is not loaded')
    }
    const coldDeps = { ...deps.coldStorage, dialog, logger: deps.logger, getLanguage: deps.getLanguage, liveDb: db }
    const coldStoragePayloads = await collectColdStorageBackupPayloads(coldDeps, db)
    const unavailableColdStorageKeys = [...coldStoragePayloads.missingKeys, ...coldStoragePayloads.invalidKeys]
    if (!await confirmIncompleteColdStorageOperation(coldDeps, db, unavailableColdStorageKeys, 'backup')) {
        return
    }

    const sink = await args.openSink()
    if (!sink) {
        dialog.alertError('Failed')
        return
    }
    const writer = createBackupWriter(sink)

    try {
        const assetMap = kind.assetMap(db)
        const missingAssets: string[] = []

        const keys = await kind.assetKeys(deps, assetMap)
        for (let i = 0; i < keys.length; i++) {
            const key = keys[i]
            dialog.alertWait(`${kind.assetProgress} (${i + 1} / ${keys.length})${skippingNote(missingAssets, assetMap)}`)

            if (!key || !key.endsWith('.png')) {
                continue
            }
            const data = await deps.blobStore.get(key)
            if (data) {
                await writer.writeBackup(key, data)
            } else {
                missingAssets.push(key)
            }
        }

        for (let i = 0; i < coldStoragePayloads.payloads.length; i++) {
            const payload = coldStoragePayloads.payloads[i]
            dialog.alertWait(`${kind.coldProgress} (${i + 1} / ${coldStoragePayloads.payloads.length})`)
            await writer.writeBackup(payload.backupName, payload.encoded)
        }

        const dbWithoutAccount = { ...db, account: undefined }
        let dbData = await encodeRisuSave(dbWithoutAccount as Database, { compression: true, kv: deps.kv })

        if (kind.encryptable && encryptionKey) {
            const time = deps.clock.now()
            const encrypted = await encryptBackupDatabase(dbData, encryptionKey)
            await writer.writeBackup(encryptionEntryName, encodeEncryptionMeta(time))
            dbData = encrypted
        }

        dialog.alertWait(kind.databaseMessage)

        await writer.writeBackup(databaseEntryName, dbData)
        await writer.close()

        if (missingAssets.length > 0) {
            dialog.alertMd(missingAssetsReport(kind.skippedHeader, missingAssets, assetMap))
        } else {
            dialog.alertNormal('Success')
        }
    } catch (error) {
        await writer.abort(error)
        throw error
    }
}
