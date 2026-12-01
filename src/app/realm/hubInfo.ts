// 허브 카드 한 장의 정보 받기와, 막은 제작자 확인.
import type { Database } from '../../domain/database'
import type { HttpClient } from '../../ports/http'
import type { Store } from '../../ports/store'
import type { UserDialog } from '../../ports/userDialog'
import type { LanguageTable } from '../../shared/lang'
import { HUB_PROXY_HEADERS, HUB_URL } from './hubTypes'
import type { hubType } from './hubTypes'
import { isRealmCreatorBlocked } from './realmBlocking'

export interface HubInfoDeps {
    db: Pick<Database, 'blockedRealmCreators'>
    dialog: Pick<UserDialog, 'alertNormal' | 'alertError'>
    lang: LanguageTable
    http: Pick<HttpClient, 'fetchNative'>
}

// 원본: reference/src/ts/characterCards.ts:400-407
// 원본은 브라우저의 fetch 로 허브 프록시를 불렀다. 서버판은 같은 주소로 바로 보낸다.
export async function fetchRealmInfo(deps: Pick<HubInfoDeps, 'http'>, realmPath: string): Promise<hubType> {
    const res = await deps.http.fetchNative(`${HUB_URL}/hub/info/${realmPath}`, {
        method: 'GET',
        headers: HUB_PROXY_HEADERS,
        logFetch: false,
    })
    if (res.status !== 200) {
        throw new Error(await res.text())
    }

    return await res.json() as hubType
}

// 원본: reference/src/ts/characterCards.ts:409-416
export function canAccessRealmCreator(deps: Pick<HubInfoDeps, 'db' | 'dialog' | 'lang'>, creator?: string): boolean {
    if (isRealmCreatorBlocked(deps.db.blockedRealmCreators ?? [], creator)) {
        deps.dialog.alertNormal(deps.lang.realmCreatorBlocked)
        return false
    }

    return true
}

// 원본: reference/src/ts/characterCards.ts:418-432
// 원본은 먼저 주소창의 realm 값을 지운다(history.pushState). 주소창은 브라우저의 것이라 화면 계층이 부르기 전에 한다.
// 허브 카드 정보 창에 띄울 정보는 showRealmInfo 에 넣는다(원본의 showRealmInfoStore).
export async function getRealmInfo(deps: HubInfoDeps & { showRealmInfo: Store<hubType | null> }, realmPath: string): Promise<void> {
    try {
        const realmInfo = await fetchRealmInfo(deps, realmPath)
        if (!canAccessRealmCreator(deps, realmInfo.creator)) {
            return
        }
        deps.showRealmInfo.set(realmInfo)
    } catch (error) {
        deps.dialog.alertError(error as Error)
    }
}
