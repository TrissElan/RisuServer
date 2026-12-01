// 비밀번호 저장. 원본 Node 서버의 save/__password 와 같은 규칙이다.
//  - 저장하는 것은 비밀번호의 SHA-256(16진수)이다. 원본은 브라우저가 /api/crypto 로 이 값을 만들어 보냈고, 서버판은 서버가 만든다.
//    (원본: reference/server/node/server.cjs:1192-1200, reference/src/ts/storage/nodeStorage.ts:333-357)
//  - 비교는 양쪽을 trim 한 글자의 같음이다(원본: server.cjs:1182).
//  - 비밀번호가 비어 있어도(빈 글자의 해시) 정할 수 있다. 원본은 해시가 비어 있지 않으면 받는다(server.cjs:1213).
import { createHash, timingSafeEqual } from 'node:crypto'
import type { BlobStore } from '../../ports/blobStore'

// 원본: reference/server/node/server.cjs:59 (save/__password)
export const PASSWORD_KEY = '__password'

// 원본: reference/server/node/server.cjs:1194-1196
export function digestPassword(input: string): string {
    return createHash('sha256').update(new TextEncoder().encode(input)).digest('hex')
}

export interface PasswordStore {
    load(): Promise<void>
    isSet(): boolean
    // 입력한 비밀번호가 맞는지
    verify(input: string): boolean
    // 비밀번호를 정한다. 이미 있으면 예외.
    set(input: string): Promise<void>
}

export function createPasswordStore(store: BlobStore): PasswordStore {
    // 원본: reference/server/node/server.cjs:51 (password)
    let stored = ''

    return {
        async load() {
            // 원본: reference/server/node/server.cjs:59-62
            const bytes = await store.get(PASSWORD_KEY)
            stored = bytes ? new TextDecoder().decode(bytes) : ''
        },
        isSet: () => stored !== '',
        verify(input) {
            // 원본: reference/server/node/server.cjs:1182 (req.body.password.trim() === password.trim())
            if (stored === '') {
                return false
            }
            const a = new TextEncoder().encode(digestPassword(input).trim())
            const b = new TextEncoder().encode(stored.trim())
            return a.byteLength === b.byteLength && timingSafeEqual(a, b)
        },
        async set(input) {
            // 원본: reference/server/node/server.cjs:1203-1226
            if (stored !== '') {
                throw new Error('already set')
            }
            const digest = digestPassword(input)
            await store.set(PASSWORD_KEY, new TextEncoder().encode(digest))
            stored = digest
        },
    }
}
