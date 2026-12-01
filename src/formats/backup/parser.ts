// 로컬 백업 파일을 조각(chunk)으로 받아 항목으로 나누는 곳. 조각 크기는 상관없다.

export interface BackupEntry {
    name: string
    data: Uint8Array
}

export interface BackupEntryParser {
    /** 조각 하나를 넣는다. 이 조각으로 끝까지 읽힌 항목을 파일 순서대로 돌려준다. */
    push(chunk: Uint8Array): BackupEntry[]
}

/**
 * 끝까지 읽히지 않은 항목(파일이 잘린 경우)은 원본처럼 조용히 버려진다.
 * 이름은 TextDecoder 로 읽는다(잘못된 UTF-8 은 U+FFFD).
 */
// 원본: reference/src/ts/drive/backuplocal.ts:429-530 (조각을 이어 붙이며 항목을 떼어 내는 부분)
export function createBackupEntryParser(): BackupEntryParser {
    let remaining = new Uint8Array()
    return {
        push(chunk: Uint8Array): BackupEntry[] {
            const next = new Uint8Array(remaining.length + chunk.length)
            next.set(remaining)
            next.set(chunk, remaining.length)
            remaining = next

            const entries: BackupEntry[] = []
            let offset = 0
            while (offset + 4 <= remaining.length) {
                const nameLength = new Uint32Array(remaining.slice(offset, offset + 4).buffer)[0]

                if (offset + 4 + nameLength > remaining.length) {
                    break
                }
                const nameBuffer = remaining.slice(offset + 4, offset + 4 + nameLength)
                const name = new TextDecoder().decode(nameBuffer)

                if (offset + 4 + nameLength + 4 > remaining.length) {
                    break
                }
                const dataLength = new Uint32Array(remaining.slice(offset + 4 + nameLength, offset + 4 + nameLength + 4).buffer)[0]

                if (offset + 4 + nameLength + 4 + dataLength > remaining.length) {
                    break
                }
                const data = remaining.slice(offset + 4 + nameLength + 4, offset + 4 + nameLength + 4 + dataLength)
                entries.push({ name, data })

                offset += 4 + nameLength + 4 + dataLength
            }
            remaining = remaining.slice(offset)
            return entries
        },
    }
}
