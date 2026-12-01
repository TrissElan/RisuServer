// Responses API 의 함수 호출을 실행하고, 이어 보낼 input 에 호출과 결과를 덧붙인다.
import type { ResponseFunctionCallItem, ResponseItem } from '../../types'
import type { OpenAIArg, OpenAIRequestDeps } from '../types'
import { sanitizeResponsesContinuationItem } from './continuationItems'

// 원본: reference/src/ts/process/request/openAI/responses.ts:465-518
export async function appendResponsesToolOutputs(
    deps: Pick<OpenAIRequestDeps, 'getSettings' | 'tools'>,
    body: any,
    calls: ResponseFunctionCallItem[],
    arg: OpenAIArg,
    assistantText: string,
): Promise<string> {
    const db = deps.getSettings()
    const input = body.input as ResponseItem[]
    for (const item of body.__lastOutput ?? []) {
        const sanitized = sanitizeResponsesContinuationItem(item)
        if (!sanitized) {
            continue
        }
        if (db.simplifiedToolUse && item?.type === 'message') {
            input.push({ ...sanitized, content: [] } as ResponseItem)
        }
        else {
            input.push(sanitized)
        }
    }

    const callCodes: string[] = []
    for (const toolCall of calls) {
        let output = 'Tool call failed with no text response'
        try {
            const parsed = toolCall.arguments ? JSON.parse(toolCall.arguments) : {}
            const tool = arg.tools?.find((t) => t.name === toolCall.name)
            if (!tool) {
                output = 'No tool found with name: ' + toolCall.name
            }
            else {
                const used = (await deps.tools.callTool(tool.name, parsed)).filter((m) => m.type === 'text')
                if (used.length > 0) {
                    output = used[0].text
                    if (arg.rememberToolUsage) {
                        callCodes.push(await deps.tools.encodeToolCall({
                            call: {
                                id: toolCall.call_id,
                                name: toolCall.name,
                                arg: toolCall.arguments
                            },
                            response: used
                        }))
                    }
                }
            }
        }
        catch (error) {
            output = 'Tool call failed with error: ' + error
        }
        input.push({
            type: 'function_call_output',
            call_id: toolCall.call_id,
            output
        })
    }

    return [assistantText && !db.simplifiedToolUse ? assistantText : '', callCodes.join('\n\n')].filter(Boolean).join('\n\n')
}
