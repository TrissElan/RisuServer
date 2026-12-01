// Responses API 응답에서 글, 생각, 거절 문구, 함수 호출을 뽑아 낸다.
import type { ResponseFunctionCallItem } from '../../types'
import type { OpenAIArg, OpenAIRequestDeps } from '../types'
import { sanitizeResponsesContinuationItem } from './continuationItems'

// 원본: reference/src/ts/process/request/openAI/responses.ts:374-395
function collectResponsesReasoningText(value: any): string[] {
    if (!value) {
        return []
    }
    if (typeof value === 'string') {
        return [value]
    }
    if (Array.isArray(value)) {
        return value.flatMap((item) => collectResponsesReasoningText(item))
    }
    if (typeof value !== 'object') {
        return []
    }

    const texts: string[] = []
    for (const key of ['text', 'summary_text', 'reasoning_text', 'reasoning', 'summary']) {
        if (typeof value[key] === 'string') {
            texts.push(value[key])
        }
    }
    return texts
}

// 원본: reference/src/ts/process/request/openAI/responses.ts:397-413
function extractResponsesReasoningTexts(item: any): string[] {
    if (item?.type !== 'reasoning') {
        return []
    }

    const texts = [
        ...collectResponsesReasoningText(item.summary),
        ...collectResponsesReasoningText(item.content),
    ]
    for (const key of ['text', 'summary_text', 'reasoning_text', 'reasoning']) {
        if (typeof item[key] === 'string') {
            texts.push(item[key])
        }
    }

    return texts.filter((text) => text.length > 0)
}

// 원본: reference/src/ts/process/request/openAI/responses.ts:415-456
export function extractResponsesText(
    deps: Pick<OpenAIRequestDeps, 'getSettings' | 'extractJSON'>,
    data: any,
    arg: OpenAIArg,
): string {
    const db = deps.getSettings()
    const texts: string[] = []
    const refusals: string[] = []
    const thoughts: string[] = []
    const hasTopLevelOutputText = typeof data?.output_text === 'string'

    if (hasTopLevelOutputText) {
        texts.push(data.output_text)
    }

    for (const item of data?.output ?? []) {
        if (item?.type === 'reasoning') {
            thoughts.push(...extractResponsesReasoningTexts(item))
        }
        if (item?.type !== 'message') {
            continue
        }
        for (const content of item.content ?? []) {
            if (!hasTopLevelOutputText && content?.type === 'output_text' && content.text) {
                texts.push(content.text)
            }
            if (content?.type === 'refusal' && content.refusal) {
                refusals.push(content.refusal)
            }
        }
    }

    if (refusals.length > 0 && texts.length === 0) {
        return refusals.join('\n')
    }

    let result = texts.join('\n')
    if (thoughts.length > 0 && !result.startsWith('<Thoughts>')) {
        result = `<Thoughts>\n\n${thoughts.join('\n\n')}\n\n</Thoughts>\n${result}`
    }
    if (arg.extractJson && (db.jsonSchemaEnabled || arg.schema)) {
        return deps.extractJSON(result, arg.extractJson)
    }

    return result
}

// 원본: reference/src/ts/process/request/openAI/responses.ts:458-463
export function extractResponsesFunctionCalls(data: any): ResponseFunctionCallItem[] {
    return (data?.output ?? [])
        .filter((item: any) => item?.type === 'function_call' && item.name && item.call_id)
        .map((item: any) => sanitizeResponsesContinuationItem(item))
        .filter((item: any): item is ResponseFunctionCallItem => item?.type === 'function_call')
}
