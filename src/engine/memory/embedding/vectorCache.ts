// 임베딩 벡터 캐시. 원본은 localforage 의 "hypaVector" 저장소에 글+모델 이름을 키로 넣었다.
// 여기서는 BlobStore 에 둔다. 키는 원본 키 문자열(UTF-8)의 SHA-256 hex 이고 동기로 구한다. 값은 msgpack 이다(저장 형식은 이 프로젝트가 정한다).
// 동기로 구하는 이유: 원본 localforage 읽기는 실제 시간을 쓰지 않고 끝나므로(원본 addText 는 검색 요청을 기다리지 않는다, reference/src/ts/process/files/multisend.ts:127,145,167),
// 키 계산이 일꾼 스레드를 기다리면 검색 응답이 오기 전에 읽는 후보 수가 원본과 달라진다.
// localforage(구조화 복제)는 Float32Array 를 그대로 되살린다. msgpack 은 그렇지 않으므로 Float32Array 는 표지를 달아 바이트로 저장한다.
import type { BlobStore } from '../../../ports/blobStore'
import { decode, encode } from '../../../shared/msgpack'
import { Sha256 } from '@aws-crypto/sha256-js'
import { BrowserBuffer } from '../../../shared/browserBuffer'

// 원본: reference/src/ts/process/memory/hypamemory.ts:41-41 (LocalForage 의 getItem, setItem)
export interface VectorCache {
    // 없으면 null (localforage 와 같다)
    getItem<T>(key: string): Promise<T | null>
    setItem<T>(key: string, value: T): Promise<void>
}

export const VECTOR_CACHE_PREFIX = 'hypaVector/'

const F32_TAG = '$f32'

function pack(value: unknown): unknown {
    if (value instanceof Float32Array) {
        return { [F32_TAG]: new Uint8Array(value.buffer, value.byteOffset, value.byteLength).slice() }
    }
    if (Array.isArray(value)) {
        return value.map(pack)
    }
    if (value !== null && typeof value === 'object') {
        const out: Record<string, unknown> = {}
        for (const [k, v] of Object.entries(value)) {
            out[k] = pack(v)
        }
        return out
    }
    return value
}

function unpack(value: unknown): unknown {
    if (Array.isArray(value)) {
        return value.map(unpack)
    }
    if (value !== null && typeof value === 'object') {
        const rec = value as Record<string, unknown>
        const keys = Object.keys(rec)
        if (keys.length === 1 && keys[0] === F32_TAG && rec[F32_TAG] instanceof Uint8Array) {
            const bytes = new Uint8Array(rec[F32_TAG] as Uint8Array)
            return new Float32Array(bytes.buffer, 0, bytes.byteLength / 4)
        }
        const out: Record<string, unknown> = {}
        for (const [k, v] of Object.entries(rec)) {
            out[k] = unpack(v)
        }
        return out
    }
    return value
}

function blobKey(key: string): string {
    const h = new Sha256()
    h.update(new TextEncoder().encode(key))
    return VECTOR_CACHE_PREFIX + BrowserBuffer.from(h.digestSync()).toString('hex')
}

// 원본: reference/src/ts/process/memory/hypamemory.ts:46-48 (localforage.createInstance)
export function createVectorCache(store: BlobStore): VectorCache {
    return {
        async getItem<T>(key: string): Promise<T | null> {
            const data = await store.get(blobKey(key))
            if (data === null) {
                return null
            }
            return unpack(decode(data)) as T
        },
        async setItem<T>(key: string, value: T): Promise<void> {
            await store.set(blobKey(key), encode(pack(value)))
        },
    }
}
