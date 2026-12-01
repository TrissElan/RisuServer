// 백업 안의 데이터베이스(database.risudat)를 암호화·복호화하고, 그 사실을 적은 encryption.risudat 를 만들고 읽는 곳.
// 원본은 암호키를 운영자 서버에서 시각(time)으로 받아 왔다. 이 프로젝트는 키를 인자로 받는다.
// 알고리즘은 원본과 같다: 키 문자열의 SHA-256 을 AES-GCM 키로 쓰고, IV 는 0 으로 채운 12바이트다.
import { decryptBuffer, encryptBuffer } from '../../shared/crypto'

export type ParsedEncryptionMeta =
    | { status: 'encrypted', time: number }
    /** JSON 은 읽혔지만 type 이 'account' 가 아니거나 time 이 없다(0 포함) */
    | { status: 'invalid' }
    /** JSON 으로 읽을 수 없다(또는 null 같은 값이라 type 을 읽지 못했다) */
    | { status: 'unreadable', error: unknown }

// 원본: reference/src/ts/drive/backuplocal.ts:170
export function encodeEncryptionMeta(time: number): Uint8Array {
    return new TextEncoder().encode(JSON.stringify({ time, type: 'account' }))
}

// 원본: reference/src/ts/drive/backuplocal.ts:471-484
export function parseEncryptionMeta(data: Uint8Array): ParsedEncryptionMeta {
    try {
        const meta = JSON.parse(new TextDecoder().decode(data)) as { type?: string, time?: number }
        if (meta.type === 'account' && meta.time) {
            return { status: 'encrypted', time: meta.time }
        }
        return { status: 'invalid' }
    } catch (error) {
        return { status: 'unreadable', error }
    }
}

// 원본: reference/src/ts/drive/backuplocal.ts:168-172 (키만 받아 오는 대신 인자로 받는다)
export async function encryptBackupDatabase(db: Uint8Array, key: string): Promise<Uint8Array> {
    return new Uint8Array(await encryptBuffer(db, key))
}

// 원본: reference/src/ts/drive/backuplocal.ts:538-548 (키만 받아 오는 대신 인자로 받는다). 키가 틀리면 던진다.
export async function decryptBackupDatabase(db: Uint8Array, key: string): Promise<Uint8Array> {
    return new Uint8Array(await decryptBuffer(db, key))
}
