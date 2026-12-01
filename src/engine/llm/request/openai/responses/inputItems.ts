// 채팅 목록(OpenAIChat[])을 Responses API 의 input 항목으로 바꾼다.
import { LLMFlags } from '../../../../../domain/llm'
import type {
    OpenAIChatExtra,
    ResponseInputItem,
    ResponseItem,
    ResponseOutputItem,
} from '../../types'
import type { OpenAIArg, OpenAIRequestDeps } from '../types'
import { responseTextContentToString } from './continuationItems'

// 원본: reference/src/ts/process/request/openAI/responses.ts:27-76
async function decodeRememberedToolCallsForResponses(
    deps: Pick<OpenAIRequestDeps, 'tools'>,
    text: string,
): Promise<ResponseItem[]> {
    const items: ResponseItem[] = []
    const segments = text.split(/(<tool_call>.*?<\/tool_call>)/gms)
    let currentContent = ''

    for (const segment of segments) {
        const toolCallMatch = segment.match(/<tool_call>(.*?)<\/tool_call>/s)
        if (!toolCallMatch) {
            currentContent += segment
            continue
        }

        if (currentContent.trim()) {
            items.push({
                content: [{ type: 'output_text', text: currentContent, annotations: [] }],
                role: 'assistant',
                status: 'completed',
                type: 'message'
            })
            currentContent = ''
        }

        const decoded = await deps.tools.decodeToolCall(toolCallMatch[1])
        if (decoded) {
            items.push({
                type: 'function_call',
                call_id: decoded.call.id,
                name: decoded.call.name,
                arguments: decoded.call.arg,
                status: 'completed'
            })
            items.push({
                type: 'function_call_output',
                call_id: decoded.call.id,
                output: decoded.response.filter((m) => m.type === 'text').map((m) => m.text).join('\n')
            })
        }
    }

    if (currentContent.trim()) {
        items.push({
            content: [{ type: 'output_text', text: currentContent, annotations: [] }],
            role: 'assistant',
            status: 'completed',
            type: 'message'
        })
    }

    return items
}

// 원본: reference/src/ts/process/request/openAI/responses.ts:78-163
export async function buildResponseInputItems(deps: OpenAIRequestDeps, arg: OpenAIArg): Promise<ResponseItem[]> {
    const items: ResponseItem[] = []
    const developerRole = arg.modelInfo.flags.includes(LLMFlags.DeveloperRole)
    const db = deps.getSettings()

    for (const content of arg.formated as OpenAIChatExtra[]) {
        switch (content.role) {
            case 'function':
                break
            case 'tool': {
                items.push({
                    type: 'function_call_output',
                    call_id: content.tool_call_id ?? '',
                    output: responseTextContentToString(content.content)
                })
                break
            }
            case 'assistant': {
                if (typeof content.content === 'string' && content.content.includes('<tool_call>')) {
                    items.push(...await decodeRememberedToolCallsForResponses(deps, content.content))
                    break
                }

                const text = responseTextContentToString(content.content)
                const item: ResponseOutputItem = {
                    content: text ? [{ type: 'output_text', text: text, annotations: [] }] : [],
                    role: 'assistant',
                    status: 'completed',
                    type: 'message',
                }
                items.push(item)

                if (content.tool_calls) {
                    for (const toolCall of content.tool_calls) {
                        items.push({
                            type: 'function_call',
                            call_id: toolCall.id,
                            name: toolCall.function.name,
                            arguments: toolCall.function.arguments,
                            status: 'completed'
                        })
                    }
                }
                break
            }
            case 'user':
            case 'developer':
            case 'system': {
                const role = content.role === 'system' && developerRole ? 'developer' : content.role
                const item: ResponseInputItem = {
                    content: [],
                    role: role as 'user' | 'system' | 'developer'
                }

                const text = responseTextContentToString(content.content)
                if (text || db.newOAIHandle === false) {
                    item.content.push({ type: 'input_text', text })
                }

                const multimodals = content.multimodals ?? []
                for (const multimodal of multimodals) {
                    if (multimodal.type === 'image') {
                        item.content.push({
                            type: 'input_image',
                            detail: (db.gptVisionQuality ?? 'auto') as 'high' | 'low' | 'auto',
                            image_url: multimodal.base64
                        })
                    }
                    else {
                        item.content.push({
                            type: 'input_file',
                            file_data: multimodal.base64,
                        })
                    }
                }

                if (item.content.length > 0) {
                    items.push(item)
                }
                break
            }
        }
    }

    return items
}
