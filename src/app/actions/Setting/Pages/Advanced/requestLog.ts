// 요청 기록 글 만들기. 원본은 모듈 전역 기록(fetchLog)을 읽었다. 서버판은 기록을 인자로 받는다.
import type { FetchLogEntry } from '../../../../../ports/http'

// 원본: reference/src/ts/globalApi.svelte.ts:1303-1313 (getRequestLog)
export function getRequestLog(fetchLog: readonly Pick<FetchLogEntry, 'date' | 'url' | 'body' | 'header' | 'response' | 'success'>[]): string {
    let logString = ''
    const b = '\n```json\n'
    const bend = '\n```\n'

    for (const log of fetchLog) {
        logString += `## ${log.date}\n\n* Request URL\n\n${b}${log.url}${bend}\n\n* Request Body\n\n${b}${log.body}${bend}\n\n* Request Header\n\n${b}${log.header}${bend}\n\n`
            + `* Response Body\n\n${b}${log.response}${bend}\n\n* Response Success\n\n${b}${log.success}${bend}\n\n`
    }
    return logString
}
