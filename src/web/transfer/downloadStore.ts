// 서버가 만든 바이트를 브라우저가 내려받게 하는 한 번만 쓸 수 있는 주소.
// 주소는 IdGenerator 와 RandomSource 로 만들고 Clock 으로 만료한다. 만든 세션의 요청만 받는다. 한 번 내려주면(또는 만료되면) 없어진다.
import type { Clock } from '../../ports/clock'
import type { IdGenerator } from '../../ports/id'
import type { RandomSource } from '../../ports/random'
import { ROUTES } from '../protocol'

export interface DownloadFile {
    name: string
    mimeType: string
    bytes: Uint8Array
}

export interface DownloadStore {
    // 주소(경로)를 만든다.
    create(sessionId: string, file: DownloadFile): string
    // 주소의 id 로 꺼낸다(꺼내면 지운다). 없거나 만료됐거나 다른 세션의 것이면 null
    consume(sessionId: string, id: string): DownloadFile | null
    purge(): void
    dropSession(sessionId: string): void
    size(): number
}

export function createDownloadStore(deps: { clock: Clock, ids: IdGenerator, random: RandomSource, ttlMs: number }): DownloadStore {
    const entries = new Map<string, { sessionId: string, file: DownloadFile, expiresAt: number }>()

    return {
        create(sessionId, file) {
            const id = `${deps.ids.uuid()}${Math.floor(deps.random.random() * 0xffffffff).toString(16)}`.replaceAll(/[^A-Za-z0-9_-]/g, '')
            entries.set(id, { sessionId, file, expiresAt: deps.clock.now() + deps.ttlMs })
            return `${ROUTES.download}${id}`
        },
        consume(sessionId, id) {
            const entry = entries.get(id)
            if (!entry) {
                return null
            }
            if (entry.expiresAt <= deps.clock.now()) {
                entries.delete(id)
                return null
            }
            if (entry.sessionId !== sessionId) {
                return null
            }
            entries.delete(id)
            return entry.file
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
