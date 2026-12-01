import { describe, expect, it } from 'vitest'
import type { Database } from '../../domain/database'
import { createTestSession } from './session.testkit'
import { applyAppRouteToSession, parseAppRoute, routePathOfSession } from './route'

function makeDb(chaIds: string[]): Database {
    return {
        characters: chaIds.map((chaId) => ({ chaId, name: chaId })),
    } as unknown as Database
}

describe('parseAppRoute', () => {
    it('홈, Realm, 설정, 채팅, 메모리 주소를 해석한다', () => {
        expect(parseAppRoute('/')).toEqual({ kind: 'home' })
        expect(parseAppRoute('/realm')).toEqual({ kind: 'realm' })
        expect(parseAppRoute('/realm/')).toEqual({ kind: 'realm' })
        expect(parseAppRoute('/settings')).toEqual({ kind: 'settings' })
        expect(parseAppRoute('/chat/char-1')).toEqual({ kind: 'chat', chaId: 'char-1' })
        expect(parseAppRoute('/chat/char%201/memory')).toEqual({ kind: 'memory', chaId: 'char 1' })
    })

    it('API 경로, 정적 파일, 알 수 없는 경로는 null 이다', () => {
        expect(parseAppRoute('/_/events')).toBeNull()
        expect(parseAppRoute('/_/act')).toBeNull()
        expect(parseAppRoute('/none.webp')).toBeNull()
        expect(parseAppRoute('/chat/')).toBeNull()
        expect(parseAppRoute('/chat/a/other')).toBeNull()
        expect(parseAppRoute('/unknown')).toBeNull()
    })
})

describe('applyAppRouteToSession / routePathOfSession', () => {
    it('경로를 세션에 적용하고 같은 경로를 돌려준다', () => {
        const db = makeDb(['alpha', 'beta'])
        const { session } = createTestSession({ db })

        applyAppRouteToSession(session, db, { kind: 'chat', chaId: 'beta' })
        expect(session.stores.selectedCharID.get()).toBe(1)
        expect(routePathOfSession(session, db)).toBe('/chat/beta')

        applyAppRouteToSession(session, db, { kind: 'memory', chaId: 'beta' })
        expect(session.stores.hypaV3ModalOpen.get()).toBe(true)
        expect(routePathOfSession(session, db)).toBe('/chat/beta/memory')

        applyAppRouteToSession(session, db, { kind: 'realm' })
        expect(session.stores.OpenRealmStore.get()).toBe(true)
        expect(session.stores.selectedCharID.get()).toBe(-1)
        expect(routePathOfSession(session, db)).toBe('/realm')

        applyAppRouteToSession(session, db, { kind: 'settings' })
        expect(session.stores.settingsOpen.get()).toBe(true)
        expect(routePathOfSession(session, db)).toBe('/settings')

        applyAppRouteToSession(session, db, { kind: 'home' })
        expect(session.stores.selectedCharID.get()).toBe(-1)
        expect(routePathOfSession(session, db)).toBe('/')
    })

    it('없는 캐릭터 주소면 홈으로 되돌린다', () => {
        const db = makeDb(['alpha'])
        const { session } = createTestSession({ db })
        applyAppRouteToSession(session, db, { kind: 'chat', chaId: 'missing' })
        expect(session.stores.selectedCharID.get()).toBe(-1)
        expect(routePathOfSession(session, db)).toBe('/')
    })
})
