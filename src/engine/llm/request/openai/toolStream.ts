// 스트리밍 응답이 끝났을 때 도구 호출이 있으면 도구를 실행하고, 결과를 붙여 다시 스트리밍으로 이어 받는다.
import { LLMFlags } from '../../../../domain/llm'
import type { OpenAIChatExtra, OpenAIToolCall, StreamResponseChunk } from '../types'
import type { LocalNetworkRequestOptions } from './localNetworkOptions'
import { getTranStream } from './stream'
import type { OpenAIArg, OpenAIRequestDeps } from './types'

// 원본: reference/src/ts/process/request/openAI/requests.ts:1138-1318
export function wrapToolStream(
    deps: OpenAIRequestDeps,
    stream: ReadableStream<StreamResponseChunk>,
    body: any,
    headers: Record<string, string>,
    replacerURL: string,
    arg: OpenAIArg,
    networkOptions: LocalNetworkRequestOptions = {}
): ReadableStream<StreamResponseChunk> {
    return new ReadableStream<StreamResponseChunk>({
        async start(controller) {

            const db = deps.getSettings()
            let reader = stream.getReader()
            let prefix = ''
            let lastValue

            const extractThoughts = (text: string) => {
                let reasoningContent = ''
                const content = text.replace(/<Thoughts>\n?([\s\S]*?)\n?<\/Thoughts>\n*/g, (_, p1: string) => {
                    reasoningContent += (reasoningContent ? '\n' : '') + p1
                    return ''
                })
                return {
                    content,
                    reasoningContent
                }
            }

            while (true) {
                let { done, value } = await reader.read()

                let content = value?.['0'] || ''
                if (done) {
                    value = lastValue ?? { '0': '' }
                    content = value?.['0'] || ''

                    const toolCalls = Object.values(JSON.parse(value?.['__tool_calls'] || '{}') || {}) as OpenAIToolCall[];
                    if (toolCalls && toolCalls.length > 0) {
                        const messages = body.messages as OpenAIChatExtra[]
                        let assistantContent = content
                        let assistantReasoningContent = ''
                        const shouldPassDeepSeekReasoning = arg.modelInfo.flags.includes(LLMFlags.deepSeekThinkingInput) ||
                            (arg.modelInfo.flags.includes(LLMFlags.deepSeekThinkingToggle) && db.deepseekThinkingType === 'enabled')

                        if (shouldPassDeepSeekReasoning) {
                            const extracted = extractThoughts(content)
                            assistantContent = extracted.content
                            assistantReasoningContent = extracted.reasoningContent
                        }

                        const assistantMessage: OpenAIChatExtra = {
                            role: 'assistant',
                            content: (db.simplifiedToolUse ? '' : assistantContent),
                            tool_calls: toolCalls.map(call => ({
                                id: call.id,
                                type: 'function',
                                function: {
                                    name: call.function.name,
                                    arguments: call.function.arguments
                                }
                            }))
                        }
                        if (assistantReasoningContent) {
                            assistantMessage.reasoning_content = assistantReasoningContent
                        }

                        messages.push(assistantMessage)

                        const callCodes: string[] = []

                        for (const toolCall of toolCalls) {
                            if (!toolCall.function || !toolCall.function.name || !toolCall.function.arguments) {
                                continue
                            }
                            try {
                                const functionArgs = JSON.parse(toolCall.function.arguments)
                                if (arg.tools && arg.tools.length > 0) {
                                    const tool = arg.tools.find(t => t.name === toolCall.function.name)
                                    if (!tool) {
                                        messages.push({
                                            role: 'tool',
                                            content: 'No tool found with name: ' + toolCall.function.name,
                                            tool_call_id: toolCall.id
                                        })
                                    }
                                    else {
                                        const parsed = functionArgs
                                        const x = (await deps.tools.callTool(tool.name, parsed)).filter(m => m.type === 'text')
                                        if (x.length > 0) {
                                            messages.push({
                                                role: 'tool',
                                                content: x[0].text,
                                                tool_call_id: toolCall.id
                                            })
                                            if (arg.rememberToolUsage) {
                                                callCodes.push(await deps.tools.encodeToolCall({
                                                    call: {
                                                        id: toolCall.id,
                                                        name: toolCall.function.name,
                                                        arg: toolCall.function.arguments
                                                    },
                                                    response: x
                                                }))
                                            }
                                        }
                                        else {
                                            messages.push({
                                                role: 'tool',
                                                content: 'Tool call failed with no text response',
                                                tool_call_id: toolCall.id
                                            })
                                        }
                                    }
                                }
                            } catch (error) {
                                messages.push({
                                    role: 'tool',
                                    content: 'Tool call failed with error: ' + error,
                                    tool_call_id: toolCall.id
                                })
                            }
                        }

                        body.messages = messages

                        let resRec: Response
                        let attempt = 0
                        let errorFlag = true

                        do {
                            attempt++
                            resRec = await deps.http.fetchNative(replacerURL, {
                                body: JSON.stringify(body),
                                method: "POST",
                                headers: headers,
                                signal: arg.abortSignal,
                                chatId: arg.chatId,
                                interceptor: 'openai_tool',
                                networkRoute: networkOptions.networkRoute,
                                requestTimeoutMs: networkOptions.requestTimeoutMs
                            })

                            if (resRec.status == 200 && (resRec.headers.get('Content-Type') as string).includes('text/event-stream')) {
                                deps.fetchLog.addFetchLog({
                                    body: body,
                                    response: "Streaming",
                                    success: true,
                                    url: replacerURL,
                                    status: resRec.status,
                                })

                                errorFlag = false
                                break
                            }
                        } while (attempt <= db.requestRetrys) // Retry up to db.requestRetrys times

                        if (errorFlag) {
                            deps.userDialog.alertError(`Failed to fetch model response after tool execution`)
                            return controller.close()
                        }

                        const transtream = getTranStream(deps, arg)
                        ;(resRec!.body as ReadableStream<Uint8Array>).pipeTo(transtream.writable).catch((e) => deps.logger?.error(e))

                        reader = transtream.readable.getReader()

                        prefix += (content && !db.simplifiedToolUse ? content + '\n\n' : '') + callCodes.join('\n\n')
                        controller.enqueue({ "0": prefix })

                        continue
                    }
                    return controller.close()
                }

                lastValue = value

                controller.enqueue({ "0": (prefix ? prefix + '\n\n' : '') + content })
            }
        }
    })
}
