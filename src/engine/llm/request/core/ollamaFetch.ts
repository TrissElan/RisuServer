import type { HttpClient } from '../../../../ports/http'
import type { OllamaThinkMode } from '../types'

// 원본: reference/src/ts/process/request/request.ts:97-110
export function getOllamaThinkMode(mode: string): OllamaThinkMode | undefined {
    switch (mode) {
        case 'off':
            return false
        case 'on':
            return true
        case 'low':
        case 'medium':
        case 'high':
            return mode
        default:
            return undefined
    }
}

// 원본: reference/src/ts/process/request/request.ts:112-114
export function formatThinkingOutput(thinking: string, content: string): string {
    return thinking ? `<Thoughts>\n${thinking}\n</Thoughts>\n\n${content}` : content
}

// 원본: reference/src/ts/process/request/request.ts:116-127
export function normalizeFetchHeaders(headers?: HeadersInit): { [key: string]: string } {
    if (!headers) {
        return {}
    }
    if (headers instanceof Headers) {
        const entries: [string, string][] = []
        headers.forEach((value, key) => { entries.push([key, value]) })
        return Object.fromEntries(entries)
    }
    if (Array.isArray(headers)) {
        return Object.fromEntries(headers)
    }
    return headers as { [key: string]: string }
}

// 원본: reference/src/ts/process/request/request.ts:146-203
export function normalizeOllamaStreamResponse(response: Response): Response {
    if (!response.body) {
        return response
    }

    const decoder = new TextDecoder()
    const encoder = new TextEncoder()
    let depth = 0
    let inString = false
    let escaped = false

    const stream = response.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
        transform(chunk, controller) {
            let out = ''
            const text = decoder.decode(chunk, { stream: true })

            for (const char of text) {
                out += char

                if (escaped) {
                    escaped = false
                    continue
                }
                if (char === '\\' && inString) {
                    escaped = true
                    continue
                }
                if (char === '"') {
                    inString = !inString
                    continue
                }
                if (inString) {
                    continue
                }
                if (char === '{') {
                    depth++
                    continue
                }
                if (char === '}') {
                    depth = Math.max(0, depth - 1)
                    if (depth === 0) {
                        out += '\n'
                    }
                }
            }

            if (out) {
                controller.enqueue(encoder.encode(out))
            }
        }
    }))

    return new Response(stream, {
        headers: response.headers,
        status: response.status,
        statusText: response.statusText,
    })
}

// 원본: reference/src/ts/process/request/request.ts:129-144 (원본은 fetchNative 를 직접 불렀다)
export function createOllamaCloudFetch(http: Pick<HttpClient, 'fetchNative'>) {
    return async function ollamaCloudFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
        const url = input instanceof Request ? input.url : input.toString()
        const method = (init.method ?? (input instanceof Request ? input.method : 'GET')) as 'POST' | 'GET' | 'PUT' | 'DELETE'
        const headers = normalizeFetchHeaders(init.headers ?? (input instanceof Request ? input.headers : undefined))
        const body = init.body ?? (input instanceof Request ? await input.arrayBuffer() : undefined)

        const response = await http.fetchNative(url, {
            body: body as string | Uint8Array | ArrayBuffer | undefined,
            headers,
            method,
            signal: init.signal as AbortSignal,
            interceptor: 'ollama_sdk',
        })

        return normalizeOllamaStreamResponse(response)
    }
}
