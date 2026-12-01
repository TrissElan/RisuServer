// 로그인한 브라우저 목록. 원본의 save/__known_public_key_hashes.json 에 해당한다.
// 원본은 브라우저가 만든 공개키의 해시를 모아 두고 요청마다 서명을 확인했다(reference/server/node/server.cjs:84-88, 142-198, 1177-1190).
// 서버판은 브라우저에 처리 로직을 두지 않으므로 서버가 만든 토큰을 쿠키로 주고, 토큰의 SHA-256 을 같은 이름의 파일에 모아 둔다.
import { createHash } from 'node:crypto'
import type { BlobStore } from '../../ports/blobStore'
import type { IdGenerator } from '../../ports/id'
import { Mutex } from '../../shared/mutex'

// 원본: reference/server/node/server.cjs:84
export const KNOWN_KEY = '__known_public_key_hashes.json'

export function hashToken(token: string): string {
    return createHash('sha256').update(new TextEncoder().encode(token)).digest('hex')
}

export interface DeviceAuth {
    load(): Promise<void>
    // 쿠키로 받은 토큰이 로그인한 브라우저의 것인지
    isKnown(token: string | undefined): boolean
    // 새 토큰을 만들어 목록에 올리고 돌려준다.
    register(): Promise<string>
    // 토큰의 해시(세션을 로그인에 묶을 때 쓴다). 모르는 토큰이면 undefined
    keyOf(token: string | undefined): string | undefined
}

export function createDeviceAuth(deps: { store: BlobStore, ids: IdGenerator }): DeviceAuth {
    // 원본: reference/server/node/server.cjs:52 (knownPublicKeysHashes)
    let known: string[] = []
    let knownSet = new Set<string>()
    const mutex = new Mutex()

    return {
        async load() {
            const bytes = await deps.store.get(KNOWN_KEY)
            known = bytes ? (JSON.parse(new TextDecoder().decode(bytes)) as string[]) : []
            knownSet = new Set(known)
        },
        isKnown(token) {
            return typeof token === 'string' && token !== '' && knownSet.has(hashToken(token))
        },
        keyOf(token) {
            if (typeof token !== 'string' || token === '') {
                return undefined
            }
            const key = hashToken(token)
            return knownSet.has(key) ? key : undefined
        },
        async register() {
            // 토큰은 식별자 두 개를 이어 붙인 것이다(식별자 생성기가 암호학적 난수여야 한다).
            const token = (deps.ids.uuid() + deps.ids.uuid()).replaceAll('-', '')
            const release = await mutex.acquire()
            try {
                // 원본: reference/server/node/server.cjs:1183-1184
                const next = [...known, hashToken(token)]
                await deps.store.set(KNOWN_KEY, new TextEncoder().encode(JSON.stringify(next)))
                known = next
                knownSet = new Set(known)
            } finally {
                release()
            }
            return token
        },
    }
}
