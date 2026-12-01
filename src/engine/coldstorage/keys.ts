// 보관 항목의 키를 모으고, 백업·복원 때 빠진 항목을 확인하는 곳.
import type { Database } from '../../domain/database'
import {
    getColdStorageAffectedCharacters,
    getColdStorageBackupName,
    isValidColdStorageItem,
    listColdDataKeysFromDb,
    listPluginStorageColdKeys,
} from './data'
import type { ColdStorageDeps } from './types'

// 원본: reference/src/ts/process/coldstorage.svelte.ts:322-329
export async function listColdDataKeys(
    deps: Pick<ColdStorageDeps, 'pluginStorage'>,
    db: Pick<Database, 'characters' | 'pluginCustomStorage'>,
): Promise<string[]> {
    const keys = new Set(listColdDataKeysFromDb(db))
    //large plugin storage values are only listed inside the plugin storage index item
    for (const key of await deps.pluginStorage.referencedIds(db?.pluginCustomStorage)) {
        keys.add(key)
    }
    return Array.from(keys)
}

// 원본: reference/src/ts/process/coldstorage.svelte.ts:331-336
export type ColdStorageBackupPayload = {
    key: string
    backupName: string
    value: unknown
    encoded: Uint8Array
}

// 원본: reference/src/ts/process/coldstorage.svelte.ts:338-388
export async function collectColdStorageBackupPayloads(
    deps: Pick<ColdStorageDeps, 'pluginStorage' | 'store' | 'liveDb' | 'logger'>,
    db: Pick<Database, 'characters' | 'pluginCustomStorage'>,
): Promise<{
    payloads: ColdStorageBackupPayload[]
    missingKeys: string[]
    invalidKeys: string[]
}> {
    if (db === deps.liveDb) {
        //make sure the database pointer refers to an index containing the latest plugin storage changes
        await deps.pluginStorage.flush().catch((error) => {
            deps.logger.error('Failed to save plugin storage before backup:', error)
        })
    }
    const coldKeys = await listColdDataKeys(deps, db)
    //legacy per-key plugin storage items may legitimately hold null/falsy values
    const legacyPluginStorageKeys = new Set(listPluginStorageColdKeys(db))
    const pluginStorageKeys = new Set([...legacyPluginStorageKeys, ...await deps.pluginStorage.referencedIds(db?.pluginCustomStorage)])
    const payloads: ColdStorageBackupPayload[] = []
    const missingKeys: string[] = []
    const invalidKeys: string[] = []

    for (const key of coldKeys) {
        try {
            const isPluginStorage = pluginStorageKeys.has(key)
            let value = await deps.store.get(key)

            if (legacyPluginStorageKeys.has(key)) {
                value ??= null
            }
            else if (value === null || value === undefined || (!isPluginStorage && !value)) {
                missingKeys.push(key)
                continue
            }

            if (!isValidColdStorageItem(value, isPluginStorage)) {
                invalidKeys.push(key)
                continue
            }

            payloads.push({
                key,
                backupName: getColdStorageBackupName(key),
                value,
                encoded: new TextEncoder().encode(JSON.stringify(value)),
            })
        } catch (error) {
            deps.logger.error(`Failed to read cold storage item ${key}:`, error)
            missingKeys.push(key)
        }
    }

    return { payloads, missingKeys, invalidKeys }
}

// 원본: reference/src/ts/process/coldstorage.svelte.ts:390-415
export async function confirmIncompleteColdStorageOperation(
    deps: Pick<ColdStorageDeps, 'dialog' | 'getLanguage'>,
    db: Pick<Database, 'characters'>,
    unavailableKeys: Iterable<string>,
    operation: 'backup' | 'restore',
): Promise<boolean> {
    const uniqueUnavailableKeys = Array.from(new Set(unavailableKeys))
    if (uniqueUnavailableKeys.length === 0) {
        return true
    }

    const affected = getColdStorageAffectedCharacters(db, uniqueUnavailableKeys)
    const characterNames = affected.characterNames.join(', ')
    const message = operation === 'backup'
        ? deps.getLanguage().errors.coldStorageIncompleteBackupConfirm(
            characterNames,
            uniqueUnavailableKeys.length,
            affected.unresolvedKeys.length,
        )
        : deps.getLanguage().errors.coldStorageIncompleteRestoreConfirm(
            characterNames,
            uniqueUnavailableKeys.length,
            affected.unresolvedKeys.length,
        )

    return await deps.dialog.alertConfirm(message)
}
