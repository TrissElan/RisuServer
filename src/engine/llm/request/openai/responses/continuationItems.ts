// Responses API 요청 본문에서 이어 보내는 항목(함수 호출, 메시지)을 서버로 보낼 모양으로 정리한다.
import type { ResponseItem } from '../../types'

// 원본: reference/src/ts/process/request/openAI/responses.ts:17-25
export function responseTextContentToString(content: any): string {
    if (typeof content === 'string') {
        return content
    }
    if (Array.isArray(content)) {
        return content.map((c) => c?.text ?? '').join('\n')
    }
    return ''
}

// 원본: reference/src/ts/process/request/openAI/responses.ts:258-289
export function sanitizeResponsesContinuationItem(item: any): ResponseItem | null {
    if (item?.type === 'function_call' && item.call_id && item.name) {
        return {
            type: 'function_call',
            call_id: item.call_id,
            name: item.name,
            arguments: item.arguments ?? '',
            status: item.status ?? 'completed'
        }
    }

    if (item?.type === 'message') {
        const content = (item.content ?? []).flatMap((contentItem: any) => {
            if (contentItem?.type === 'output_text') {
                return [{ type: 'output_text', text: contentItem.text ?? '', annotations: contentItem.annotations ?? [] }]
            }
            if (contentItem?.type === 'refusal') {
                return [{ type: 'refusal', refusal: contentItem.refusal ?? '' }]
            }
            return []
        })

        return {
            type: 'message',
            role: item.role ?? 'assistant',
            status: item.status ?? 'completed',
            content
        }
    }

    return null
}

// 원본: reference/src/ts/process/request/openAI/responses.ts:291-296
function cloneResponsesBodyForRequest<T>(value: T): T {
    if (typeof structuredClone === 'function') {
        return structuredClone(value)
    }
    return JSON.parse(JSON.stringify(value))
}

// 원본: reference/src/ts/process/request/openAI/responses.ts:298-318
export function toExternalResponsesBody(body: Record<string, any>): Record<string, any> {
    const { __lastOutput: _internalLastOutput, ...externalBody } = body
    const requestBody = cloneResponsesBodyForRequest(externalBody)
    if (requestBody.store === false && Array.isArray(requestBody.input)) {
        requestBody.input = requestBody.input.flatMap((item: any) => {
            const sanitized = sanitizeResponsesContinuationItem(item)
            if (sanitized) {
                return [sanitized]
            }
            if (item?.type === 'reasoning') {
                return []
            }
            if (item && typeof item === 'object') {
                const { id: _serverItemId, ...clientItem } = item
                return [clientItem]
            }
            return [item]
        })
    }
    return requestBody
}
