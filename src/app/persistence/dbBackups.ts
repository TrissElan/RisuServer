// 세이브 백업 파일(`database/dbbackup-<번호>.bin`)의 이름 규칙, 목록, 개수 정리.
import type { BlobStore } from '../../ports/blobStore'

// 원본: reference/src/ts/globalApi.svelte.ts:499-500
export const dbBackupPrefix = 'database/dbbackup-'
export const dbBackupSuffix = '.bin'
// 원본: reference/src/ts/globalApi.svelte.ts:455 등에서 쓰는 현재 세이브 파일 이름
export const databaseKey = 'database/database.bin'
// 원본: reference/src/ts/globalApi.svelte.ts:655, 676 (백업은 최대 20개)
export const maxDbBackups = 20

// 원본: reference/src/ts/globalApi.svelte.ts:504-518
export function parseDbBackupKey(key: string): number | null {
    if (!key.startsWith(dbBackupPrefix) || !key.endsWith(dbBackupSuffix)) {
        return null
    }

    const valueText = key.slice(dbBackupPrefix.length, -dbBackupSuffix.length)

    if (!/^\d+$/.test(valueText)) {
        return null
    }

    const value = Number(valueText)

    return Number.isNaN(value) ? null : value
}

// 원본: reference/src/ts/globalApi.svelte.ts:471 (`database/dbbackup-${(Date.now() / 100).toFixed()}.bin`)
export function dbBackupKey(nowMs: number): string {
    return `${dbBackupPrefix}${(nowMs / 100).toFixed()}${dbBackupSuffix}`
}

/**
 * 백업 번호를 새 것부터 돌려주고, 20개가 넘으면 오래된 것을 지운다.
 */
// 원본: reference/src/ts/globalApi.svelte.ts:639-686 (Node 서버판 갈래: 670-685)
export async function getDbBackups(blobStore: BlobStore): Promise<number[]> {
    const keys = await blobStore.keys()
    const backups = keys
        .map(parseDbBackupKey)
        .filter((key): key is number => key !== null)
        .sort((a, b) => b - a)

    while (backups.length > maxDbBackups) {
        const last = backups.pop()

        if (last !== undefined) {
            await blobStore.remove(`${dbBackupPrefix}${last}${dbBackupSuffix}`)
        }
    }

    return backups
}
