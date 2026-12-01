// 스트리밍이 아닌 Responses API 요청을 보내고 응답을 푼다(함수 호출이 있으면 실행하고 다시 보낸다).
import type { requestDataResponse } from '../../types'
import type { LocalNetworkRequestOptions } from '../localNetworkOptions'
import type { OpenAIArg, OpenAIRequestDeps } from '../types'
import { toExternalResponsesBody } from './continuationItems'
import { extractResponsesFunctionCalls, extractResponsesText } from './extract'
import { appendResponsesToolOutputs } from './toolOutputs'

// 원본: reference/src/ts/process/request/openAI/responses.ts:520-579
export async function requestHTTPResponsesAPI(
    deps: OpenAIRequestDeps,
    requestURL: string,
    body: any,
    headers: Record<string, string>,
    arg: OpenAIArg,
    networkOptions: LocalNetworkRequestOptions,
): Promise<requestDataResponse> {
    const db = deps.getSettings()
    const response = await deps.http.globalFetch(requestURL, {
        body: toExternalResponsesBody(body),
        headers: headers,
        chatId: arg.chatId,
        abortSignal: arg.abortSignal,
        interceptor: 'openai_response_api',
        networkRoute: networkOptions.networkRoute,
        requestTimeoutMs: networkOptions.requestTimeoutMs
    })

    if (!response.ok) {
        return {
            type: 'fail',
            result: (deps.messages.httpError + `${JSON.stringify(response.data)}`)
        }
    }

    const data = response.data as any
    if (data?.status === 'failed' || data?.error) {
        return { type: 'fail', result: JSON.stringify(data.error ?? data) }
    }
    if (data?.status === 'incomplete') {
        const result = extractResponsesText(deps, data, arg)
        const reason = data?.incomplete_details?.reason ? `Incomplete response: ${data.incomplete_details.reason}` : 'Incomplete response'
        return { type: 'fail', result: result ? `${reason}\n${result}` : reason }
    }

    const calls = extractResponsesFunctionCalls(data)
    if (calls.length > 0) {
        body.__lastOutput = data.output ?? []
        const assistantText = extractResponsesText(deps, data, arg)
        const prefix = await appendResponsesToolOutputs(deps, body, calls, arg, assistantText)
        delete body.__lastOutput

        let resRec: requestDataResponse
        let attempt = 0
        do {
            attempt++
            resRec = await requestHTTPResponsesAPI(deps, requestURL, body, headers, arg, networkOptions)
            if (resRec.type !== 'fail') {
                break
            }
        } while (attempt <= db.requestRetrys)

        if (resRec.type === 'success') {
            return { type: 'success', result: prefix ? prefix + '\n\n' + resRec.result : resRec.result }
        }
        return resRec
    }

    const result = extractResponsesText(deps, data, arg)
    if (!result) {
        const incomplete = data?.incomplete_details?.reason ? `Incomplete response: ${data.incomplete_details.reason}` : ''
        return { type: 'fail', result: incomplete || JSON.stringify(data) }
    }

    return { type: 'success', result }
}
