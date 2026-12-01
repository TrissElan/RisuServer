// src/app/session 의 테스트가 함께 쓰는 가짜 deps.
import type { Database } from '../../domain/database'
import type { BlobStore } from '../../ports/blobStore'
import type { ClientInfo } from '../../ports/clientInfo'
import type { Clock } from '../../ports/clock'
import type { IdGenerator } from '../../ports/id'
import type { Logger } from '../../ports/logger'
import { languageFor } from '../../shared/lang'
import { createActionRegistry, snapshotDatabase } from './actions'
import type { ActionDatabaseCheck, ActionRegistry } from './actions'
import { createSession } from './session'
import type { Session } from './session'
import { createSharedStores } from './sharedStores'

// 다른 일이 돌 차례를 한 번 준다(시험에서는 setImmediate)
export const yieldTurn = () => new Promise<void>((resolve) => setImmediate(resolve))

export function createClock(now = 1_700_000_000_000): Clock & { value: number } {
    const c = { value: now, now: () => c.value }
    return c
}

export function createIds(): IdGenerator {
    let n = 0
    return { uuid: () => `sid-${++n}` }
}

export function createMemoryBlobStore(): BlobStore & { data: Map<string, Uint8Array> } {
    const data = new Map<string, Uint8Array>()
    return {
        data,
        get: async (key) => data.get(key) ?? null,
        set: async (key, value) => { data.set(key, value) },
        remove: async (key) => { data.delete(key) },
        keys: async (prefix) => [...data.keys()].filter((k) => !prefix || k.startsWith(prefix)),
    }
}

export function createLogger(): Logger & { errors: unknown[][] } {
    const errors: unknown[][] = []
    return {
        errors,
        debug: () => {},
        info: () => {},
        warn: () => {},
        error: (...args) => { errors.push(args) },
    }
}

export const desktopClient: ClientInfo = { screenWidth: 1280, screenHeight: 800, language: 'ko-KR', timeZone: 'Asia/Seoul' }

export function createFakeDb(extra: Partial<Database> = {}): Database {
    return { usePlainFetch: false, language: 'en', characters: [], ...extra } as unknown as Database
}

// blobData: 세션을 만들기 전에 BlobStore 에 미리 넣어 둘 글(키는 BlobStore 키 그대로). 세션의 UserDialog 는 만들어질 때 약관 동의 기억을 미리 읽는다.
export function createTestSession(opts: { db?: Database, clock?: Clock & { value: number }, client?: ClientInfo, blobData?: Record<string, string> } = {}) {
    const clock = opts.clock ?? createClock()
    const logger = createLogger()
    const blobStore = createMemoryBlobStore()
    for (const [key, value] of Object.entries(opts.blobData ?? {})) {
        blobStore.data.set(key, new TextEncoder().encode(value))
    }
    const db = opts.db ?? createFakeDb()
    const notified: string[] = []
    const shared = createSharedStores((name) => notified.push(name))
    const session: Session = createSession({
        id: 'test',
        clientInfo: opts.client ?? desktopClient,
        clock,
        logger,
        blobStore,
        shared,
        notifyDatabaseChanged: (field) => session.markChanged(field ? 'DBState.' + field : 'DBState'),
        getDatabase: () => db,
        getLanguage: () => languageFor('en'),
        yieldTurn,
    })
    return { session, clock, logger, blobStore, db, shared, notified }
}

// touchesDatabase: false 인 동작이 DB 를 고치면 잡히지 않는 오류를 내어 시험이 반드시 실패하게 하는 DB 견주기.
export function createFailingDatabaseCheck(getDatabase: () => unknown): ActionDatabaseCheck & { violations: string[] } {
    const violations: string[] = []
    return {
        violations,
        snapshot: () => snapshotDatabase(getDatabase()),
        onViolation(name) {
            violations.push(name)
            queueMicrotask(() => { throw new Error(`touchesDatabase: false 인 동작 ${name} 이 DB 를 고쳤다`) })
        },
    }
}

// 동작 깃발을 함께 확인하는 동작 등록부. createTestSession 의 결과를 그대로 넘길 수 있다.
export function createCheckedActionRegistry(t: { logger: Logger, db: unknown }): ActionRegistry {
    return createActionRegistry({ logger: t.logger, databaseCheck: createFailingDatabaseCheck(() => t.db) })
}

// 마이크로태스크를 비운다(세션의 바뀜 알림은 마이크로태스크로 모인다).
export async function flushMicrotasks(): Promise<void> {
    for (let i = 0; i < 5; i++) {
        await Promise.resolve()
    }
}
