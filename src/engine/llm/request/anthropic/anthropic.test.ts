// 기대값은 원본 reference/src/ts/process/request/anthropic.ts 를 읽어 구한 것이다.
import { describe, expect, it } from 'vitest'
import { LLMFlags, LLMFormat } from '../../../../domain/llm'
import { requestClaudeBedrock } from './bedrock'
import { createAnthropicRequests, createClaudeObserver } from './index'
import { globalOk, jsonResponse, makeArg, makeDb, makeDeps, makeModel, readAll, sseResponse } from './anthropic.testkit'

const okText = (text: string) => globalOk({ content: [{ type: 'text', text }] })
const claude = (t: ReturnType<typeof makeDeps>) => createAnthropicRequests(t.deps).requestClaude

describe('Anthropic 일반 요청', () => {
    it('주소·머리·본문이 원본과 같다 (anthropic.ts:72-98, 352-362, 564-571, 1061-1068)', async () => {
        const t = makeDeps({ globalResponses: [okText('hi')] })
        const res = await claude(t)(makeArg(makeModel()))
        expect(res).toEqual({ type: 'success', result: 'hi' })
        expect(t.globals).toHaveLength(1)
        const g = t.globals[0]
        expect(g.url).toBe('https://api.anthropic.com/v1/messages')
        expect(g.arg.method).toBe('POST')
        expect(g.arg.interceptor).toBe('anthropic_http')
        expect(g.arg.headers).toEqual({
            'Content-Type': 'application/json',
            'x-api-key': 'DBKEY',
            'anthropic-version': '2023-06-01',
            'accept': 'application/json',
        })
        expect(g.arg.body).toEqual({
            model: 'claude-test-internal',
            messages: [{ role: 'user', content: [{ type: 'text', text: 'hello' }] }],
            system: 'SYS',
            max_tokens: 100,
            stream: false,
            temperature: 0.8,
        })
    })

    it('arg.key 가 db 키보다 먼저 쓰이고 customURL 이 주소가 된다 (anthropic.ts:78-79)', async () => {
        const t = makeDeps({ globalResponses: [okText('x')] })
        await claude(t)(makeArg(makeModel(), { key: 'ARGKEY', customURL: 'https://c.example/m' }))
        expect(t.globals[0].url).toBe('https://c.example/m')
        expect(t.globals[0].arg.headers!['x-api-key']).toBe('ARGKEY')
    })

    it('같은 역할은 \\n\\n 으로 이어 붙이고, 처음 아닌 system 은 "System: " 을 붙여 user 로 넣는다 (anthropic.ts:101-246)', async () => {
        const t = makeDeps({ globalResponses: [okText('x')] })
        await claude(t)(makeArg(makeModel(), {
            formated: [
                { role: 'system', content: 'S1' },
                { role: 'system', content: 'S2' },
                { role: 'user', content: 'a' },
                { role: 'user', content: 'b' },
                { role: 'assistant', content: 'c' },
                { role: 'system', content: 'mid' },
                { role: 'function', content: 'ignored' },
            ],
        }))
        const body: any = t.globals[0].arg.body
        expect(body.system).toBe('S1\n\nS2')
        expect(body.messages).toEqual([
            { role: 'user', content: [{ type: 'text', text: 'a\n\nb' }] },
            { role: 'assistant', content: [{ type: 'text', text: 'c' }] },
            { role: 'user', content: [{ type: 'text', text: 'System: mid' }] },
        ])
    })

    it('입력이 없으면 실패한다 (anthropic.ts:247-252)', async () => {
        const t = makeDeps()
        const res = await claude(t)(makeArg(makeModel(), { formated: [] }))
        expect(res).toEqual({ type: 'fail', result: 'No input' })
        expect(t.globals).toHaveLength(0)
    })

    it('system 만 있으면 Start 를 넣고 system 을 뺀다 (anthropic.ts:253-262, 396-398)', async () => {
        const t = makeDeps({ globalResponses: [okText('x')] })
        await claude(t)(makeArg(makeModel(), { formated: [{ role: 'system', content: 'only' }] }))
        const body: any = t.globals[0].arg.body
        expect(body.messages).toEqual([{ role: 'user', content: [{ type: 'text', text: 'Start' }] }])
        expect('system' in body).toBe(false)
    })

    it('첫 메시지가 assistant 이면 앞에 Start 를 넣는다 (anthropic.ts:263-271)', async () => {
        const t = makeDeps({ globalResponses: [okText('x')] })
        await claude(t)(makeArg(makeModel(), { formated: [{ role: 'assistant', content: 'a' }, { role: 'user', content: 'u' }] }))
        const body: any = t.globals[0].arg.body
        expect(body.messages.map((m: any) => m.role)).toEqual(['user', 'assistant', 'user'])
        expect(body.messages[0].content).toEqual([{ type: 'text', text: 'Start' }])
        expect('system' in body).toBe(false)
    })

    it('이미지는 글 앞에 base64 블록으로 들어간다 (anthropic.ts:164-193)', async () => {
        const t = makeDeps({ globalResponses: [okText('x')] })
        await claude(t)(makeArg(makeModel(), {
            formated: [{ role: 'user', content: 'look', multimodals: [{ type: 'image', base64: 'data:image/png;base64,AAAA' }] }],
        }))
        const body: any = t.globals[0].arg.body
        expect(body.messages[0].content).toEqual([
            { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } },
            { type: 'text', text: 'look' },
        ])
    })

    it('같은 역할에 이미지가 붙으면 글 블록을 만들고 이미지를 맨 앞에 넣는다 (anthropic.ts:106-146)', async () => {
        const t = makeDeps({ globalResponses: [okText('x')] })
        await claude(t)(makeArg(makeModel(), {
            formated: [
                { role: 'user', content: 'one' },
                { role: 'user', content: 'two', multimodals: [{ type: 'image', base64: 'data:image/jpeg;base64,BBBB' }] },
            ],
        }))
        const body: any = t.globals[0].arg.body
        expect(body.messages).toEqual([{
            role: 'user',
            content: [
                { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'BBBB' } },
                { type: 'text', text: 'one\n\ntwo' },
            ],
        }])
    })

    it('cachePoint 는 마지막 블록에 ephemeral 을 붙이고, 1시간 캐시면 ttl 과 베타 머리를 더한다 (anthropic.ts:147-160, 194-206, 604-610)', async () => {
        const t = makeDeps({ globalResponses: [okText('x')] })
        await claude(t)(makeArg(makeModel(), { formated: [{ role: 'user', content: 'a', cachePoint: true }] }))
        expect((t.globals[0].arg.body as any).messages[0].content[0].cache_control).toEqual({ type: 'ephemeral' })
        expect(t.globals[0].arg.headers!['anthropic-beta']).toBeUndefined()

        const t2 = makeDeps({ db: makeDb({ claude1HourCaching: true }), globalResponses: [okText('x')] })
        await claude(t2)(makeArg(makeModel(), {
            formated: [{ role: 'user', content: 'a' }, { role: 'user', content: 'b', cachePoint: true }],
        }))
        expect((t2.globals[0].arg.body as any).messages[0].content[0]).toEqual({
            type: 'text', text: 'a\n\nb', cache_control: { type: 'ephemeral', ttl: '1h' },
        })
        expect(t2.globals[0].arg.headers!['anthropic-beta']).toBe('extended-cache-ttl-2025-04-11')
    })

    it('max_tokens 가 8192 를 넘으면 output-128k 베타 머리를 붙이고, 사용자 지정 anthropic-beta 가 있으면 붙이지 않는다 (anthropic.ts:401-404, 597-610)', async () => {
        const t = makeDeps({ globalResponses: [okText('x')] })
        await claude(t)(makeArg(makeModel(), { maxTokens: 9000 }))
        expect(t.globals[0].arg.headers!['anthropic-beta']).toBe('output-128k-2025-02-19')

        const t2 = makeDeps({
            db: makeDb({ applyAdditionalParamsToAll: true, additionalParams: [['header::Anthropic-Beta', 'mine']] }),
            globalResponses: [okText('x')],
        })
        await claude(t2)(makeArg(makeModel(), { maxTokens: 9000 }))
        expect(t2.globals[0].arg.headers!['Anthropic-Beta']).toBe('mine')
        expect(t2.globals[0].arg.headers!['anthropic-beta']).toBeUndefined()
    })

    it('추가 매개변수가 본문과 머리에 적용된다 (anthropic.ts:593-595)', async () => {
        const t = makeDeps({
            db: makeDb({ applyAdditionalParamsToAll: true, additionalParams: [['top_k', '5'], ['header::X-Foo', 'bar']] }),
            globalResponses: [okText('x')],
        })
        await claude(t)(makeArg(makeModel()))
        expect((t.globals[0].arg.body as any).top_k).toBe(5)
        expect(t.globals[0].arg.headers!['X-Foo']).toBe('bar')
    })

    it('usePlainFetch 면 direct-browser-access 머리를 붙인다 (anthropic.ts:578-580)', async () => {
        const t = makeDeps({ db: makeDb({ usePlainFetch: true }), globalResponses: [okText('x')] })
        await claude(t)(makeArg(makeModel()))
        expect(t.globals[0].arg.headers!['anthropic-dangerous-direct-browser-access']).toBe('true')
    })

    it('ollama-cloud 는 x-api-key 대신 Bearer 를 쓴다 (anthropic.ts:573-576)', async () => {
        const t = makeDeps({ globalResponses: [okText('x')] })
        await claude(t)(makeArg(makeModel(), { aiModel: 'ollama-cloud', key: 'K' }))
        expect(t.globals[0].arg.headers!['Authorization']).toBe('Bearer K')
        expect('x-api-key' in t.globals[0].arg.headers!).toBe(false)
    })

    it('도구 목록은 name, description, input_schema 로 들어간다 (anthropic.ts:582-591)', async () => {
        const t = makeDeps({ globalResponses: [okText('x')] })
        await claude(t)(makeArg(makeModel(), {
            tools: [{ name: 'n', description: 'd', inputSchema: { type: 'object', properties: { a: { type: 'string' } } } }],
        }))
        expect((t.globals[0].arg.body as any).tools).toEqual([
            { name: 'n', description: 'd', input_schema: { type: 'object', properties: { a: { type: 'string' } } } },
        ])
    })

    it('previewBody 는 요청을 보내지 않고 url, body, headers 를 돌려준다 (anthropic.ts:612-621)', async () => {
        const t = makeDeps()
        const res = await claude(t)(makeArg(makeModel(), { previewBody: true }))
        expect(t.globals).toHaveLength(0)
        expect(res.type).toBe('success')
        const parsed = JSON.parse(res.result as string)
        expect(parsed.url).toBe('https://api.anthropic.com/v1/messages')
        expect(parsed.headers['x-api-key']).toBe('DBKEY')
        expect(parsed.body.model).toBe('claude-test-internal')
    })

    it('claudeRetrivalCaching 이면 관찰자에 url, body, headers 를 넘긴다 (anthropic.ts:896-902)', async () => {
        const t = makeDeps({ db: makeDb({ claudeRetrivalCaching: true }), globalResponses: [okText('x')] })
        await claude(t)(makeArg(makeModel()))
        expect(t.observed).toHaveLength(1)
        expect(t.observed[0].url).toBe('https://api.anthropic.com/v1/messages')
        expect(t.observed[0].body.model).toBe('claude-test-internal')
    })
})

describe('역프록시', () => {
    const proxyArg = (over: Record<string, any> = {}) => makeArg(makeModel(), { aiModel: 'reverse_proxy', ...over })

    it('키는 proxyKey, 메시지 내용은 글 문자열이다 (anthropic.ts:79, 340-349)', async () => {
        const t = makeDeps({ globalResponses: [okText('x')] })
        await claude(t)(proxyArg({ customURL: 'https://p.example/v1/messages' }))
        expect(t.globals[0].arg.headers!['x-api-key']).toBe('PROXYKEY')
        expect((t.globals[0].arg.body as any).messages).toEqual([{ role: 'user', content: 'hello' }])
    })

    it('첫 블록이 이미지면 그 메시지는 null 로 나간다 (anthropic.ts:341-348 의 map 이 undefined 를 돌려줌)', async () => {
        const t = makeDeps({ globalResponses: [okText('x')] })
        await claude(t)(proxyArg({
            customURL: 'https://p.example/v1/messages',
            formated: [{ role: 'user', content: 'look', multimodals: [{ type: 'image', base64: 'data:image/png;base64,AA' }] }],
        }))
        expect(JSON.parse(JSON.stringify(t.globals[0].arg.body)).messages).toEqual([null])
    })

    it.each([
        ['https://p.example/v1', 'https://p.example/v1/messages'],
        ['https://p.example/v1/', 'https://p.example/v1/messages'],
        ['https://p.example/x/messages', 'https://p.example/x/messages'],
        ['https://p.example/x/messages/', 'https://p.example/x/messages/'],
        ['https://p.example/', 'https://p.example/v1/messages'],
        ['https://p.example', 'https://p.example/v1/messages'],
    ])('주소 자동 보충 %s (anthropic.ts:81-96)', async (input, expected) => {
        const t = makeDeps({ globalResponses: [okText('x')] })
        await claude(t)(proxyArg({ customURL: input }))
        expect(t.globals[0].url).toBe(expected)
    })

    it('autofillRequestUrl 이 꺼져 있으면 주소를 그대로 쓴다', async () => {
        const t = makeDeps({ db: makeDb({ autofillRequestUrl: false }), globalResponses: [okText('x')] })
        await claude(t)(proxyArg({ customURL: 'https://p.example' }))
        expect(t.globals[0].url).toBe('https://p.example')
    })
})

describe('생각(thinking) 설정', () => {
    const run = async (model: ReturnType<typeof makeModel>, db: any = {}, over: Record<string, any> = {}) => {
        const t = makeDeps({ db: makeDb(db), globalResponses: [okText('x')] })
        await claude(t)(makeArg(model, over))
        return t.globals[0].arg.body as any
    }

    it('off: 기본으로 켜진 모델은 disabled, 아니면 지운다 (anthropic.ts:367-374)', async () => {
        const on = makeModel({ flags: [LLMFlags.claudeThinkingOnByDefault], parameters: ['thinking_tokens'] })
        expect((await run(on, { thinkingType: 'off', thinkingTokens: 500 })).thinking).toEqual({ type: 'disabled' })
        const plain = makeModel({ parameters: ['thinking_tokens'] })
        expect('thinking' in await run(plain, { thinkingType: 'off', thinkingTokens: 500 })).toBe(false)
    })

    it('adaptive: summarized 와 effort 를 넣고, xhigh 는 지원하지 않으면 high (anthropic.ts:375-384)', async () => {
        const m = makeModel({ flags: [LLMFlags.claudeAdaptiveThinking] })
        const b = await run(m, { thinkingType: 'adaptive', adaptiveThinkingEffort: 'low' })
        expect(b.thinking).toEqual({ type: 'adaptive', display: 'summarized' })
        expect(b.output_config).toEqual({ effort: 'low' })
        expect((await run(m, { thinkingType: 'adaptive', adaptiveThinkingEffort: 'xhigh' })).output_config).toEqual({ effort: 'high' })
        const x = makeModel({ flags: [LLMFlags.claudeAdaptiveThinking, LLMFlags.claudeXHighEffort] })
        expect((await run(x, { thinkingType: 'adaptive', adaptiveThinkingEffort: 'xhigh' })).output_config).toEqual({ effort: 'xhigh' })
    })

    it('budget: 0 보다 크면 enabled 와 summarized, 0 이면 지운다 (anthropic.ts:385-391)', async () => {
        const m = makeModel({ parameters: ['thinking_tokens'] })
        const b = await run(m, { thinkingType: 'budget', thinkingTokens: 2000 })
        expect(b.thinking).toEqual({ budget_tokens: 2000, type: 'enabled', display: 'summarized' })
        expect('thinking' in await run(m, { thinkingType: 'budget', thinkingTokens: 0 })).toBe(false)
    })
})

describe('일반 응답 해석', () => {
    it('생각 블록은 <Thoughts> 로 감싼다 (anthropic.ts:1176-1205)', async () => {
        const t = makeDeps({
            globalResponses: [globalOk({ content: [
                { type: 'thinking', thinking: 'a' },
                { type: 'redacted_thinking' },
                { type: 'text', text: 'T' },
                { type: 'thinking', thinking: 'z' },
            ] })],
        })
        const res = await claude(t)(makeArg(makeModel()))
        expect(res).toEqual({
            type: 'success',
            result: '<Thoughts>\na\n{{redacted_thinking}}\n</Thoughts>\n\nT<Thoughts>\nz</Thoughts>\n\n',
        })
    })

    it('HTTP 실패는 data 를 문자열로 돌려주고 overload 면 failByServerError 가 참이다 (anthropic.ts:1070-1077)', async () => {
        const t = makeDeps({ globalResponses: [{ ok: false, data: { error: 'Overloaded' }, headers: {}, status: 529 }] })
        expect(await claude(t)(makeArg(makeModel()))).toEqual({
            type: 'fail', result: '{"error":"Overloaded"}', failByServerError: true,
        })
        const t2 = makeDeps({ globalResponses: [{ ok: false, data: 'bad', headers: {}, status: 400 }] })
        expect(await claude(t2)(makeArg(makeModel()))).toEqual({
            type: 'fail', result: '"bad"', failByServerError: false,
        })
    })

    it('data.error 는 error 만 문자열로 돌려준다 (anthropic.ts:1078-1085)', async () => {
        const t = makeDeps({ globalResponses: [globalOk({ error: { message: 'overload now' } })] })
        expect(await claude(t)(makeArg(makeModel()))).toEqual({
            type: 'fail', result: '{"message":"overload now"}', failByServerError: true,
        })
    })

    it('content 가 없거나 비면 data 전체를 문자열로 돌려준다 (anthropic.ts:1086-1092)', async () => {
        const t = makeDeps({ globalResponses: [globalOk({ content: [] }), globalOk({ a: 1 })] })
        expect(await claude(t)(makeArg(makeModel()))).toEqual({ type: 'fail', result: '{"content":[]}' })
        expect(await claude(t)(makeArg(makeModel()))).toEqual({ type: 'fail', result: '{"a":1}' })
    })

    it('extractJson 이고 jsonSchemaEnabled 면 extractJSON 결과를 쓴다 (anthropic.ts:1207-1213)', async () => {
        const t = makeDeps({ db: makeDb({ jsonSchemaEnabled: true, jsonSchema: 'SCHEMA' }), globalResponses: [okText('body')] })
        expect(await claude(t)(makeArg(makeModel(), { extractJson: 'x' }))).toEqual({ type: 'success', result: 'SCHEMA:body' })
    })

    it('도구 호출이 있으면 도구를 부르고 결과를 붙여 다시 요청한다 (anthropic.ts:1096-1175)', async () => {
        const t = makeDeps({
            toolResults: { lookup: [{ type: 'text', text: 'R' }, { type: 'image', data: 'D', mimeType: 'image/png' }, { type: 'audio', data: 'q', mimeType: 'a/b' }] },
            globalResponses: [
                globalOk({ content: [{ type: 'text', text: 'pre' }, { type: 'tool_use', id: 'u1', name: 'lookup', input: { q: 1 } }] }),
                okText('final'),
            ],
        })
        const arg = makeArg(makeModel(), { rememberToolUsage: true })
        const res = await claude(t)(arg)
        expect(res).toEqual({ type: 'success', result: '<tool_call>u1lookup</tool_call>\n\nfinal' })
        expect(t.toolCalls).toEqual([{ name: 'lookup', args: { q: 1 } }])
        expect(t.globals).toHaveLength(2)
        // 두 번째 요청의 messages 는 첫 요청과 같은 배열을 이어 쓴 것이다
        const second: any = t.globals[1].arg.body
        expect(second.stream).toBe(false)
        expect(second.messages).toEqual([
            { role: 'user', content: [{ type: 'text', text: 'hello' }] },
            { role: 'assistant', content: [{ type: 'text', text: 'pre' }, { type: 'tool_use', id: 'u1', name: 'lookup', input: { q: 1 } }] },
            { role: 'user', content: [{
                type: 'tool_result', tool_use_id: 'u1', content: [
                    { type: 'text', text: 'R' },
                    { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'D' } },
                    { type: 'text', text: 'Unsupported tool response type: audio' },
                ],
            }] },
        ])
    })

    it('rememberToolUsage 가 없으면 도구 호출 표시를 결과에 붙이지 않는다', async () => {
        const t = makeDeps({
            globalResponses: [globalOk({ content: [{ type: 'tool_use', id: 'u1', name: 'lookup', input: {} }] }), okText('final')],
        })
        expect(await claude(t)(makeArg(makeModel()))).toEqual({ type: 'success', result: 'final' })
    })
})

describe('글 속 도구 호출 표시 되살리기 (anthropic.ts:273-336)', () => {
    it('<tool_call> 을 assistant 의 tool_use 와 user 의 tool_result 로 풀고 표시는 지운다', async () => {
        const t = makeDeps({
            decoded: { X: { call: { id: 'c1', name: 'nm', arg: { k: 1 } }, response: [{ type: 'text', text: 'ok' }] } },
            globalResponses: [okText('x')],
        })
        await claude(t)(makeArg(makeModel(), {
            formated: [{ role: 'user', content: 'before<tool_call>X</tool_call>after' }],
        }))
        const body: any = t.globals[0].arg.body
        expect(body.messages).toEqual([
            { role: 'assistant', content: [{ type: 'tool_use', id: 'c1', name: 'nm', input: { k: 1 } }] },
            { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'c1', content: [{ type: 'text', text: 'ok' }] }] },
            { role: 'user', content: [{ type: 'text', text: 'beforeafter' }] },
        ])
    })

    it('풀리지 않는 표시도 글에서는 지운다', async () => {
        const t = makeDeps({ globalResponses: [okText('x')] })
        await claude(t)(makeArg(makeModel(), { formated: [{ role: 'user', content: 'a<tool_call>none</tool_call>b' }] }))
        expect((t.globals[0].arg.body as any).messages).toEqual([{ role: 'user', content: [{ type: 'text', text: 'ab' }] }])
    })
})

describe('스트리밍', () => {
    const delta = (type: string, key: string, v: string) => ({ type: 'content_block_delta', delta: { type, [key]: v } })

    it('fetchNative 로 보내고 글 조각을 누적해 돌려준다 (anthropic.ts:909-1057)', async () => {
        const t = makeDeps({ nativeResponses: [sseResponse([delta('text_delta', 'text', 'Hel'), delta('text_delta', 'text', 'lo')])] })
        const res = await claude(t)(makeArg(makeModel(), { useStreaming: true, chatId: 'c' }))
        expect(res.type).toBe('streaming')
        const n = t.natives[0]
        expect(n.url).toBe('https://api.anthropic.com/v1/messages')
        expect(n.arg.method).toBe('POST')
        expect(n.arg.interceptor).toBe('anthropic_streaming')
        expect(n.arg.chatId).toBe('c')
        expect(JSON.parse(n.arg.body as string).stream).toBe(true)
        const chunks = await readAll(res.result as ReadableStream<any>)
        expect(chunks[chunks.length - 1]).toEqual({ '0': 'Hello' })
    })

    it('생각 조각은 <Thoughts> 로 감싼다 (anthropic.ts:940-962, 1042-1047)', async () => {
        const t = makeDeps({ nativeResponses: [sseResponse([
            delta('thinking_delta', 'thinking', 'hm'),
            delta('text_delta', 'text', 'A'),
            delta('thinking_delta', 'thinking', 'x'),
        ])] })
        const res = await claude(t)(makeArg(makeModel(), { useStreaming: true }))
        const chunks = await readAll(res.result as ReadableStream<any>)
        expect(chunks[chunks.length - 1]).toEqual({ '0': '<Thoughts>\nhm</Thoughts>\n\nA<Thoughts>\nx</Thoughts>\n\n' })
    })

    it('error 이벤트는 Error: 글을 덧붙인다 (anthropic.ts:965-977)', async () => {
        const t = makeDeps({ nativeResponses: [sseResponse([delta('text_delta', 'text', 'A'), { type: 'error', error: { message: 'boom' } }])] })
        const res = await claude(t)(makeArg(makeModel(), { useStreaming: true }))
        const chunks = await readAll(res.result as ReadableStream<any>)
        expect(chunks[chunks.length - 1]).toEqual({ '0': 'AError:boom' })
    })

    it('overload 오류는 원본에서 ReferenceError 로 삼켜져 글에 아무것도 더하지 않는다 (anthropic.ts:967, 1061)', async () => {
        const t = makeDeps({ db: makeDb({ antiServerOverloads: true }), nativeResponses: [sseResponse([delta('text_delta', 'text', 'A'), { type: 'error', error: { message: 'Overloaded' } }])] })
        const res = await claude(t)(makeArg(makeModel(), { useStreaming: true }))
        const chunks = await readAll(res.result as ReadableStream<any>)
        expect(chunks[chunks.length - 1]).toEqual({ '0': 'A' })
        expect(t.natives).toHaveLength(1)
    })

    it('200 이 아니면 본문 글로 실패한다 (anthropic.ts:920-925)', async () => {
        const t = makeDeps({ nativeResponses: [new Response('nope', { status: 500 })] })
        expect(await claude(t)(makeArg(makeModel(), { useStreaming: true }))).toEqual({ type: 'fail', result: 'nope' })
    })
})

describe('AWS Bedrock', () => {
    const bedrockModel = (internalID: string) => makeModel({ internalID, format: LLMFormat.AWSBedrockClaude, parameters: ['temperature', 'top_k', 'top_p', 'thinking_tokens'] })

    it('us 모델은 us. 를 붙이고 서명한 머리와 stream 을 뺀 본문을 보낸다 (anthropic.ts:406-499)', async () => {
        const t = makeDeps({ now: Date.UTC(2023, 10, 14, 22, 13, 20), globalResponses: [okText('hi')] })
        const res = await claude(t)(makeArg(bedrockModel('anthropic.claude-3-5-sonnet-20240620-v1:0'), { key: 'AKID:SECRET:us-east-1', chatId: 'c' }))
        expect(res).toEqual({ type: 'success', result: 'hi' })
        const g = t.globals[0]
        expect(g.url).toBe('https://bedrock-runtime.us-east-1.amazonaws.com/model/us.anthropic.claude-3-5-sonnet-20240620-v1:0/invoke')
        expect(g.arg.method).toBe('POST')
        expect(g.arg.plainFetchForce).toBe(true)
        expect(g.arg.interceptor).toBe('anthropic_bedrock')
        expect(g.arg.chatId).toBe('c')
        const body: any = g.arg.body
        expect(body.anthropic_version).toBe('bedrock-2023-05-31')
        expect('model' in body).toBe(false)
        expect('stream' in body).toBe(false)
        expect(body.system).toBe('SYS')
        const h = g.arg.headers!
        expect(h['Host']).toBe('bedrock-runtime.us-east-1.amazonaws.com')
        expect(h['Content-Type']).toBe('application/json')
        expect(h['accept']).toBe('application/json')
        expect(h['x-amz-date']).toBe('20231114T221320Z')
        expect(h['authorization'] ?? h['Authorization']).toMatch(/^AWS4-HMAC-SHA256 Credential=AKID\/20231114\/us-east-1\/bedrock\/aws4_request, SignedHeaders=[a-z0-9;-]+, Signature=[0-9a-f]{64}$/)
    })

    // 고정 시각·고정 키의 본문과 서명 값. 기대값 B, A 는 원본(reference/src/ts/process/request/anthropic.ts:406-561)을 실행해 얻은 것이다
    // (parity/llmAnthropic.test.ts 의 같은 이름 시험이 같은 값을 원본·이 프로젝트 양쪽에 대해 단언한다).
    it('고정 시각·고정 키로 서명한 본문과 Authorization 이 원본이 만든 고정 값과 같다 (anthropic.ts:406-499)', async () => {
        const B = '{"messages":[{"role":"user","content":[{"type":"text","text":"Hello there."}]},{"role":"assistant","content":[{"type":"text","text":"Hi! How can I help?"}]},{"role":"user","content":[{"type":"text","text":"Tell me a story."}]}],"system":"You are a helpful roleplay partner.","max_tokens":500,"temperature":0.8,"top_k":0,"top_p":1,"anthropic_version":"bedrock-2023-05-31"}'
        const A = 'AWS4-HMAC-SHA256 Credential=AKID/20231114/us-east-1/bedrock/aws4_request, SignedHeaders=accept;content-type;host;x-amz-content-sha256;x-amz-date, Signature=2b8e07ba6d4f5456605353f02cb9c68461511b445c68e235a01d38d4365cb17a'
        const t = makeDeps({ now: Date.UTC(2023, 10, 14, 22, 13, 20) })
        const model = bedrockModel('anthropic.claude-3-5-sonnet-20240620-v1:0')
        const res = await requestClaudeBedrock(t.deps, makeArg(model, { key: 'AKID:SECRET:us-east-1', previewBody: true }), JSON.parse(B), 'AKID:SECRET:us-east-1', [])
        const preview = JSON.parse(res.result as string)
        expect(JSON.stringify(preview.body)).toBe(B)
        expect(preview.headers.authorization).toBe(A)
    })

    it.each([
        ['anthropic.claude-sonnet-4-5-20250929-v1:0', 'global.'],
        ['anthropic.claude-opus-4-1-20250805-v1:0', 'us.'],
        ['anthropic.claude-sonnet-4-5-v1:0', 'global.'],
        ['anthropic.claude-sonnet-4-0-v1:0', 'us.'],
        ['anthropic.claude-opus-5-0-v1:0', 'global.'],
        ['anthropic.claude-weird', 'us.'],
    ])('global/us 선택 %s (anthropic.ts:422-438)', async (id, prefix) => {
        const t = makeDeps({ globalResponses: [okText('x')] })
        await claude(t)(makeArg(bedrockModel(id), { key: 'A:B:eu-west-1' }))
        expect(t.globals[0].url).toBe(`https://bedrock-runtime.eu-west-1.amazonaws.com/model/${prefix}${id}/invoke`)
    })

    it('생각이 켜지면 temperature 를 1 로 하고 top_k, top_p 를 뺀다 (anthropic.ts:446-450)', async () => {
        const t = makeDeps({ db: makeDb({ thinkingTokens: 1000, top_k: 40 }), globalResponses: [okText('x')] })
        await claude(t)(makeArg(bedrockModel('anthropic.claude-3-7-sonnet-20250219-v1:0'), { key: 'A:B:r', previewBody: true }))
        const t2 = makeDeps({ db: makeDb({ thinkingTokens: 1000, top_k: 40 }) })
        const res = await claude(t2)(makeArg(bedrockModel('anthropic.claude-3-7-sonnet-20250219-v1:0'), { key: 'A:B:r', previewBody: true }))
        const body = JSON.parse(res.result as string).body
        expect(body.thinking).toEqual({ budget_tokens: 1000, type: 'enabled', display: 'summarized' })
        expect(body.temperature).toBe(1)
        expect('top_k' in body).toBe(false)
        expect('top_p' in body).toBe(false)
    })

    it('키 형식이 틀리면 던진다 (anthropic.ts:407-414)', async () => {
        const t = makeDeps()
        await expect(claude(t)(makeArg(bedrockModel('anthropic.claude-3-5-sonnet-20240620-v1:0'), { key: 'A:B' }))).rejects.toThrow('The key assigned to this request is invalid.')
    })

    it('역프록시일 때는 Bedrock 이 아니라 일반 경로를 탄다 (anthropic.ts:406)', async () => {
        const t = makeDeps({ globalResponses: [okText('x')] })
        await claude(t)(makeArg(bedrockModel('x'), { aiModel: 'reverse_proxy', customURL: 'https://p.example/v1/messages' }))
        expect(t.globals[0].url).toBe('https://p.example/v1/messages')
    })

    it('응답 실패 처리 (anthropic.ts:501-519)', async () => {
        const t = makeDeps({ globalResponses: [
            { ok: false, data: 'e', headers: {}, status: 400 },
            globalOk({ error: { m: 1 } }),
            globalOk({ content: [] }),
        ] })
        const arg = () => makeArg(bedrockModel('anthropic.claude-3-5-sonnet-20240620-v1:0'), { key: 'A:B:r' })
        expect(await claude(t)(arg())).toEqual({ type: 'fail', result: '"e"' })
        expect(await claude(t)(arg())).toEqual({ type: 'fail', result: '{"m":1}' })
        expect(await claude(t)(arg())).toEqual({ type: 'fail', result: '{"content":[]}' })
    })
})

describe('배치', () => {
    const batchDb = () => makeDb({ claudeBatching: true })
    const jsonl = (...rows: any[]) => new Response(rows.map((r) => JSON.stringify(r)).join('\n') + '\n')

    it('올리고, 상태를 확인하고, 결과를 스트림 하나로 돌려준다 (anthropic.ts:623-893)', async () => {
        const t = makeDeps({
            db: batchDb(),
            uuids: ['cid'],
            nativeResponses: [
                jsonResponse({ id: 'b1' }),
                jsonResponse({ processing_status: 'in_progress' }),
                jsonResponse({ processing_status: 'ended' }),
                jsonl({ result: { type: 'succeeded', message: { content: [{ type: 'text', text: 'done' }] } } }),
            ],
        })
        const res = await claude(t)(makeArg(makeModel(), { useStreaming: true, chatId: 'c' }))
        expect(res.type).toBe('streaming')
        const chunks = await readAll(res.result as ReadableStream<any>)
        expect(chunks).toEqual([{ '0': 'done' }])
        expect(t.natives.map((n) => [n.arg.method, n.url, n.arg.interceptor])).toEqual([
            ['POST', 'https://api.anthropic.com/v1/messages/batches', 'anthropic_batching'],
            ['GET', 'https://api.anthropic.com/v1/messages/batches/b1', 'anthropic_batching_status'],
            ['GET', 'https://api.anthropic.com/v1/messages/batches/b1', 'anthropic_batching_status'],
            ['GET', 'https://api.anthropic.com/v1/messages/batches/b1/results', 'anthropic_batching_results'],
        ])
        const posted = JSON.parse(t.natives[0].arg.body as string)
        expect(posted.requests).toHaveLength(1)
        expect(posted.requests[0].custom_id).toBe('cid')
        expect('stream' in posted.requests[0].params).toBe(false)
        expect(posted.requests[0].params.model).toBe('claude-test-internal')
        expect(t.natives.every((n) => n.arg.logFetch === false)).toBe(true)
        expect(t.sleeps).toEqual([3000, 3000])
        expect(t.fetchLogs.map((l) => [l.url, l.success])).toEqual([
            ['https://api.anthropic.com/v1/messages/batches', true],
            ['https://api.anthropic.com/v1/messages/batches/b1/results', true],
        ])
    })

    it('올리기가 200 이 아니면 본문 글로 실패하고 기록한다 (anthropic.ts:645-660)', async () => {
        const t = makeDeps({ db: batchDb(), nativeResponses: [new Response('denied', { status: 403 })] })
        expect(await claude(t)(makeArg(makeModel()))).toEqual({ type: 'fail', result: 'denied' })
        expect(t.fetchLogs[0]).toMatchObject({ response: 'denied', success: false, status: 403 })
    })

    it('id 가 없으면 실패한다 (anthropic.ts:664-678)', async () => {
        const t = makeDeps({ db: batchDb(), nativeResponses: [jsonResponse({})] })
        expect(await claude(t)(makeArg(makeModel()))).toEqual({ type: 'fail', result: 'No results URL returned from Claude batch request' })
    })

    it('errored 결과는 스트림 오류로 끝난다 (anthropic.ts:836-854)', async () => {
        const t = makeDeps({
            db: batchDb(),
            nativeResponses: [
                jsonResponse({ id: 'b1' }),
                jsonResponse({ processing_status: 'ended' }),
                jsonl({ result: { type: 'errored', error: { error: { type: 'invalid', message: 'bad' } } } }),
            ],
        })
        const res = await claude(t)(makeArg(makeModel()))
        await expect(readAll(res.result as ReadableStream<any>)).rejects.toThrow('invalid: bad')
    })

    it('canceled 는 조용히 닫고 expired 는 오류다 (anthropic.ts:855-880)', async () => {
        const mk = (type: string) => makeDeps({
            db: batchDb(),
            nativeResponses: [jsonResponse({ id: 'b1' }), jsonResponse({ processing_status: 'ended' }), jsonl({ result: { type } })],
        })
        const t = mk('canceled')
        expect(await readAll((await claude(t)(makeArg(makeModel()))).result as ReadableStream<any>)).toEqual([])
        const t2 = mk('expired')
        await expect(readAll((await claude(t2)(makeArg(makeModel()))).result as ReadableStream<any>)).rejects.toThrow('Claude batch request expired')
    })

    it('상태 확인이 200 이 아니면 스트림 오류로 끝난다 (anthropic.ts:733-746)', async () => {
        const t = makeDeps({ db: batchDb(), nativeResponses: [jsonResponse({ id: 'b1' }), new Response('st', { status: 500 })] })
        const res = await claude(t)(makeArg(makeModel()))
        await expect(readAll(res.result as ReadableStream<any>)).rejects.toThrow('st')
    })

    it('중단 신호가 오면 취소 요청을 한 번 보내고 신호 없이 계속 확인한다 (anthropic.ts:706-731)', async () => {
        const ac = new AbortController()
        ac.abort()
        const t = makeDeps({
            db: batchDb(),
            nativeResponses: [
                jsonResponse({ id: 'b1' }),
                jsonResponse({}),
                jsonResponse({ processing_status: 'ended' }),
                jsonl({ result: { type: 'canceled' } }),
            ],
        })
        // POST 는 중단 신호를 받지만 가짜는 신호를 보지 않는다
        const res = await claude(t)(makeArg(makeModel(), { abortSignal: ac.signal }))
        await readAll(res.result as ReadableStream<any>)
        const cancels = t.natives.filter((n) => n.arg.interceptor === 'anthropic_batching_cancel')
        expect(cancels).toHaveLength(1)
        expect(cancels[0].url).toBe('https://api.anthropic.com/v1/messages/batches/b1/cancel')
        expect(cancels[0].arg.body).toBe('{}')
        expect(t.natives.filter((n) => n.arg.interceptor === 'anthropic_batching_status').every((n) => n.arg.signal === undefined)).toBe(true)
    })

    it('ollama-cloud 는 배치를 쓰지 않는다 (anthropic.ts:623)', async () => {
        const t = makeDeps({ db: batchDb(), globalResponses: [okText('x')] })
        await claude(t)(makeArg(makeModel(), { aiModel: 'ollama-cloud' }))
        expect(t.globals).toHaveLength(1)
        expect(t.natives).toHaveLength(0)
    })
})

describe('Claude 캐시 관찰자 (observer.svelte.ts:93-151)', () => {
    it('등록하면 max_tokens 10 으로 복제하고, 4분 30초가 지난 20초 주기에 다시 보낸다', async () => {
        let now = 1_000_000
        const sent: any[] = []
        let tick: (() => void) | undefined
        let interval = 0
        const obs = createClaudeObserver({
            http: { async globalFetch(url, arg) { sent.push({ url, arg }); return globalOk({}) } },
            clock: { now: () => now },
            setRepeatingTimer: (cb, ms) => { tick = cb; interval = ms },
        })
        const body = { max_tokens: 500, model: 'm' }
        obs.registerClaudeObserver({ url: 'U', body, headers: { h: '1' } })
        expect(body.max_tokens).toBe(500)
        expect(interval).toBe(20000)
        tick!()
        expect(sent).toHaveLength(0)
        now += 1000 * 60 * 4.5 + 1
        tick!()
        await Promise.resolve()
        expect(sent).toHaveLength(1)
        expect(sent[0].url).toBe('U')
        expect(sent[0].arg).toEqual({ body: { max_tokens: 10, model: 'm' }, headers: { h: '1' }, method: 'POST' })
    })

    it('타이머는 한 번만 시작한다', () => {
        let starts = 0
        const obs = createClaudeObserver({
            http: { async globalFetch() { return globalOk({}) } },
            clock: { now: () => 0 },
            setRepeatingTimer: () => { starts++ },
        })
        obs.registerClaudeObserver({ url: 'a', body: {}, headers: {} })
        obs.registerClaudeObserver({ url: 'b', body: {}, headers: {} })
        expect(starts).toBe(1)
    })
})
