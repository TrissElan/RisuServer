// Responses API 스트리밍이 끝났을 때 함수 호출이 있으면 실행하고, 결과를 붙여 다시 스트리밍으로 이어 받는다.
import type { ResponseFunctionCallItem, StreamResponseChunk } from '../../types'
import type { LocalNetworkRequestOptions } from '../localNetworkOptions'
import type { OpenAIArg, OpenAIRequestDeps } from '../types'
import { toExternalResponsesBody } from './continuationItems'
import { getResponsesTranStream } from './stream'
import { appendResponsesToolOutputs } from './toolOutputs'

// 원본: reference/src/ts/process/request/openAI/responses.ts:723-798
export function wrapResponsesToolStream(
    deps: OpenAIRequestDeps,
    stream: ReadableStream<StreamResponseChunk>,
    body: any,
    headers: Record<string, string>,
    requestURL: string,
    arg: OpenAIArg,
    networkOptions: LocalNetworkRequestOptions,
): ReadableStream<StreamResponseChunk> {
    return new ReadableStream<StreamResponseChunk>({
        async start(controller) {
            const db = deps.getSettings()
            let reader = stream.getReader()
            let prefix = ''
            let lastValue: StreamResponseChunk = { "0": '' }

            while (true) {
                const { done, value } = await reader.read()
                if (!done) {
                    lastValue = value
                    controller.enqueue({ "0": (prefix ? prefix + '\n\n' : '') + (value?.["0"] ?? '') })
                    continue
                }

                const calls = Object.values(JSON.parse(lastValue?.["__tool_calls"] || '{}') || {}) as ResponseFunctionCallItem[]
                if (calls.length === 0) {
                    controller.close()
                    return
                }

                body.__lastOutput = calls.map((call) => ({
                    type: 'function_call',
                    call_id: call.call_id,
                    name: call.name,
                    arguments: call.arguments,
                    status: 'completed'
                }))
                const callPrefix = await appendResponsesToolOutputs(deps, body, calls, arg, lastValue?.["0"] ?? '')
                delete body.__lastOutput
                prefix += (prefix && callPrefix ? '\n\n' : '') + callPrefix
                if (prefix) {
                    controller.enqueue({ "0": prefix })
                }

                let resRec: Response
                let attempt = 0
                let ok = false
                do {
                    attempt++
                    resRec = await deps.http.fetchNative(requestURL, {
                        body: JSON.stringify(toExternalResponsesBody(body)),
                        method: "POST",
                        headers: headers,
                        signal: arg.abortSignal,
                        chatId: arg.chatId,
                        interceptor: 'openai_response_api_tool',
                        networkRoute: networkOptions.networkRoute,
                        requestTimeoutMs: networkOptions.requestTimeoutMs
                    })
                    ok = resRec.status === 200 && !!resRec.headers.get('Content-Type')?.includes('text/event-stream')
                } while (!ok && attempt <= db.requestRetrys)

                if (!ok) {
                    deps.userDialog.alertError(`Failed to fetch model response after tool execution`)
                    controller.close()
                    return
                }

                deps.fetchLog.addFetchLog({
                    body: toExternalResponsesBody(body),
                    response: "Streaming",
                    success: true,
                    url: requestURL,
                    status: resRec!.status,
                })

                const transtream = getResponsesTranStream(deps, arg)
                ;(resRec!.body as ReadableStream<Uint8Array>).pipeTo(transtream.writable).catch((e) => deps.logger?.error(e))
                reader = transtream.readable.getReader()
                lastValue = { "0": '' }
            }
        }
    })
}
