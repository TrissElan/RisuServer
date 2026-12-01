// Responses API 요청을 만드는 함수. 원본이 내보내는 requestOpenAIResponseAPI 와 __testResponsesAPI 를 돌려준다.
import { applyAdditionalParameters, getAdditionalParameters } from '../../../params/shared'
import type { RequestDataArgumentExtended, requestDataResponse } from '../../types'
import { getLocalNetworkRequestOptions } from '../localNetworkOptions'
import { textifyReadableStream } from '../../../../../shared/textifyReadableStream'
import type { OpenAIArg, OpenAIRequestDeps } from '../types'
import { sanitizeResponsesContinuationItem, toExternalResponsesBody } from './continuationItems'
import { extractResponsesFunctionCalls, extractResponsesText } from './extract'
import { buildResponsesBody, buildResponsesHeaders, getResponsesRequestURL } from './requestConfig'
import { requestHTTPResponsesAPI } from './requestHttp'
import { getResponsesTranStream } from './stream'
import { wrapResponsesToolStream } from './toolStream'

// 원본: reference/src/ts/process/request/openAI/responses.ts:712-721 (__testResponsesAPI)
export function createResponsesTestApi(deps: OpenAIRequestDeps) {
    return {
        buildResponsesBody: (arg: RequestDataArgumentExtended) => buildResponsesBody(deps, arg as OpenAIArg),
        buildResponsesHeaders: (arg: RequestDataArgumentExtended, risuIdentify: boolean) => buildResponsesHeaders(deps, arg as OpenAIArg, risuIdentify),
        extractResponsesText: (data: any, arg: RequestDataArgumentExtended) => extractResponsesText(deps, data, arg as OpenAIArg),
        extractResponsesFunctionCalls,
        getResponsesRequestURL: (arg: RequestDataArgumentExtended) => getResponsesRequestURL(deps, arg as OpenAIArg),
        getResponsesTranStream: (arg: RequestDataArgumentExtended) => getResponsesTranStream(deps, arg as OpenAIArg),
        sanitizeResponsesContinuationItem,
        toExternalResponsesBody,
    }
}

// 원본: reference/src/ts/process/request/openAI/responses.ts:800-865
export function createRequestOpenAIResponseAPI(deps: OpenAIRequestDeps) {
    return async function requestOpenAIResponseAPI(rawArg: RequestDataArgumentExtended): Promise<requestDataResponse> {
        const arg = rawArg as OpenAIArg
        const db = deps.getSettings()
        const aiModel = arg.aiModel
        let body = await buildResponsesBody(deps, arg)
        const { requestURL, risuIdentify } = getResponsesRequestURL(deps, arg)
        const headers = buildResponsesHeaders(deps, arg, risuIdentify)

        if (arg.unifiedAdditionalParams !== undefined) {
            if (arg.unifiedAdditionalParams.length > 0) {
                body = applyAdditionalParameters(body, headers, arg.unifiedAdditionalParams)
            }
        } else if (aiModel === 'reverse_proxy' || aiModel?.startsWith('xcustom:::')) {
            body = applyAdditionalParameters(body, headers, getAdditionalParameters(db, aiModel))
        }
        if (!arg.useStreaming) {
            body.stream = false
        }

        const localNetworkOptions = getLocalNetworkRequestOptions(requestURL, db, false)
        const streamingLocalNetworkOptions = getLocalNetworkRequestOptions(requestURL, db, true)

        if (arg.previewBody) {
            return {
                type: 'success',
                result: JSON.stringify({
                    url: requestURL,
                    body: toExternalResponsesBody(body),
                    headers: headers
                })
            }
        }

        if (arg.useStreaming) {
            body.stream = true
            const response = await deps.http.fetchNative(requestURL, {
                body: JSON.stringify(toExternalResponsesBody(body)),
                method: "POST",
                headers: headers,
                signal: arg.abortSignal,
                chatId: arg.chatId,
                interceptor: 'openai_response_api_streaming',
                networkRoute: streamingLocalNetworkOptions.networkRoute,
                requestTimeoutMs: streamingLocalNetworkOptions.requestTimeoutMs
            })

            if (response.status !== 200) {
                return { type: 'fail', result: await textifyReadableStream(response.body as ReadableStream<Uint8Array>) }
            }
            if (!response.headers.get('Content-Type')?.includes('text/event-stream')) {
                return { type: 'fail', result: await textifyReadableStream(response.body as ReadableStream<Uint8Array>) }
            }

            deps.fetchLog.addFetchLog({
                body: toExternalResponsesBody(body),
                response: "Streaming",
                success: true,
                url: requestURL,
                status: response.status,
            })

            const transtream = getResponsesTranStream(deps, arg)
            ;(response.body as ReadableStream<Uint8Array>).pipeTo(transtream.writable).catch((e) => deps.logger?.error(e))
            return {
                type: 'streaming',
                result: wrapResponsesToolStream(deps, transtream.readable, body, headers, requestURL, arg, streamingLocalNetworkOptions)
            }
        }

        return requestHTTPResponsesAPI(deps, requestURL, body, headers, arg, localNetworkOptions)
    }
}
