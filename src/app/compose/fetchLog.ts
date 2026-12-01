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
    // 스트림 응답은 나중에 채운다. 그 사이 다른 기록이 앞에 끼어들어 배열의 위치가 밀리므로, 위치가 아니라 핸들로 그 줄을 찾는다.
    // 핸들은 응답을 채우면(setFetchLogResponse) 지우고, 그 줄이 배열에서 밀려나도 지운다. 그래서 남는 핸들은 배열에 있는 줄의 수를 넘지 않는다.
    let nextHandle = 0
    const byHandle = new Map<number, FetchLogEntry>()

    // 원본: reference/src/ts/globalApi.svelte.ts:932-934 (20줄을 넘으면 가장 오래된 것을 버린다)
    function dropOldest(): void {
        const dropped = fetchLog.pop()
        for (const [handle, entry] of byHandle) {
            if (entry === dropped) {
                byHandle.delete(handle)
                return
            }
        }
    }

    function makeRecorder(getClientInfo: () => DateInfo): FetchLogRecorder {
        const date = () => {
            const info = getClientInfo()
            return new Date(deps.clock.now()).toLocaleTimeString(info.language, { timeZone: info.timeZone })
        }
        return {
            // 원본: reference/src/ts/globalApi.svelte.ts:817-830
            addFetchLog(arg: AddFetchLogArg): number {
                const entry: FetchLogEntry = {
                    body: typeof (arg.body) === 'string' ? arg.body : JSON.stringify(arg.body, null, 2),
                    header: JSON.stringify(arg.headers ?? {}, null, 2),
                    response: typeof (arg.response) === 'string' ? arg.response : JSON.stringify(arg.response, null, 2),
                    responseType: arg.resType ?? 'json',
                    success: arg.success,
                    date: date(),
                    url: arg.url,
                    chatId: arg.chatId,
                    status: arg.status,
                }
                fetchLog.unshift(entry)
                const handle = nextHandle++
                byHandle.set(handle, entry)
                return handle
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
                    dropOldest()
                }
            },
            // 원본: reference/src/ts/globalApi.svelte.ts:1669-1679 (fetchLog[index].response = text)
            // 원본은 위치(늘 0)로 찾아, 그 사이 다른 기록이 끼어들면 엉뚱한 줄을 고친다. 여기서는 addFetchLog 가 준 핸들의 줄만 고친다.
            // 이미 채웠거나 밀려난 줄의 핸들이면 아무것도 하지 않는다.
            setFetchLogResponse(handle, response) {
                const entry = byHandle.get(handle)
                if (entry) {
                    entry.response = response
                    byHandle.delete(handle)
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
