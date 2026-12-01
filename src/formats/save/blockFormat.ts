// 세이브 파일 블록 형식의 상수와, 바깥에서 받는 인터페이스 정의.
// 이 폴더는 src/ports 를 가져오지 않으므로 필요한 인터페이스를 여기에 정의한다.

// 원본: reference/src/ts/storage/risuSave.ts:79-94
export enum RisuSaveType {
    CONFIG = 0,
    ROOT = 1,
    CHARACTER_WITH_CHAT = 2,
    CHAT = 3,
    BOTPRESET = 4,
    MODULES = 5,
    REMOTE = 6,
    CHARACTER_WITHOUT_CHAT = 7,
    ROOT_COMPONENT = 8,
    PLUGINS = 9,
    LOADOUTS = 10,
    PLUGIN_STORAGE = 11,
    /** SaveKV 이름 공간(`kv:<namespace>`) */
    KV = 12,
}

// 원본: reference/src/ts/storage/risuSave.ts:96
export const KV_BLOCK_PREFIX = 'kv:'

// 원본: reference/src/ts/storage/risuSave.ts:34
export const magicHeader = new Uint8Array([0, 82, 73, 83, 85, 83, 65, 86, 69, 0, 7])
// 원본: reference/src/ts/storage/risuSave.ts:35
export const magicCompressedHeader = new Uint8Array([0, 82, 73, 83, 85, 83, 65, 86, 69, 0, 8])
// 원본: reference/src/ts/storage/risuSave.ts:36
export const magicStreamCompressedHeader = new Uint8Array([0, 82, 73, 83, 85, 83, 65, 86, 69, 0, 9])
// 원본: reference/src/ts/storage/risuSave.ts:37
export const magicRisuSaveHeader = new TextEncoder().encode("RISUSAVE\0")

// 원본: reference/src/ts/storage/risuSave.ts:455-461 (디코더가 읽어 둔 블록 하나)
export type DecodedBlock = {
    name: string
    type: RisuSaveType
    compression: boolean
    content: string
}

/**
 * 캐릭터 블록을 별도 파일로 빼는 "remote 블록"의 파일 저장소.
 * 원본에서 forageStorage(Node 서버판)의 keys, getItem, setItem 에 해당한다.
 * 파일 이름은 원본과 같은 `remotes/<chaId>.local.bin` 이다.
 */
export interface RemoteBlockFiles {
    // 원본: forageStorage.keys()
    keys(): Promise<string[]>
    // 원본: forageStorage.getItem(fileName). 없으면 null
    get(fileName: string): Promise<Uint8Array | null>
    // 원본: forageStorage.setItem(fileName, data)
    set(fileName: string, data: Uint8Array): Promise<void>
}

/** 블록 캐시에 담기는 값. 원본: IndexedDB `risuSaveCache` 의 항목 {type, data, name} */
export type RisuSaveCachedBlock = {
    type: RisuSaveType
    data: string
    name: string
}

/**
 * 원본의 IndexedDB 블록 캐시(risuSaveCache)에 해당한다. 원본 키는 `risuSaveBlock_<name>` 이다.
 * 인코더는 블록을 만들 때마다 set 하고, 디코더는 __directory 에 있는데 파일에 없는 블록을 get 으로 채운다.
 * 넘기지 않으면 캐시가 없는 것과 같다(항상 못 찾음).
 */
export interface RisuSaveBlockCache {
    get(name: string): Promise<RisuSaveCachedBlock | null>
    set(name: string, block: RisuSaveCachedBlock): Promise<void>
}

/** 원본이 console 로 남기던 경고·오류를 받는 곳. 넘기지 않으면 남기지 않는다. */
export interface SaveLog {
    warn(...args: unknown[]): void
    error(...args: unknown[]): void
}

// 원본: reference/src/ts/storage/risuSave.ts:378-383 (gzip 압축. 원본은 write/close 의 약속을 기다리지 않는다. 처리되지 않은 거부가 남지 않도록 catch 만 붙였다)
export async function gzipBytes(data: Uint8Array): Promise<Uint8Array> {
    const cs = new CompressionStream('gzip')
    const writer = cs.writable.getWriter()
    writer.write(data as any).catch(() => {})
    writer.close().catch(() => {})
    const buf = await new Response(cs.readable).arrayBuffer()
    return new Uint8Array(buf)
}

// 원본: reference/src/ts/storage/risuSave.ts:491-497
export async function gunzipBytes(data: Uint8Array): Promise<Uint8Array> {
    const cs = new DecompressionStream('gzip')
    const writer = cs.writable.getWriter()
    writer.write(data as any).catch(() => {})
    writer.close().catch(() => {})
    const buf = await new Response(cs.readable).arrayBuffer()
    return new Uint8Array(buf)
}
