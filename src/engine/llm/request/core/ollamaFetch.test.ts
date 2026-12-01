import { describe, expect, it } from 'vitest'
import {
    createOllamaCloudFetch,
    formatThinkingOutput,
    getOllamaThinkMode,
    normalizeFetchHeaders,
    normalizeOllamaStreamResponse,
} from './ollamaFetch'

describe('ollama 보조 함수 (원본 request.ts:97-203)', () => {
    it('getOllamaThinkMode', () => {
        expect(getOllamaThinkMode('off')).toBe(false)
        expect(getOllamaThinkMode('on')).toBe(true)
        expect(getOllamaThinkMode('low')).toBe('low')
        expect(getOllamaThinkMode('medium')).toBe('medium')
        expect(getOllamaThinkMode('high')).toBe('high')
        expect(getOllamaThinkMode('auto')).toBeUndefined()
    })

    it('formatThinkingOutput', () => {
        expect(formatThinkingOutput('', 'c')).toBe('c')
        expect(formatThinkingOutput('t', 'c')).toBe('<Thoughts>\nt\n</Thoughts>\n\nc')
    })

    it('normalizeFetchHeaders', () => {
        expect(normalizeFetchHeaders(undefined)).toEqual({})
        expect(normalizeFetchHeaders(new Headers({ A: 'b' }))).toEqual({ a: 'b' })
        expect(normalizeFetchHeaders([['x', 'y']])).toEqual({ x: 'y' })
        const plain = { k: 'v' }
        expect(normalizeFetchHeaders(plain)).toBe(plain)
    })

    it('normalizeOllamaStreamResponse: 최상위 객체가 끝날 때마다 줄바꿈을 넣는다(문자열 안의 괄호는 무시)', async () => {
        const body = new ReadableStream<Uint8Array>({
            start(c) {
                const e = new TextEncoder()
                c.enqueue(e.encode('{"a":"}"}{"b":{"c":1'))
                c.enqueue(e.encode('}}{"d":"\\"}"}'))
                c.close()
            },
        })
        const res = normalizeOllamaStreamResponse(new Response(body, { status: 201, headers: { 'x-a': '1' } }))
        expect(res.status).toBe(201)
        expect(res.headers.get('x-a')).toBe('1')
        expect(await res.text()).toBe('{"a":"}"}\n{"b":{"c":1}}\n{"d":"\\"}"}\n')
    })

    it('본문이 없는 응답은 그대로 돌려준다', () => {
        const res = new Response(null, { status: 204 })
        expect(normalizeOllamaStreamResponse(res)).toBe(res)
    })

    it('createOllamaCloudFetch: fetchNative 로 interceptor ollama_sdk 와 함께 보내고 응답을 정리한다', async () => {
        const calls: any[] = []
        const f = createOllamaCloudFetch({
            async fetchNative(url, arg) {
                calls.push({ url, arg })
                return new Response('{"x":1}', { status: 200 })
            },
        })
        const signal = new AbortController().signal
        const res = await f('https://ollama.com/api/chat', { method: 'POST', headers: { a: 'b' }, body: '{}', signal })
        expect(calls[0]).toEqual({
            url: 'https://ollama.com/api/chat',
            arg: { body: '{}', headers: { a: 'b' }, method: 'POST', signal, interceptor: 'ollama_sdk' },
        })
        expect(await res.text()).toBe('{"x":1}\n')

        await f(new URL('https://ollama.com/api/tags'))
        expect(calls[1].arg.method).toBe('GET')
        expect(calls[1].arg.headers).toEqual({})

        await f(new Request('https://ollama.com/api/x', { method: 'POST', body: 'zz', headers: { h: '1' } }))
        expect(calls[2].url).toBe('https://ollama.com/api/x')
        expect(calls[2].arg.method).toBe('POST')
        expect(calls[2].arg.headers).toMatchObject({ h: '1' })
        expect(new TextDecoder().decode(calls[2].arg.body)).toBe('zz')
    })
})
