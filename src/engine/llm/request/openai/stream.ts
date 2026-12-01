// OpenAI 호환 스트리밍 응답(SSE)을 글 조각 스트림으로 바꾼다.
import { BrowserBuffer } from '../../../../shared/browserBuffer'
import { LLMFlags } from '../../../../domain/llm'
import type { OpenAIArg, OpenAIRequestDeps } from './types'
import type { StreamResponseChunk } from '../types'

// 원본: reference/src/ts/process/request/openAI/requests.ts:972-1136
export function getTranStream(
    deps: Pick<OpenAIRequestDeps, 'getSettings' | 'extractJSON' | 'logger'>,
    arg: OpenAIArg,
): TransformStream<Uint8Array, StreamResponseChunk> {
    // 원본: 처음에는 빈 Uint8Array, 첫 조각을 받은 뒤에는 Buffer
    let dataUint: Uint8Array | InstanceType<typeof BrowserBuffer> = new Uint8Array([])
    let reasoningContent = ""
    let reasoningFromStructured = false
    const db = deps.getSettings()

    const appendStreamingFragment = (current: string, incoming?: string) => {
        if (!incoming) {
            return current
        }
        if (incoming.length > current.length && incoming.startsWith(current)) {
            return incoming
        }
        return current + incoming
    }

    return new TransformStream<Uint8Array, StreamResponseChunk>({
        transform(chunk, control) {
            const combined = new Uint8Array(dataUint.length + chunk.length);
            combined.set(dataUint, 0);
            combined.set(chunk, dataUint.length);
            dataUint = BrowserBuffer.from(combined);
            const JSONreaded: { [key: string]: string } = {}
            reasoningContent = ""
            try {
                const datas = dataUint.toString().split('\n')
                const readed: { [key: string]: string } = {}
                for (const data of datas) {
                    if (data.startsWith("data: ")) {
                        try {
                            const rawChunk = data.replace("data: ", "")
                            if (rawChunk === "[DONE]") {
                                if (arg.modelInfo.flags.includes(LLMFlags.deepSeekThinkingOutput) && !reasoningFromStructured) {
                                    readed["0"] = readed["0"].replace(/(.*)\<\/think\>/gms, (m, p1) => {
                                        reasoningContent = p1
                                        return ""
                                    })

                                    if (reasoningContent) {
                                        reasoningContent = reasoningContent.replace(/\<think\>/gm, '')
                                    }
                                }
                                if (arg.extractJson && (db.jsonSchemaEnabled || arg.schema)) {
                                    for (const key in readed) {
                                        const extracted = deps.extractJSON(readed[key], arg.extractJson)
                                        JSONreaded[key] = extracted
                                    }
                                    deps.logger?.debug(JSONreaded)
                                    control.enqueue(JSONreaded)
                                }
                                else if (reasoningContent) {
                                    const chunk: Record<string, string> = {
                                        "0": `<Thoughts>\n${reasoningContent}\n</Thoughts>\n${readed["0"] ?? ''}`,
                                    }
                                    if (readed["__tool_calls"]) {
                                        chunk["__tool_calls"] = readed["__tool_calls"]
                                    }
                                    control.enqueue(chunk)
                                }
                                else {
                                    control.enqueue(readed)
                                }
                                return
                            }
                            const choices = JSON.parse(rawChunk).choices
                            for (const choice of choices) {
                                const chunk = choice.delta.content ?? choice.text
                                if (chunk) {
                                    if (arg.multiGen) {
                                        const ind = choice.index.toString()
                                        if (!readed[ind]) {
                                            readed[ind] = ""
                                        }
                                        readed[ind] = appendStreamingFragment(readed[ind], chunk)
                                    }
                                    else {
                                        if (!readed["0"]) {
                                            readed["0"] = ""
                                        }
                                        readed["0"] = appendStreamingFragment(readed["0"], chunk)
                                    }
                                }
                                // Check for tool calls in the delta
                                if (choice?.delta?.tool_calls) {
                                    if (!readed["__tool_calls"]) {
                                        readed["__tool_calls"] = JSON.stringify({})
                                    }
                                    const toolCallsData = JSON.parse(readed["__tool_calls"])

                                    for (const toolCall of choice.delta.tool_calls) {
                                        const index = toolCall.index ?? 0
                                        const toolCallId = toolCall.id

                                        // Initialize tool call data if not exists
                                        if (!toolCallsData[index]) {
                                            toolCallsData[index] = {
                                                id: toolCallId || null,
                                                type: 'function',
                                                function: {
                                                    name: null,
                                                    arguments: ''
                                                }
                                            }
                                        }

                                        // Update tool call data incrementally
                                        if (toolCall.id) {
                                            toolCallsData[index].id = toolCall.id
                                        }
                                        if (toolCall.function?.name) {
                                            toolCallsData[index].function.name = toolCall.function.name
                                        }
                                        if (toolCall.function?.arguments) {
                                            toolCallsData[index].function.arguments = appendStreamingFragment(toolCallsData[index].function.arguments, toolCall.function.arguments)
                                        }
                                    }

                                    readed["__tool_calls"] = JSON.stringify(toolCallsData)
                                }
                                const reasoningChunk = choice?.delta?.reasoning_content ?? choice?.delta?.reasoning
                                if (reasoningChunk) {
                                    reasoningFromStructured = true
                                    reasoningContent = appendStreamingFragment(reasoningContent, reasoningChunk)
                                }
                            }
                        } catch (error) { }
                    }
                }

                if (arg.modelInfo.flags.includes(LLMFlags.deepSeekThinkingOutput) && !reasoningFromStructured) {
                    readed["0"] = readed["0"].replace(/(.*)\<\/think\>/gms, (m, p1) => {
                        reasoningContent = p1
                        return ""
                    })

                    if (reasoningContent) {
                        reasoningContent = reasoningContent.replace(/\<think\>/gm, '')
                    }
                }
                if (arg.extractJson && (db.jsonSchemaEnabled || arg.schema)) {
                    for (const key in readed) {
                        const extracted = deps.extractJSON(readed[key], arg.extractJson)
                        JSONreaded[key] = extracted
                    }
                    deps.logger?.debug(JSONreaded)
                    control.enqueue(JSONreaded)
                }
                else if (reasoningContent) {
                    const chunk: Record<string, string> = {
                        "0": `<Thoughts>\n${reasoningContent}\n</Thoughts>\n${readed["0"] ?? ''}`,
                    }
                    if (readed["__tool_calls"]) {
                        chunk["__tool_calls"] = readed["__tool_calls"]
                    }
                    control.enqueue(chunk)
                }
                else {
                    control.enqueue(readed)
                }
            } catch (error) {

            }
        }
    })
}
