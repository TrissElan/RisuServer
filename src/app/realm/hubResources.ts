// 허브 카드가 가진 그림·에셋(이미지 id) 받기.
import type { HubResourceSource } from '../../formats/card/common/interfaces'
import type { HttpClient } from '../../ports/http'
import { HUB_PROXY_HEADERS, HUB_URL } from './hubTypes'

// 원본: reference/src/ts/characterCards.ts:1947-1953
// 받지 못하면 원본은 응답 본문 문자열을 던진다. HubResourceSource 의 약속에 따라 그 글을 담은 오류를 던진다.
export async function getHubResources(deps: { http: Pick<HttpClient, 'fetchNative'> }, id: string): Promise<Uint8Array> {
    const res = await deps.http.fetchNative(`${HUB_URL}/resource/${id}`, {
        method: 'GET',
        headers: HUB_PROXY_HEADERS,
        logFetch: false,
    })
    if (res.status !== 200) {
        throw new Error(await res.text())
    }
    return new Uint8Array(await res.arrayBuffer())
}

// 카드 가져오기(hub 모드)가 받는 HubResourceSource 모양으로 묶는다.
// 원본에 없음. 조립. 묶는 원본: reference/src/ts/characterCards.ts:1947-1953 (getHubResources)
export function createHubResourceSource(deps: { http: Pick<HttpClient, 'fetchNative'> }): HubResourceSource {
    return {
        getHubResources: (id) => getHubResources(deps, id),
    }
}
