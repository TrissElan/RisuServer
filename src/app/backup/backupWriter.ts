// 백업 항목을 파일 형식대로 ByteSink 에 쓰는 곳.
import { encodeBackupEntryHeader } from '../../formats/backup/entry'
import type { ByteSink } from '../shared/fileTransfer'

export interface BackupWriter {
    writeBackup(name: string, data: Uint8Array): Promise<void>
    close(): Promise<void>
    abort(reason: unknown): Promise<void>
}

// 원본: reference/src/ts/globalApi.svelte.ts:1429-1452 (LocalWriter.writeBackup, close)
export function createBackupWriter(sink: ByteSink): BackupWriter {
    return {
        async writeBackup(name, data) {
            await sink.write(encodeBackupEntryHeader(name, data.byteLength))
            await sink.write(data)
        },
        close: () => sink.close(),
        async abort(reason) {
            await sink.abort?.(reason)
        },
    }
}
