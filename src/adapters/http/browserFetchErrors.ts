// 원본은 브라우저(Chromium)에서 돌았고, 잘못된 주소와 연결 실패의 오류 글은 브라우저가 만들었다.
// 이 서버판은 Node 의 fetch·URL 을 쓰므로 같은 자리에서 Chromium 의 문구로 바꿔 낸다(AGENTS.md '순수 서버 기반이라서 생기는 차이').
// 원본의 서버(reference/server/node/server.cjs)가 바깥 연결 실패를 글로 돌려주는 자리는 원래 Node 의 글이므로 이 파일을 거치지 않는다.

// Chromium 이 new URL(잘못된 값) 에서 던지는 오류. Node 는 'Invalid URL'.
const BROWSER_INVALID_URL_MESSAGE = "Failed to construct 'URL': Invalid URL"
// Chromium 이 연결 실패(거절, 이름 해석 실패, 끊김 등)에 던지는 오류. Node(undici)는 'fetch failed'.
const BROWSER_NETWORK_ERROR_MESSAGE = 'Failed to fetch'
const NODE_NETWORK_ERROR_MESSAGE = 'fetch failed'
// fetch(문자열) 의 주소를 풀지 못할 때: Node 는 'Failed to parse URL from X', Chromium 은 앞에 "Failed to execute 'fetch' on 'Window': " 가 붙는다.
const NODE_FETCH_PARSE_PREFIX = 'Failed to parse URL from '
const BROWSER_FETCH_PREFIX = "Failed to execute 'fetch' on 'Window': "

// 원본의 new URL(url) (reference/src/ts/globalApi.svelte.ts:843, 948). 잘못된 주소면 Chromium 의 TypeError 를 던진다.
export function parseUrlLikeBrowser(url: string): URL {
    try {
        return new URL(url)
    }
    catch {
        throw new TypeError(BROWSER_INVALID_URL_MESSAGE)
    }
}

// Node 의 fetch 가 던진 연결 실패·주소 오류를 Chromium 의 fetch 가 던지던 오류로 바꾼다. 그 밖의 오류(중단, 시간 초과 등)는 그대로 둔다.
export function toBrowserFetchError(error: unknown): unknown {
    if (error instanceof Error && error.name === 'TypeError') {
        if (error.message === NODE_NETWORK_ERROR_MESSAGE) {
            return new TypeError(BROWSER_NETWORK_ERROR_MESSAGE)
        }
        if (error.message.startsWith(NODE_FETCH_PARSE_PREFIX)) {
            return new TypeError(BROWSER_FETCH_PREFIX + error.message)
        }
    }
    return error
}
