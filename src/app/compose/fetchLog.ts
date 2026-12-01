// 요청 기록(원본의 모듈 전역 배열 fetchLog). 서버에 하나다. HttpClient 와 모든 공급자에 같은 기록기를 넘긴다(AGENTS.md "연결할 때 지킬 것").
import type { AddFetchLogArg, FetchLogEntry, FetchLogRecorder } from '../../ports/http'
import type { Clock } from '../../ports/clock'
import type { ClientInfo } from '../../ports/clientInfo'

// 시각 글을 적는 데 쓰는 브라우저 값(언어, 시간대)
type DateInfo = Pick<ClientInfo, 'language' | 'timeZone'>

export interface FetchLogStore extends FetchLogRecorder {
    // 같은 배열에 쓰는 기록기. 시각 글을 getClientInfo() 의 언어·시간대로 적는다(세션마다 하나씩 만들어 그 세션의 HttpClient 와 공급자에 넘긴다).
    recorderFor(getClientInfo: () => DateInfo): FetchLogRecorder
    // 원본: reference/src/ts/globalApi.svelte.ts:1320-1322 (getFetchLogs). 새 것이 앞이다.
    getFetchLogs(): readonly FetchLogEntry[]
    // 원본: reference/src/ts/globalApi.svelte.ts:700-707 (getFetchData)
    getFetchData(chatId: string): FetchLogEntry | null
}

// 원본: reference/src/ts/globalApi.svelte.ts:55-65 (fetchLog 의 모양), 807-829 (addFetchLog), 907-936 (addFetchLogInGlobalFetch), 1669-1679 (pipeFetchLog)
// 원본의 date 는 브라우저의 (new Date()).toLocaleTimeString() 이다. 그 브라우저의 언어·시간대로 같은 글을 만든다.
// defaultClientInfo: 서버 자신의 요청처럼 어느 세션의 일도 아닌 기록에 쓰는 값(가장 최근에 쓰인 세션의 것, 없으면 { language: 'en-US', timeZone: 'UTC' })
export function createFetchLogStore(deps: { clock: Clock, defaultClientInfo: () => DateInfo }): FetchLogStore {
    const fetchLog: FetchLogEntry[] = []

    function makeRecorder(getClientInfo: () => DateInfo): FetchLogRecorder {
        const date = () => {
            const info = getClientInfo()
            return new Date(deps.clock.now()).toLocaleTimeString(info.language, { timeZone: info.timeZone })
        }
        return {
            // 원본: reference/src/ts/globalApi.svelte.ts:817-830
            addFetchLog(arg: AddFetchLogArg): number {
                fetchLog.unshift({
                    body: typeof (arg.body) === 'string' ? arg.body : JSON.stringify(arg.body, null, 2),
                    header: JSON.stringify(arg.headers ?? {}, null, 2),
                    response: typeof (arg.response) === 'string' ? arg.response : JSON.stringify(arg.response, null, 2),
                    responseType: arg.resType ?? 'json',
                    success: arg.success,
                    date: date(),
                    url: arg.url,
                    chatId: arg.chatId,
                    status: arg.status,
                })
                return 0
            },
            // 원본: reference/src/ts/globalApi.svelte.ts:907-936
            addFetchLogInGlobalFetch(response, success, url, arg, status) {
                try {
                    fetchLog.unshift({
                        body: JSON.stringify(arg.body, null, 2),
                        header: JSON.stringify(arg.headers ?? {}, null, 2),
                        response: JSON.stringify(response, null, 2),
                        success,
                        date: date(),
                        url,
                        chatId: arg.chatId,
                        status,
                    })
                } catch {
                    fetchLog.unshift({
                        body: JSON.stringify(arg.body, null, 2),
                        header: JSON.stringify(arg.headers ?? {}, null, 2),
                        response: `${response}`,
                        success,
                        date: date(),
                        url,
                        chatId: arg.chatId,
                        status,
                    })
                }
                if (fetchLog.length > 20) {
                    fetchLog.pop()
                }
            },
            // 원본: reference/src/ts/globalApi.svelte.ts:1669-1679 (fetchLog[index].response = text)
            setFetchLogResponse(index, response) {
                const entry = fetchLog[index]
                if (entry) {
                    entry.response = response
                }
            },
        }
    }

    return {
        ...makeRecorder(deps.defaultClientInfo),
        recorderFor: makeRecorder,
        getFetchLogs: () => fetchLog,
        // 원본: reference/src/ts/globalApi.svelte.ts:700-707
        getFetchData(chatId) {
            for (const log of fetchLog) {
                if (log.chatId === chatId) {
                    return log
                }
            }
            return null
        },
    }
}
