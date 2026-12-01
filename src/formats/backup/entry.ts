// 로컬 백업 파일의 항목 한 개를 바이트로 만드는 곳.
// 파일은 항목을 이어 붙인 것이다. 항목 하나는 [이름 길이(4바이트)][이름][데이터 길이(4바이트)][데이터] 이다.
// 길이는 Uint32Array 로 쓰던 것이라 작은 바이트 순서(little-endian)다.

// 원본: reference/src/ts/drive/backuplocal.ts:176 (database.risudat)
export const databaseEntryName = 'database.risudat'
// 원본: reference/src/ts/drive/backuplocal.ts:170 (encryption.risudat)
export const encryptionEntryName = 'encryption.risudat'

const backslashes = /\\/g

// 원본: reference/src/ts/globalApi.svelte.ts:1052-1064
export function getBasename(data: string) {
    const splited = data.replace(backslashes, '/').split('/')
    const lasts = splited[splited.length - 1]
    return lasts
}

/**
 * 항목의 머리(이름 길이 + 이름 + 데이터 길이)를 만든다. 뒤에 데이터를 그대로 이어 쓰면 항목 하나가 된다.
 * 큰 데이터를 복사하지 않으려고 머리와 데이터를 따로 쓴다.
 * 데이터 길이가 4GiB 이상이면 원본처럼 Uint32 로 잘린다.
 */
// 원본: reference/src/ts/globalApi.svelte.ts:1429-1437 (LocalWriter.writeBackup)
export function encodeBackupEntryHeader(name: string, dataByteLength: number): Uint8Array {
    const encodedName = new TextEncoder().encode(getBasename(name))
    const header = new Uint8Array(4 + encodedName.byteLength + 4)
    const view = new DataView(header.buffer)
    view.setUint32(0, encodedName.byteLength, true)
    header.set(encodedName, 4)
    view.setUint32(4 + encodedName.byteLength, dataByteLength, true)
    return header
}
