// 세션 관리자: 세션을 만들고 id 로 찾고, 오래 쓰이지 않은 세션을 치운다. 서버 전체 스토어(sharedStores)도 여기서 하나를 만든다.
//
// 치우는 규칙: 마지막으로 쓰인 뒤 idleMs 가 지났고, 도는 동작이나 답을 기다리는 창이 없는 세션만 치운다.
// sweep() 은 웹 계층이 정해진 간격으로 부른다(관리자는 타이머를 쓰지 않는다). 세션을 만들 때도 한 번 돈다.
// 서버 전체 스토어가 바뀌면 모든 세션에 '바뀜'을 알린다(name 은 'shared:<이름>').
import type { Database } from '../../domain/database'
import type { BlobStore } from '../../ports/blobStore'
import type { ClientInfo } from '../../ports/clientInfo'
import type { Clock } from '../../ports/clock'
import type { IdGenerator } from '../../ports/id'
import type { Logger } from '../../ports/logger'
import type { LanguageTable } from '../../shared/lang'
import { createSession } from './session'
import type { Session } from './session'
import { createSharedStores } from './sharedStores'
import type { SharedStores } from './sharedStores'

export interface SessionManagerDeps {
    clock: Clock
    ids: IdGenerator
    logger: Logger
    blobStore: BlobStore
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    // 다른 일이 돌 차례를 한 번 준다(알림 기다림을 하나씩 깨울 때 쓴다)
    yieldTurn: () => Promise<void>
    // 이 시간(밀리초) 동안 쓰이지 않은 세션을 치운다.
    idleMs: number
    resetScriptCache?: () => void
    onSupaMemoryToggled?: (charIndex: number) => void
    // 세션을 만든 직후 부른다(시작 값을 정하는 자리. 예: botMakerMode 를 DB 의 botSettingAtStart 로).
    afterCreate?: (session: Session) => void
}

export interface SessionManager {
    readonly shared: SharedStores
    create(clientInfo: ClientInfo): Session
    // id 로 찾는다. 찾으면 '쓰였다'고 적는다. 없거나 치워졌으면 undefined.
    get(id: string): Session | undefined
    list(): Session[]
    // DB 를 고친 쪽이 부른다. 모든 세션에 'DBState'(field 를 알면 'DBState.<field>') 바뀜을 알린다.
    notifyDatabaseChanged(field?: string): void
    // 모든 세션의 화면 상태를 처음으로 되돌린다(Session.resetScreen). 세션과 로그인은 그대로다.
    resetScreens(): void
    close(id: string): boolean
    // 치운 세션의 id 목록
    sweep(): string[]
}

export function createSessionManager(deps: SessionManagerDeps): SessionManager {
    const sessions = new Map<string, Session>()
    const shared = createSharedStores((name) => {
        for (const session of sessions.values()) {
            session.markChanged(name)
        }
    })

    const manager: SessionManager = {
        shared,
        notifyDatabaseChanged(field) {
            const name = field ? 'DBState.' + field : 'DBState'
            for (const session of sessions.values()) {
                session.markChanged(name)
            }
        },
        resetScreens() {
            for (const session of [...sessions.values()]) {
                session.resetScreen()
            }
        },
        create(clientInfo) {
            manager.sweep()
            const session = createSession({
                id: deps.ids.uuid(),
                clientInfo,
                clock: deps.clock,
                logger: deps.logger,
                blobStore: deps.blobStore,
                shared,
                notifyDatabaseChanged: (field) => manager.notifyDatabaseChanged(field),
                getDatabase: deps.getDatabase,
                getLanguage: deps.getLanguage,
                yieldTurn: deps.yieldTurn,
                resetScriptCache: deps.resetScriptCache,
                onSupaMemoryToggled: deps.onSupaMemoryToggled,
            })
            sessions.set(session.id, session)
            deps.afterCreate?.(session)
            return session
        },
        get(id) {
            const session = sessions.get(id)
            session?.markUsed()
            return session
        },
        list: () => [...sessions.values()],
        close(id) {
            const session = sessions.get(id)
            if (!session) {
                return false
            }
            sessions.delete(id)
            session.close()
            return true
        },
        sweep() {
            const now = deps.clock.now()
            const removed: string[] = []
            for (const session of [...sessions.values()]) {
                if (now - session.lastUsed() > deps.idleMs && !session.isBusy()) {
                    manager.close(session.id)
                    removed.push(session.id)
                }
            }
            return removed
        },
    }
    return manager
}
