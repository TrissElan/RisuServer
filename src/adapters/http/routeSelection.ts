// globalFetch 가 어느 길로 나갈지 정하는 순수 판단. 설정(db.usePlainFetch)은 인자로 받는다.
// Node 서버판(isNodeServer 참, isTauri 거짓, userScriptFetch 없음)의 갈래만 옮겼다.
import type { GlobalFetchArgs } from '../../ports/http'
import { parseUrlLikeBrowser } from './browserFetchErrors'
import { isLocalNetworkUrl } from '../../shared/net/localNetwork'

// 원본: reference/src/ts/globalApi.svelte.ts:709
export const knownHostes = ['localhost', '127.0.0.1', '0.0.0.0']

// globalFetch 가 읽는 설정. 원본: getDatabase().usePlainFetch (프록시 주소·키 같은 설정은 globalFetch 에서 쓰이지 않는다)
export interface HttpRouteSettings {
    usePlainFetch: boolean
}

// 'plain': 브라우저가 대상에 직접 보내던 길(fetchWithPlainFetch). 'proxy': 서버의 /proxy2 를 거치던 길(fetchWithProxy).
export type GlobalFetchRoute = 'plain' | 'proxy'

// 원본: reference/src/ts/globalApi.svelte.ts:843-845, 872-888 (Node 서버판 갈래). 주소가 올바르지 않으면 new URL 이 던진다(오류 글은 Chromium 의 것).
export function selectGlobalFetchRoute(url: string, arg: GlobalFetchArgs, settings: HttpRouteSettings): GlobalFetchRoute {
    const urlHost = parseUrlLikeBrowser(url).hostname
    const useLocalNetworkRoute = arg.networkRoute === 'local_network' && isLocalNetworkUrl(url)
    const forcePlainFetch = (knownHostes.includes(urlHost) || settings.usePlainFetch || arg.plainFetchForce) && !arg.plainFetchDeforce && !useLocalNetworkRoute
    if (useLocalNetworkRoute) {
        return 'proxy'
    }
    if (forcePlainFetch) {
        return 'plain'
    }
    return 'proxy'
}

export type FetchNativeRoute = 'direct' | 'proxy'

// 원본: reference/src/ts/globalApi.svelte.ts:1931-1943 (Node 서버판: 사설망 경로일 때만 프록시를 거친다)
export function selectFetchNativeRoute(url: string, networkRoute: 'auto' | 'local_network' | undefined): FetchNativeRoute {
    const useLocalNetworkRoute = networkRoute === 'local_network' && isLocalNetworkUrl(url)
    return useLocalNetworkRoute ? 'proxy' : 'direct'
}
