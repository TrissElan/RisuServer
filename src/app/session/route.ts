// 브라우저 주소(URL)와 세션 화면 상태의 양방향 변환.
// AGENTS.md 바꾸는 기능 > 화면 탐색 및 URL 라우팅:
//   /                     → 첫 화면(가져온 캐릭터 목록)
//   /chat/<chaId>         → 해당 캐릭터 채팅 화면
//   /chat/<chaId>/memory  → 해당 캐릭터 HypaV3 메모리 관리 화면
//   /realm                → RisuRealm 검색·다운로드·자동 가져오기 화면
//   /settings             → 설정 화면
import type { Database } from '../../domain/database'
import { closeRealmScreen } from '../actions/UI/MainMenuActions'
import type { Session } from './session'

export type AppRoute =
    | { kind: 'home' }
    | { kind: 'chat', chaId: string }
    | { kind: 'memory', chaId: string }
    | { kind: 'realm' }
    | { kind: 'settings' }

function safeDecode(segment: string): string | null {
    try {
        return decodeURIComponent(segment)
    } catch {
        return null
    }
}

// URL 경로 문자열을 앱 경로로 해석한다. 정적 파일이나 /_/ API 경로는 null.
// 원본에는 없다(AGENTS.md 바꾸는 기능 > 화면 탐색 및 URL 라우팅).
export function parseAppRoute(pathname: string): AppRoute | null {
    const clean = pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname
    if (clean === '/' || clean === '') {
        return { kind: 'home' }
    }
    if (clean === '/realm') {
        return { kind: 'realm' }
    }
    if (clean === '/settings') {
        return { kind: 'settings' }
    }
    if (clean.startsWith('/chat/')) {
        const rest = clean.slice('/chat/'.length)
        const parts = rest.split('/')
        if (parts.length === 1 && parts[0] !== '') {
            const chaId = safeDecode(parts[0])
            return chaId ? { kind: 'chat', chaId } : null
        }
        if (parts.length === 2 && parts[0] !== '' && parts[1] === 'memory') {
            const chaId = safeDecode(parts[0])
            return chaId ? { kind: 'memory', chaId } : null
        }
    }
    return null
}

// 해석된 앱 경로를 세션의 화면 스토어에 반영한다. RisuRealm 이 아닌 곳으로 가면 RisuRealm 화면을 떠난다(상세 창도 닫힌다).
// 원본에는 없다(AGENTS.md 바꾸는 기능 > 화면 탐색 및 URL 라우팅).
export function applyAppRouteToSession(session: Session, db: Database, route: AppRoute): void {
    const stores = session.stores
    switch (route.kind) {
        case 'home':
            stores.settingsOpen.set(false)
            closeRealmScreen(session)
            stores.hypaV3ModalOpen.set(false)
            stores.CustomGUISettingMenuStore.set(false)
            stores.selectedCharID.set(-1)
            return
        case 'realm':
            stores.settingsOpen.set(false)
            stores.hypaV3ModalOpen.set(false)
            stores.CustomGUISettingMenuStore.set(false)
            stores.selectedCharID.set(-1)
            stores.OpenRealmStore.set(true)
            return
        case 'settings':
            closeRealmScreen(session)
            stores.hypaV3ModalOpen.set(false)
            stores.CustomGUISettingMenuStore.set(false)
            stores.settingsOpen.set(true)
            return
        case 'chat':
        case 'memory': {
            const idx = (db.characters ?? []).findIndex((c) => c.chaId === route.chaId)
            stores.settingsOpen.set(false)
            closeRealmScreen(session)
            stores.CustomGUISettingMenuStore.set(false)
            if (idx < 0) {
                stores.hypaV3ModalOpen.set(false)
                stores.selectedCharID.set(-1)
                return
            }
            stores.selectedCharID.set(idx)
            stores.hypaV3ModalOpen.set(route.kind === 'memory')
            return
        }
    }
}

// 현재 세션의 화면 상태를 브라우저 주소(pathname)로 바꾼다.
// 원본에는 없다(AGENTS.md 바꾸는 기능 > 화면 탐색 및 URL 라우팅).
export function routePathOfSession(session: Session, db: Database): string {
    const stores = session.stores
    if (stores.settingsOpen.get()) {
        return '/settings'
    }
    if (stores.OpenRealmStore.get()) {
        return '/realm'
    }
    const idx = stores.selectedCharID.get()
    const char = idx >= 0 ? db.characters?.[idx] : undefined
    if (char && char.chaId) {
        const encoded = encodeURIComponent(char.chaId)
        if (stores.hypaV3ModalOpen.get()) {
            return `/chat/${encoded}/memory`
        }
        return `/chat/${encoded}`
    }
    return '/'
}
