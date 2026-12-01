// 허브 카드 목록 받기.
import type { Database } from '../../domain/database'
import { appVer } from '../../domain/version'
import type { HttpClient } from '../../ports/http'
import { HUB_PROXY_HEADERS, HUB_URL } from './hubTypes'
import type { HubSession, hubType } from './hubTypes'
import { filterBlockedRealmCards } from './realmBlocking'

export interface HubListDeps {
    db: Pick<Database, 'blockedRealmCreators'>
    http: Pick<HttpClient, 'fetchNative'>
    session: HubSession
}

// 원본: reference/src/ts/characterCards.ts:1831-1858
// 원본은 arg.search 뒤에 ' __shared' 를 붙여 부른 쪽의 arg 도 바꾼다. 그대로 둔다.
// Node 서버판이라 isNodeServer 참, isTauri 거짓: web 값은 'other', 정보 머리는 'node' 로 나간다.
// 오류가 나면 빈 목록을 돌려준다.
export async function getRisuHub(deps: HubListDeps, arg: {
    search: string,
    page: number,
    nsfw: boolean
    sort: string
}): Promise<hubType[]> {
    try {
        arg.search += ' __shared'
        const stringArg = `search==${arg.search}&&page==${arg.page}&&nsfw==${arg.nsfw}&&sort==${arg.sort}&&web==other`

        const da = await deps.http.fetchNative(HUB_URL + '/realm/' + encodeURIComponent(stringArg) + "?cache=30", {
            method: 'GET',
            headers: {
                ...HUB_PROXY_HEADERS,
                "x-risuai-info": appVer + ';' + 'node'
            },
            logFetch: false,
        })
        if (da.status !== 200) {
            return []
        }
        const jso = await da.json() as hubType[] | { cards: hubType[], additionalHTML?: string }
        const cards: hubType[] = Array.isArray(jso) ? jso : jso.cards
        if (!Array.isArray(jso)) {
            deps.session.additionalHTML = jso.additionalHTML || deps.session.additionalHTML
        }
        return filterBlockedRealmCards(cards, deps.db.blockedRealmCreators ?? [])
    } catch (error) {
        return []
    }
}
