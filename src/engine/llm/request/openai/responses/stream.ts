// Responses API 스트리밍 응답(SSE 이벤트)을 글 조각 스트림으로 바꾼다.
import type { ResponseFunctionCallItem, StreamResponseChunk } from '../../types'
import type { OpenAIArg, OpenAIRequestDeps } from '../types'
import { extractResponsesFunctionCalls, extractResponsesText } from './extract'

// 원본: reference/src/ts/process/request/openAI/responses.ts:581-710
export function getResponsesTranStream(
    deps: Pick<OpenAIRequestDeps, 'getSettings' | 'extractJSON'>,
    arg: OpenAIArg,
): TransformStream<Uint8Array, StreamResponseChunk> {
    const db = deps.getSettings()
    const decoder = new TextDecoder()
    let buffer = ''
    let text = ''
    let reasoning = ''
    let error = ''
    const calls: Record<string, ResponseFunctionCallItem> = {}

    const appendReasoning = (incoming?: string) => {
        if (!incoming) {
            return
        }
        if (reasoning.endsWith(incoming)) {
            return
        }
        if (reasoning) {
            reasoning += "\n\n"
        }
        reasoning += incoming
    }

    const emit = (controller: TransformStreamDefaultController<StreamResponseChunk>) => {
        let result = text
        if (reasoning) {
            result = `<Thoughts>\n\n${reasoning}\n\n</Thoughts>\n${result}`
        }
        if (arg.extractJson && (db.jsonSchemaEnabled || arg.schema)) {
            result = deps.extractJSON(result, arg.extractJson)
        }
        const chunk: Record<string, string> = { "0": error || result }
        if (Object.keys(calls).length > 0) {
            chunk["__tool_calls"] = JSON.stringify(calls)
        }
        controller.enqueue(chunk)
    }

    const applyEvent = (event: any) => {
        const type = event?.type
        if (type === 'response.output_text.delta' || type === 'response.refusal.delta') {
            text += event.delta ?? ''
        }
        else if (type === 'response.output_text.done' && event.text && !text.endsWith(event.text)) {
            text = event.text
        }
        else if (type === 'response.reasoning_summary_text.delta' || type === 'response.reasoning_text.delta' || type === 'response.reasoning.delta') {
            appendReasoning(event.delta)
        }
        else if (type === 'response.reasoning_summary_text.done' || type === 'response.reasoning_text.done') {
            if (event.text && !reasoning.endsWith(event.text)) {
                reasoning = event.text
            }
        }
        else if (type === 'response.function_call_arguments.delta') {
            const key = event.call_id ?? event.item_id ?? event.output_index?.toString() ?? '0'
            calls[key] ??= { type: 'function_call', call_id: event.call_id ?? key, name: '', arguments: '' }
            calls[key].arguments += event.delta ?? ''
        }
        else if (type === 'response.output_item.done' && event.item?.type === 'function_call') {
            if (event.item.id) {
                delete calls[event.item.id]
            }
            calls[event.item.call_id] = {
                type: 'function_call',
                call_id: event.item.call_id,
                name: event.item.name,
                arguments: event.item.arguments ?? '',
                status: event.item.status
            }
        }
        else if (type === 'response.failed' || type === 'response.error' || type === 'error') {
            error = JSON.stringify(event.error ?? event)
        }
        else if (type === 'response.completed') {
            const finalText = extractResponsesText(deps, event.response, arg)
            if (finalText) {
                text = finalText
                if (finalText.startsWith('<Thoughts>')) {
                    reasoning = ''
                }
            }
            for (const call of extractResponsesFunctionCalls(event.response)) {
                calls[call.call_id] = call
            }
        }
    }

    const processBufferedEvents = (controller: TransformStreamDefaultController<StreamResponseChunk>, final = false) => {
        const events = buffer.split(/\r?\n\r?\n/)
        buffer = events.pop() ?? ''
        if (final && buffer.trim()) {
            events.push(buffer)
            buffer = ''
        }

        let emitted = false
        for (const rawEvent of events) {
            const dataLines = rawEvent.split(/\r?\n/).filter((line) => line.startsWith('data:')).map((line) => line.replace(/^data:\s?/, ''))
            if (dataLines.length === 0) {
                continue
            }
            const data = dataLines.join('\n')
            if (data === '[DONE]') {
                emit(controller)
                emitted = true
                continue
            }
            try {
                applyEvent(JSON.parse(data))
            }
            catch { }
            emit(controller)
            emitted = true
        }
        return emitted
    }

    return new TransformStream<Uint8Array, StreamResponseChunk>({
        transform(chunk, controller) {
            buffer += decoder.decode(chunk, { stream: true })
            processBufferedEvents(controller)
        },
        flush(controller) {
            buffer += decoder.decode()
            if (!processBufferedEvents(controller, true)) {
                emit(controller)
            }
        }
    })
}
