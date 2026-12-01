// 로컬 백업 파일을 불러와 지금 데이터를 덮어쓴다.
import {
    getColdStorageBackupKey,
    getPluginStorageIndexPointer,
    isColdStorageBackupData,
    isValidColdStorageItem,
    listPluginStorageColdKeys,
} from '../../engine/coldstorage/data'
import { confirmIncompleteColdStorageOperation, listColdDataKeys } from '../../engine/coldstorage/keys'
import { databaseEntryName, encryptionEntryName } from '../../formats/backup/entry'
import { decryptBackupDatabase, parseEncryptionMeta } from '../../formats/backup/encryption'
import { createBackupEntryParser } from '../../formats/backup/parser'
import { decodeRisuSave } from '../../formats/save/decoder'
import { databaseKey } from '../persistence/dbBackups'
import { createRemoteFilesFromBlobStore } from '../persistence/remoteFiles'
import type { ByteSource } from '../shared/fileTransfer'
import type { LocalBackupDeps } from './types'

export interface LoadLocalBackupArgs {
    /** 백업 파일 */
    source: ByteSource
    /**
     * 백업의 데이터베이스가 암호화돼 있을 때 쓰는 키. 원본은 이 키를 운영자 서버에서 받아 왔다. 이 프로젝트는 사용자가 직접 넣는다.
     * 암호화된 백업인데 키가 없거나 틀리면 원본의 복호화 실패와 같이 알리고, 복호화하지 않은 채로 읽어 본다.
     */
    encryptionKey?: string
    /**
     * 암호화된 백업일 때만, 키를 구하는 자리에서 부른다(원본이 키를 구하던 자리·순서와 같다). 빈 값이면 키가 없는 것으로 다룬다.
     * encryptionKey 가 있으면 부르지 않는다(시험용).
     */
    askEncryptionKey?: () => Promise<string | undefined>
}

// 원본: reference/src/ts/drive/backuplocal.ts:407-627 (LoadLocalBackup 의 파일을 고른 뒤 `input.onchange` 안쪽. Node 서버판 갈래)
export async function loadLocalBackup(deps: LocalBackupDeps, args: LoadLocalBackupArgs): Promise<void> {
    const { dialog, logger, blobStore } = deps
    const { source } = args
    const coldDeps = { ...deps.coldStorage, dialog, logger, getLanguage: deps.getLanguage }
    const encryptionMeta: { type: 'none' | 'account', time?: number } = {
        type: 'none',
    }

    const parser = createBackupEntryParser()
    let bytesRead = 0
    let pendingDatabase: Uint8Array | null = null
    const restoredColdStorageKeys = new Set<string>()
    //items that don't look like character/chat data may be pluginStorage values,
    //which can only be identified once the database (written last) is decoded
    const pendingPluginColdStorage = new Map<string, unknown>()

    for await (const value of source.chunks) {
        bytesRead += value.length
        const progress = ((bytesRead / source.size) * 100).toFixed(2)
        dialog.alertWait(`Loading local Backup... (${progress}%)`)

        for (const { name, data } of parser.push(value)) {
            if (name === encryptionEntryName) {
                const meta = parseEncryptionMeta(data)
                if (meta.status === 'encrypted') {
                    encryptionMeta.type = 'account'
                    encryptionMeta.time = meta.time
                } else if (meta.status === 'invalid') {
                    dialog.alertError('Invalid encryption metadata, will attempt to load database backup without decryption.')
                } else {
                    logger.error('Failed to parse encryption metadata:', meta.error)
                    dialog.alertError('Failed to parse encryption metadata, will attempt to load database backup without decryption.')
                }
            }

            else if (name === databaseEntryName) {
                pendingDatabase = new Uint8Array(data)
            }

            else {
                const coldStorageKey = getColdStorageBackupKey(name)
                let handledAsColdStorage = false

                if (coldStorageKey) {
                    handledAsColdStorage = true
                    try {
                        const text = new TextDecoder().decode(data)
                        const jsonData = JSON.parse(text)

                        if (isColdStorageBackupData(jsonData)) {
                            if (await deps.coldStorage.store.set(coldStorageKey, jsonData)) {
                                restoredColdStorageKeys.add(coldStorageKey)
                            } else {
                                logger.error(`Failed to restore cold storage item ${coldStorageKey}`)
                            }
                        } else {
                            pendingPluginColdStorage.set(coldStorageKey, jsonData)
                        }
                    } catch (e) {
                        logger.error(`Failed to parse cold storage item ${coldStorageKey}:`, e)
                    }
                }

                if (!handledAsColdStorage) {
                    await blobStore.set('assets/' + name, data)
                }
            }
        }
    }

    if (!pendingDatabase) {
        dialog.alertError('Failed, Is file corrupted?')
        return
    }

    let db: Uint8Array = pendingDatabase
    if (encryptionMeta.type === 'account' && encryptionMeta.time) {
        try {
            const key = args.encryptionKey ?? await args.askEncryptionKey?.()
            if (!key) {
                throw new Error('Backup encryption key is required')
            }
            db = await decryptBackupDatabase(db, key)
        }
        catch (e) {
            logger.error('Failed to decrypt database backup:', e)
            dialog.alertError('Failed to decrypt database backup, will attempt to load it without decryption.')
        }
    }
    const { database: dbData, kv: kvData } = await decodeRisuSave(db, {
        presetTemplate: deps.presetTemplate,
        remoteFiles: createRemoteFilesFromBlobStore(blobStore),
        log: logger,
    })
    const restorePendingPluginItem = async (key: string) => {
        if (!pendingPluginColdStorage.has(key)) {
            return
        }
        const value = pendingPluginColdStorage.get(key)
        pendingPluginColdStorage.delete(key)
        if (await deps.coldStorage.store.set(key, value)) {
            restoredColdStorageKeys.add(key)
        } else {
            logger.error(`Failed to restore cold storage item ${key}`)
        }
    }
    //the plugin storage index has to be restored first: it lists the large plugin storage items
    const pluginStorageIndex = getPluginStorageIndexPointer(dbData)
    if (pluginStorageIndex) {
        await restorePendingPluginItem(pluginStorageIndex)
    }
    const legacyPluginStorageKeys = new Set(listPluginStorageColdKeys(dbData))
    const pluginStorageColdKeys = new Set([
        ...legacyPluginStorageKeys,
        ...await deps.coldStorage.pluginStorage.referencedIds(dbData.pluginCustomStorage)
    ])
    for (const key of Array.from(pendingPluginColdStorage.keys())) {
        if (!pluginStorageColdKeys.has(key)) {
            logger.warn(`Skipping invalid cold storage backup item ${key}`)
            continue
        }
        await restorePendingPluginItem(key)
    }
    const missingColdStorageKeys: string[] = []
    for (const key of await listColdDataKeys(coldDeps, dbData)) {
        if (restoredColdStorageKeys.has(key)) {
            continue
        }
        const isPluginStorage = pluginStorageColdKeys.has(key)
        let existingColdStorage = await deps.coldStorage.store.get(key)
        if (legacyPluginStorageKeys.has(key)) {
            //legacy per-key items may hold null
            existingColdStorage ??= null
        } else {
            existingColdStorage ??= undefined
        }
        if (!isValidColdStorageItem(existingColdStorage, isPluginStorage)) {
            missingColdStorageKeys.push(key)
        }
    }
    if (!await confirmIncompleteColdStorageOperation(coldDeps, dbData, missingColdStorageKeys, 'restore')) {
        return
    }

    deps.db.set(dbData)
    deps.kv.load(kvData)
    deps.requestFullEncoderReload()
    await blobStore.set(databaseKey, db)
    await deps.reloadApp()
    dialog.setAlert({
        type: 'wait',
        msg: 'Success, Refreshing your app.',
    })

    dialog.alertNormal('Success')
}
