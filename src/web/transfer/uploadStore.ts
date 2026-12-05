// 브라우저가 올린 파일을 동작이 받아 가기 전까지 맡아 두는 곳. 세션마다 따로 보관하고, 한 번 받아 가면 지운다. 수명은 Clock 으로 잰다.
import type { Clock } from '../../ports/clock'
import type { IdGenerator } from '../../ports/id'
import type { RandomSource } from '../../ports/random'
import { BodyTooLargeError } from '../http/body'
import type { UploadedFile, UploadedFileRef } from '../protocol'

// 세션마다 맡아 둘 수 있는 올린 파일의 개수와 합계 크기(만료되지 않은 것만 센다). 넘으면 put 이 BodyTooLargeError 를 던지고, 서버는 413 으로 답한다.
// 원본 서버에는 이런 한도가 없다. 원본은 브라우저 안에서 파일을 읽어 올리지 않았고, 서버가 받는 저장 쓰기 하나가 requestBodyLimit(100 MiB)로 묶여 있다(reference/server/node/server.cjs:3, 27-43).
// 이 프로젝트는 파일을 서버 메모리에 맡아 두므로 합계에 한도가 필요하다.
// 개수 64: 동작 하나가 실을 수 있는 파일의 수(ActRequest 의 files 한도와 같다).
// 합계 2 GiB: 한 파일의 한도(maxBody, 1 GiB)짜리 두 개를 담을 수 있는 크기.
export const MAX_UPLOADS_PER_SESSION = 64
export const MAX_UPLOAD_BYTES_PER_SESSION = 2 * 1024 * 1024 * 1024

interface Entry {
    sessionId: string
    file: UploadedFile
    expiresAt: number
}

export interface UploadStore {
    // 세션의 한도(개수, 합계 크기)를 넘으면 BodyTooLargeError
    put(sessionId: string, file: UploadedFile): UploadedFileRef
    // 세션의 것이 아니거나 없거나 만료된 것이 하나라도 있으면 null(아무것도 지우지 않는다). 모두 있으면 지우고 돌려준다.
    take(sessionId: string, uploadIds: string[]): UploadedFile[] | null
    // 만료된 것을 치운다.
    purge(): void
    dropSession(sessionId: string): void
    size(): number
}

export function createUploadStore(deps: { clock: Clock, ids: IdGenerator, random: RandomSource, ttlMs: number, maxBytesPerSession?: number }): UploadStore {
    const entries = new Map<string, Entry>()
    const maxBytesPerSession = deps.maxBytesPerSession ?? MAX_UPLOAD_BYTES_PER_SESSION

    return {
        put(sessionId, file) {
            const now = deps.clock.now()
            let count = 0
            let total = 0
            for (const entry of entries.values()) {
                if (entry.sessionId === sessionId && entry.expiresAt > now) {
                    count++
                    total += entry.file.size
                }
            }
            if (count + 1 > MAX_UPLOADS_PER_SESSION || total + file.size > maxBytesPerSession) {
                throw new BodyTooLargeError('올린 파일이 세션의 한도를 넘는다')
            }
            const uploadId = `${deps.ids.uuid()}${Math.floor(deps.random.random() * 0xffffffff).toString(16)}`
            entries.set(uploadId, { sessionId, file, expiresAt: deps.clock.now() + deps.ttlMs })
            return { uploadId, name: file.name, type: file.type, size: file.size }
        },
        take(sessionId, uploadIds) {
            const now = deps.clock.now()
            const found: Entry[] = []
            const seen = new Set<string>()
            for (const id of uploadIds) {
                const entry = entries.get(id)
                if (!entry || entry.sessionId !== sessionId || entry.expiresAt <= now || seen.has(id)) {
                    return null
                }
                seen.add(id)
                found.push(entry)
            }
            for (const id of uploadIds) {
                entries.delete(id)
            }
            return found.map((entry) => entry.file)
        },
        purge() {
            const now = deps.clock.now()
            for (const [id, entry] of entries) {
                if (entry.expiresAt <= now) {
                    entries.delete(id)
                }
            }
        },
        dropSession(sessionId) {
            for (const [id, entry] of entries) {
                if (entry.sessionId === sessionId) {
                    entries.delete(id)
                }
            }
        },
        size: () => entries.size,
    }
}
