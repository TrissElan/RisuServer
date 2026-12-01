// 채팅 목록(OpenAIChat[])을 OpenAI 요청의 messages 로 바꾼다: 기억해 둔 도구 호출 풀기, 그림 붙이기, 필드 정리.
import { LLMFlags } from '../../../../domain/llm'
import { safeStructuredClone } from '../../../../shared/clone'
import type { Contents, OpenAIChatExtra } from '../types'
import type { OpenAIArg, OpenAIRequestDeps, OpenAISettings } from './types'

// 원본: reference/src/ts/process/request/openAI/requests.ts:41-107 (requestOpenAI 안의 processToolCalls)
async function processToolCalls(
    deps: Pick<OpenAIRequestDeps, 'tools'>,
    text: string,
    originalMessage: any,
): Promise<any[]> {
    // Split text by tool_call tags and process each segment
    const segments = text.split(/(<tool_call>.*?<\/tool_call>)/gms)
    const processedMessages: any[] = []

    let currentContent = ''

    for (let i = 0; i < segments.length; i++) {
        const segment = segments[i]

        if (segment.match(/<tool_call>(.*?)<\/tool_call>/gms)) {
            // This is a tool call segment
            const toolCallMatch = segment.match(/<tool_call>(.*?)<\/tool_call>/s)
            if (toolCallMatch) {
                const call = await deps.tools.decodeToolCall(toolCallMatch[1])
                if (call) {
                    // Create assistant message with accumulated content and this tool call
                    processedMessages.push({
                        ...originalMessage,
                        role: 'assistant',
                        content: currentContent,
                        tool_calls: [{
                            id: call.call.id,
                            type: 'function',
                            function: {
                                name: call.call.name,
                                arguments: call.call.arg
                            }
                        }]
                    })

                    // Add tool response
                    const textContents: string[] = []
                    for (const m of call.response) {
                        if (m.type === 'text') {
                            textContents.push(m.text)
                        }
                    }

                    processedMessages.push({
                        role: 'tool',
                        content: textContents.join('\n'),
                        tool_call_id: call.call.id,
                        cachePoint: true
                    })

                    // Reset content for next segment
                    currentContent = ''
                }
            }
        } else {
            // This is regular text content - accumulate it
            currentContent += segment
        }
    }

    // If there's remaining content without tool calls, add it as a regular message
    if (currentContent.trim()) {
        processedMessages.push({
            ...originalMessage,
            role: 'assistant',
            content: currentContent
        })
    }

    return processedMessages
}

// 원본: reference/src/ts/process/request/openAI/requests.ts:36-183
export async function convertToOpenAIChats(
    deps: Pick<OpenAIRequestDeps, 'tools'>,
    db: OpenAISettings,
    arg: OpenAIArg,
    aiModel: string,
): Promise<OpenAIChatExtra[]> {
    let formatedChat: OpenAIChatExtra[] = []
    const formated = arg.formated

    for (let i = 0; i < formated.length; i++) {
        const m = formated[i]

        // Check if message contains tool calls
        if (m.content && m.content.includes('<tool_call>')) {
            const processedMessages = await processToolCalls(deps, m.content, m)
            formatedChat.push(...processedMessages)
        }
        else if (m.multimodals && m.multimodals.length > 0 && m.role === 'user') {
            const v: OpenAIChatExtra = safeStructuredClone(m)
            const contents: Contents[] = []
            for (let j = 0; j < m.multimodals.length; j++) {
                contents.push({
                    "type": "image_url",
                    "image_url": {
                        "url": m.multimodals[j].base64,
                        "detail": db.gptVisionQuality
                    }
                })
            }
            contents.push({
                "type": "text",
                "text": m.content
            })
            v.content = contents
            formatedChat.push(v)
        }
        else {
            formatedChat.push(m)
        }
    }

    const oobaSystemPrompts: string[] = []
    for (let i = 0; i < formatedChat.length; i++) {
        if (formatedChat[i].role !== 'function') {
            const chatName = formatedChat[i].name
            if (!(chatName && chatName.startsWith('example_') && db.newOAIHandle)) {
                formatedChat[i].name = undefined
            }
            const chatMemo = formatedChat[i].memo
            if (db.newOAIHandle && chatMemo && chatMemo.startsWith('NewChat')) {
                formatedChat[i].content = ''
            }
            if (arg.modelInfo.flags.includes(LLMFlags.deepSeekPrefix) && i === formatedChat.length - 1 && formatedChat[i].role === 'assistant') {
                formatedChat[i].prefix = true
            }
            const chatThoughts = formatedChat[i].thoughts
            if (arg.modelInfo.flags.includes(LLMFlags.deepSeekThinkingInput) && i === formatedChat.length - 1 && chatThoughts && chatThoughts.length > 0 && formatedChat[i].role === 'assistant') {
                formatedChat[i].reasoning_content = chatThoughts.join('\n')
            }
            delete formatedChat[i].memo
            delete formatedChat[i].removable
            delete formatedChat[i].attr
            delete formatedChat[i].multimodals
            delete formatedChat[i].thoughts
            delete formatedChat[i].cachePoint
        }
        if (aiModel === 'reverse_proxy' && db.reverseProxyOobaMode && formatedChat[i].role === 'system') {
            const cont = formatedChat[i].content
            if (typeof (cont) === 'string') {
                oobaSystemPrompts.push(cont)
                formatedChat[i].content = ''
            }
        }
    }

    if (oobaSystemPrompts.length > 0) {
        formatedChat.push({
            role: 'system',
            content: oobaSystemPrompts.join('\n')
        })
    }

    if (db.newOAIHandle) {
        formatedChat = formatedChat.filter(m => {
            return m.content !== '' || (m.multimodals && m.multimodals.length > 0) || m.tool_calls || m.role === 'tool'
        })
    }

    return formatedChat
}
