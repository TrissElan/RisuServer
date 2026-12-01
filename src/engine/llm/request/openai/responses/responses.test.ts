// 원본 테스트 reference/src/ts/process/request/openAI/requests.responses.test.ts 를 옮긴 것이다.
// 기대값은 원본 테스트의 것을 그대로 쓴다. 원본이 vi.mock 으로 바꿔 놓던 것은 가짜 deps 로 대신했다.
import { beforeEach, describe, expect, it } from 'vitest'
import { LLMFormat } from '../../../../../domain/llm'
import { baseArg, collectStream, makeDeps, sseResponse, type OpenAIDepsKit } from '../openai.testkit'
import { createOpenAIRequests } from '../index'

let kit: OpenAIDepsKit
let api: ReturnType<typeof createOpenAIRequests>

function setup(dbOver: Record<string, any> = {}) {
    kit = makeDeps(dbOver)
    api = createOpenAIRequests(kit.deps)
}

describe('OpenAI Responses API helpers', () => {
    beforeEach(() => {
        setup()
    })

    it('builds a Responses request body for text, developer role, multimodal input, tools, and model parameters', async () => {
        kit.db.modelTools = ['search']
        const sourceMessages = baseArg().formated

        const body = await api.__testResponsesAPI.buildResponsesBody(baseArg({
            formated: sourceMessages,
            schema: '{"type":"object","properties":{"answer":{"type":"string"}},"required":["answer"],"additionalProperties":false}',
            tools: [{ name: 'lookup', description: 'Lookup data', inputSchema: { type: 'object', properties: { query: { type: 'string' } } } }],
        }))

        expect(body).toMatchObject({
            model: 'gpt-5',
            max_output_tokens: 321,
            store: false,
            temperature: 0.7,
            top_p: 0.9,
            reasoning: { effort: 'high', summary: 'auto' },
            text: {
                verbosity: 'low',
                format: {
                    type: 'json_schema',
                    name: 'format',
                    strict: true,
                },
            },
        })
        expect(body.input[0]).toMatchObject({ role: 'developer', content: [{ type: 'input_text', text: 'Follow policy.' }] })
        expect(body.input[1].content).toEqual([
            { type: 'input_text', text: 'Describe this.' },
            { type: 'input_image', detail: 'high', image_url: 'data:image/png;base64,abc' },
        ])
        expect(body.input[2]).toMatchObject({
            role: 'assistant',
            type: 'message',
            content: [{ type: 'output_text', text: 'Previous assistant prefill', annotations: [] }],
        })
        expect(body.input[3].content).toEqual([
            { type: 'input_text', text: 'Also read file.' },
            { type: 'input_file', file_data: 'data:application/pdf;base64,def' },
        ])
        expect(body.tools).toEqual([
            { type: 'function', name: 'lookup', description: 'Lookup data', parameters: { type: 'object', properties: { query: { type: 'string' } } } },
            { type: 'web_search_preview' },
        ])
        expect(sourceMessages[1]).toMatchObject({ role: 'user', content: 'Describe this.', multimodals: [{ type: 'image', base64: 'data:image/png;base64,abc' }] })
    })

    it('requests reasoning summaries for Responses reasoning models', async () => {
        const body = await api.__testResponsesAPI.buildResponsesBody(baseArg())

        expect(body.reasoning).toEqual({ effort: 'high', summary: 'auto' })
    })

    it('maps Responses reasoning effort none when the model supports it', async () => {
        kit.db.reasoningEffort = -1

        const body = await api.__testResponsesAPI.buildResponsesBody(baseArg({
            modelInfo: { ...baseArg().modelInfo, parameters: ['reasoning_effort', 'reasoning_effort_none'] },
        }))

        expect(body.reasoning).toEqual({ effort: 'none', summary: 'auto' })
    })

    it('maps Responses reasoning low to medium for min-medium models', async () => {
        kit.db.reasoningEffort = 0

        const body = await api.__testResponsesAPI.buildResponsesBody(baseArg({
            modelInfo: { ...baseArg().modelInfo, parameters: ['reasoning_effort', 'reasoning_effort_min_medium'] },
        }))

        expect(body.reasoning).toEqual({ effort: 'medium', summary: 'auto' })
    })

    it('maps Responses reasoning effort xhigh when the model supports it', async () => {
        kit.db.reasoningEffort = 3

        const body = await api.__testResponsesAPI.buildResponsesBody(baseArg({
            modelInfo: { ...baseArg().modelInfo, parameters: ['reasoning_effort', 'reasoning_effort_xhigh'] },
        }))

        expect(body.reasoning).toEqual({ effort: 'xhigh', summary: 'auto' })
    })

    it('does not request reasoning summaries for Responses non-reasoning models', async () => {
        const body = await api.__testResponsesAPI.buildResponsesBody(baseArg({
            modelInfo: { ...baseArg().modelInfo, parameters: ['temperature', 'top_p', 'verbosity'] },
        }))

        expect(body.reasoning?.summary).toBeUndefined()
    })

    it('lets reverse proxy additional params override Responses reasoning summaries', async () => {
        kit.db.additionalParams = [
            ['reasoning.summary', 'detailed'],
        ]

        const result = await api.requestOpenAIResponseAPI(baseArg({
            aiModel: 'reverse_proxy',
            customURL: 'https://proxy.example/v1/responses',
            previewBody: true,
        }))

        expect(result.type).toBe('success')
        const preview = JSON.parse(result.result as string)
        expect(preview.body.reasoning).toEqual({ effort: 'high', summary: 'detailed' })
    })

    it('uses OpenAI defaults and an externally clean non-streaming body', async () => {
        kit.globalFetch.mockResolvedValueOnce({
            ok: true,
            data: { output_text: 'ok' },
        } as any)

        const result = await api.requestOpenAIResponseAPI(baseArg())

        expect(result).toEqual({ type: 'success', result: 'ok' })
        expect(kit.globalFetch).toHaveBeenCalledWith('https://api.openai.com/v1/responses', expect.objectContaining({
            body: expect.objectContaining({
                model: 'gpt-5',
                stream: false,
            }),
            headers: expect.objectContaining({ Authorization: 'Bearer openai-key' }),
        }))
        expect(kit.globalFetch.mock.calls[0][1]!.body).not.toHaveProperty('__lastOutput')
    })

    it('leaves system messages as system without the developer-role flag', async () => {
        const body = await api.__testResponsesAPI.buildResponsesBody(baseArg({
            modelInfo: { ...baseArg().modelInfo, flags: [] },
        }))

        expect(body.input[0]).toMatchObject({ role: 'system', content: [{ type: 'input_text', text: 'Follow policy.' }] })
    })

    it('applies custom model Responses endpoint, key, and additional params', async () => {
        kit.db.OaiCompAPIKeys = { customKey: 'custom-key' }
        kit.db.customModels = [{
            id: 'xcustom:::responses',
            params: 'header::X-Custom=yes\nmetadata.tier=gold\nextra=json::{"enabled":true}',
        }] as any

        const result = await api.requestOpenAIResponseAPI(baseArg({
            aiModel: 'xcustom:::responses',
            previewBody: true,
            modelInfo: {
                ...baseArg().modelInfo,
                endpoint: 'https://custom.example/v1/responses',
                keyIdentifier: 'customKey',
            },
        }))

        expect(result.type).toBe('success')
        const preview = JSON.parse(result.result as string)
        expect(preview.url).toBe('https://custom.example/v1/responses')
        expect(preview.headers.Authorization).toBe('Bearer custom-key')
        expect(preview.headers['X-Custom']).toBe('yes')
        expect(preview.body.metadata.tier).toBe('gold')
        expect(preview.body.extra).toEqual({ enabled: true })
    })

    it('does not duplicate top-level output_text when message output blocks are also present', () => {
        const text = api.__testResponsesAPI.extractResponsesText({
            output_text: 'final text',
            output: [{ type: 'message', content: [{ type: 'output_text', text: 'final text' }] }],
        }, baseArg())

        expect(text).toBe('final text')
    })

    it('preserves reasoning summaries and refusal-only responses', () => {
        expect(api.__testResponsesAPI.extractResponsesText({
            output: [
                { type: 'reasoning', summary: [{ text: 'reasoned' }] },
                { type: 'message', content: [{ type: 'output_text', text: 'answer' }] },
            ],
        }, baseArg())).toBe('<Thoughts>\n\nreasoned\n\n</Thoughts>\nanswer')

        expect(api.__testResponsesAPI.extractResponsesText({
            output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'Cannot comply.' }] }],
        }, baseArg())).toBe('Cannot comply.')
    })

    it('extracts OpenRouter-style reasoning content reasoning_text with final output_text', () => {
        const text = api.__testResponsesAPI.extractResponsesText({
            output: [
                {
                    id: 'rs_tmp_15f15eqwfj4',
                    type: 'reasoning',
                    status: 'completed',
                    content: [{ type: 'reasoning_text', text: 'Hmm, the user just greeted me...' }],
                    summary: [],
                    format: 'unknown',
                },
                { type: 'message', content: [{ type: 'output_text', text: 'Hello there!' }] },
            ],
        }, baseArg())

        expect(text).toBe('<Thoughts>\n\nHmm, the user just greeted me...\n\n</Thoughts>\nHello there!')
    })

    it('does not add an empty thoughts block for OpenAI-style empty reasoning summaries', () => {
        const text = api.__testResponsesAPI.extractResponsesText({
            output: [
                { id: 'rs_0d1786ac1d609512016a07343fdca8819ca2d651a07a09a86d', type: 'reasoning', summary: [] },
                { type: 'message', content: [{ type: 'output_text', text: 'Only final answer.' }] },
            ],
        }, baseArg())

        expect(text).toBe('Only final answer.')
    })

    it('treats incomplete non-streaming Responses results as failures even when partial text exists', async () => {
        kit.globalFetch.mockResolvedValueOnce({
            ok: true,
            data: {
                status: 'incomplete',
                incomplete_details: { reason: 'max_output_tokens' },
                output_text: 'partial',
            },
        } as any)

        const result = await api.requestOpenAIResponseAPI(baseArg())

        expect(result).toEqual({ type: 'fail', result: 'Incomplete response: max_output_tokens\npartial' })
    })

    it('treats failed non-streaming Responses results as useful failures', async () => {
        kit.globalFetch.mockResolvedValueOnce({
            ok: true,
            data: {
                status: 'failed',
                error: { message: 'bad request' },
            },
        } as any)

        const result = await api.requestOpenAIResponseAPI(baseArg())

        expect(result).toEqual({ type: 'fail', result: '{"message":"bad request"}' })
    })

    it('handles an omitted aiModel in the Responses path without crashing', async () => {
        const result = await api.requestOpenAIResponseAPI(baseArg({
            aiModel: undefined,
            previewBody: true,
            modelInfo: { ...baseArg().modelInfo, internalID: undefined },
        }))

        expect(result.type).toBe('success')
        const preview = JSON.parse(result.result as string)
        expect(preview.url).toBe('https://api.openai.com/v1/responses')
        expect(preview.body.model).toBe('gpt-4.1')
    })

    it('wires NanoGPT Responses endpoint, model, auth, and provider header', async () => {
        kit.db.nanogptProvider = 'provider-a'

        const result = await api.requestOpenAIResponseAPI(baseArg({
            aiModel: 'nanogpt',
            previewBody: true,
            modelInfo: {
                ...baseArg().modelInfo,
                internalID: 'nanogpt',
                format: LLMFormat.NanoGPTResponses,
            },
        }))

        expect(result.type).toBe('success')
        const preview = JSON.parse(result.result as string)
        expect(preview.url).toBe('https://nano-gpt.com/api/v1/responses')
        expect(preview.body.model).toBe('nanogpt-model')
        expect(preview.headers.Authorization).toBe('Bearer nanogpt-key')
        expect(preview.headers['X-Provider']).toBe('provider-a')
    })

    it('applies reverse proxy Responses endpoint autofill and additional params', async () => {
        kit.db.autofillRequestUrl = true
        kit.db.additionalParams = [
            ['header::X-Test', 'ok'],
            ['metadata.source', 'risu'],
        ]

        const result = await api.requestOpenAIResponseAPI(baseArg({
            aiModel: 'reverse_proxy',
            customURL: 'https://proxy.example/api',
            previewBody: true,
            key: undefined,
        }))

        expect(result.type).toBe('success')
        const preview = JSON.parse(result.result as string)
        expect(preview.url).toBe('https://proxy.example/api/v1/responses')
        expect(preview.headers.Authorization).toBe('Bearer proxy-key')
        expect(preview.headers['X-Test']).toBe('ok')
        expect(preview.body.metadata.source).toBe('risu')
    })

    it('strips internal Responses continuation state from external request bodies', () => {
        const body: any = {
            model: 'gpt-5',
            store: false,
            input: [
                { id: 'rs_reasoning_bad', type: 'reasoning', content: [{ type: 'reasoning_text', text: 'private reasoning' }], summary: [] },
                { id: 'fc_bad', type: 'function_call', call_id: 'call_1', name: 'lookup', arguments: '{}', status: 'completed' },
            ],
            __lastOutput: [{ type: 'function_call', call_id: 'call_1' }],
        }
        const external = api.__testResponsesAPI.toExternalResponsesBody(body)

        body.input.push({ id: 'later_mutation', type: 'message', role: 'assistant', content: [] })

        expect(external).toEqual({
            model: 'gpt-5',
            store: false,
            input: [{ type: 'function_call', call_id: 'call_1', name: 'lookup', arguments: '{}', status: 'completed' }],
        })
        expect(JSON.stringify(external.input)).not.toContain('rs_reasoning_bad')
        expect(JSON.stringify(external.input)).not.toContain('private reasoning')
    })

    it('sanitizes non-streaming Responses tool continuation input with reasoning before a function call for store false', async () => {
        kit.callTool.mockResolvedValueOnce([{ type: 'text', text: 'tool result' }])
        kit.globalFetch
            .mockResolvedValueOnce({
                ok: true,
                data: {
                    output: [
                        {
                            id: 'rs_reasoning_bad',
                            type: 'reasoning',
                            summary: [],
                        },
                        {
                            id: 'fc_allowed_server_id',
                            type: 'function_call',
                            call_id: 'call_lookup_1',
                            name: 'lookup',
                            arguments: '{"count":100,"offset":0}',
                            status: 'completed',
                        },
                    ],
                },
            } as any)
            .mockResolvedValueOnce({
                ok: true,
                data: { output_text: 'final answer' },
            } as any)

        const result = await api.requestOpenAIResponseAPI(baseArg({
            tools: [{ name: 'lookup', description: 'Lookup data', inputSchema: { type: 'object', properties: { count: { type: 'number' }, offset: { type: 'number' } } } }],
        }))

        expect(result).toEqual({ type: 'success', result: 'final answer' })
        expect(kit.globalFetch).toHaveBeenCalledTimes(2)
        const followupBody = kit.globalFetch.mock.calls[1][1]!.body
        const followupInputJSON = JSON.stringify(followupBody.input)
        expect(followupInputJSON).not.toContain('rs_reasoning_bad')
        expect(followupInputJSON).not.toContain('fc_allowed_server_id')
        expect(followupBody.input).toEqual(expect.arrayContaining([
            {
                type: 'function_call',
                call_id: 'call_lookup_1',
                name: 'lookup',
                arguments: '{"count":100,"offset":0}',
                status: 'completed',
            },
            {
                type: 'function_call_output',
                call_id: 'call_lookup_1',
                output: 'tool result',
            },
        ]))
    })

    it('sanitizes streaming Responses tool continuation input for store false', async () => {
        kit.callTool.mockResolvedValueOnce([{ type: 'text', text: 'stream tool result' }])
        kit.fetchNative
            .mockResolvedValueOnce(sseResponse([
                'data: {"type":"response.completed","response":{"output_text":"Need a lookup","output":[{"id":"rs_stream_ignored","type":"function_call","call_id":"call_stream_1","name":"lookup","arguments":"{\\"query\\":\\"x\\"}","status":"completed"}]}}\n\n',
            ]))
            .mockResolvedValueOnce(sseResponse([
                'data: {"type":"response.completed","response":{"output_text":"stream final","output":[{"type":"message","content":[{"type":"output_text","text":"stream final"}]}]}}\n\n',
            ]))

        const result = await api.requestOpenAIResponseAPI(baseArg({
            useStreaming: true,
            tools: [{ name: 'lookup', description: 'Lookup data', inputSchema: { type: 'object', properties: { query: { type: 'string' } } } }],
        }))

        expect(result.type).toBe('streaming')
        await collectStream(result.result as ReadableStream<Record<string, string>>)
        expect(kit.fetchNative).toHaveBeenCalledTimes(2)
        const followupBody = JSON.parse(kit.fetchNative.mock.calls[1][1].body as string)
        expect(JSON.stringify(followupBody.input)).not.toContain('rs_stream_ignored')
        expect(followupBody.input).toEqual(expect.arrayContaining([
            expect.objectContaining({
                type: 'function_call',
                call_id: 'call_stream_1',
                name: 'lookup',
                arguments: '{"query":"x"}',
                status: 'completed',
            }),
            expect.objectContaining({
                type: 'function_call_output',
                call_id: 'call_stream_1',
                output: 'stream tool result',
            }),
        ]))
        expect(followupBody.input.find((item: any) => item.type === 'function_call')).not.toHaveProperty('id')
    })

    it('parses split CRLF SSE chunks, final unterminated events, text deltas, and function call deltas', async () => {
        const stream = api.__testResponsesAPI.getResponsesTranStream(baseArg())
        const chunksPromise = collectStream(stream.readable)
        const writer = stream.writable.getWriter()
        const encoder = new TextEncoder()

        await writer.write(encoder.encode('data: {"type":"response.output_text.delta","delta":"Hel"}\r\n\r'))
        await writer.write(encoder.encode('\ndata: {"type":"response.output_text.delta","delta":"lo"}\r\n\r\n'))
        await writer.write(encoder.encode('data: {"type":"response.function_call_arguments.delta","call_id":"call_1","delta":"{\\"q\\":"}\r\n\r\n'))
        await writer.write(encoder.encode('data: {"type":"response.output_item.done","item":{"type":"function_call","call_id":"call_1","name":"lookup","arguments":"{\\"q\\":\\"x\\"}","status":"completed"}}'))
        await writer.close()

        const chunks = await chunksPromise
        expect(chunks.at(-1)).toEqual({
            '0': 'Hello',
            __tool_calls: JSON.stringify({
                call_1: { type: 'function_call', call_id: 'call_1', name: 'lookup', arguments: '{"q":"x"}', status: 'completed' },
            }),
        })
    })

    it('does not duplicate text from a completed streaming event', async () => {
        const stream = api.__testResponsesAPI.getResponsesTranStream(baseArg())
        const chunksPromise = collectStream(stream.readable)
        const writer = stream.writable.getWriter()
        const encoder = new TextEncoder()

        await writer.write(encoder.encode('data: {"type":"response.output_text.delta","delta":"Hello"}\n\n'))
        await writer.write(encoder.encode('data: {"type":"response.completed","response":{"output_text":"Hello","output":[{"type":"message","content":[{"type":"output_text","text":"Hello"}]}]}}\n\n'))
        await writer.close()

        const chunks = await chunksPromise
        expect(chunks.at(-1)?.['0']).toBe('Hello')
    })

    it('streams reasoning_text deltas as thoughts', async () => {
        const stream = api.__testResponsesAPI.getResponsesTranStream(baseArg())
        const chunksPromise = collectStream(stream.readable)
        const writer = stream.writable.getWriter()
        const encoder = new TextEncoder()

        await writer.write(encoder.encode('data: {"type":"response.reasoning_text.delta","delta":"Thinking"}\n\n'))
        await writer.write(encoder.encode('data: {"type":"response.output_text.delta","delta":"Answer"}\n\n'))
        await writer.close()

        const chunks = await chunksPromise
        expect(chunks.at(-1)?.['0']).toBe('<Thoughts>\n\nThinking\n\n</Thoughts>\nAnswer')
    })

    it('uses completed streaming reasoning content without duplicating final output text', async () => {
        const stream = api.__testResponsesAPI.getResponsesTranStream(baseArg())
        const chunksPromise = collectStream(stream.readable)
        const writer = stream.writable.getWriter()
        const encoder = new TextEncoder()

        await writer.write(encoder.encode('data: {"type":"response.output_text.delta","delta":"Hello"}\n\n'))
        await writer.write(encoder.encode('data: {"type":"response.completed","response":{"output":[{"type":"reasoning","content":[{"type":"reasoning_text","text":"Reasoned once"}],"summary":[]},{"type":"message","content":[{"type":"output_text","text":"Hello"}]}]}}\n\n'))
        await writer.close()

        const chunks = await chunksPromise
        expect(chunks.at(-1)?.['0']).toBe('<Thoughts>\n\nReasoned once\n\n</Thoughts>\nHello')
    })

    it('emits useful text for streaming error events', async () => {
        const stream = api.__testResponsesAPI.getResponsesTranStream(baseArg())
        const chunksPromise = collectStream(stream.readable)
        const writer = stream.writable.getWriter()
        const encoder = new TextEncoder()

        await writer.write(encoder.encode('data: {"type":"response.failed","error":{"message":"stream failed"}}\n\n'))
        await writer.close()

        const chunks = await chunksPromise
        expect(chunks.at(-1)?.['0']).toContain('stream failed')
    })
})

// 원본에는 없는 시험: 원본 responses.ts 를 읽어 구한 기대값
describe('OpenAI Responses API 원본 읽기로 구한 기대값', () => {
    beforeEach(() => {
        setup()
    })

    it('스트리밍 요청은 body.stream=true 로 fetchNative 에 POST 하고 interceptor 가 openai_response_api_streaming 이다 (responses.ts:828-839)', async () => {
        kit.fetchNative.mockResolvedValueOnce(sseResponse(['data: {"type":"response.output_text.delta","delta":"A"}\n\n']))
        const result = await api.requestOpenAIResponseAPI(baseArg({ useStreaming: true, chatId: 'c1' }))
        expect(result.type).toBe('streaming')
        const [url, arg] = kit.fetchNative.mock.calls[0]
        expect(url).toBe('https://api.openai.com/v1/responses')
        expect(arg.method).toBe('POST')
        expect(arg.interceptor).toBe('openai_response_api_streaming')
        expect(arg.chatId).toBe('c1')
        expect(JSON.parse(arg.body as string).stream).toBe(true)
        const chunks = await collectStream(result.result as ReadableStream<Record<string, string>>)
        expect(chunks.at(-1)).toEqual({ '0': 'A' })
        expect(kit.fetchLogs).toHaveLength(1)
        expect(kit.fetchLogs[0]).toMatchObject({ response: 'Streaming', success: true, url: 'https://api.openai.com/v1/responses', status: 200 })
    })

    it('스트리밍 응답이 200 이 아니면 응답 본문을 그대로 실패로 돌려준다 (responses.ts:841-846)', async () => {
        kit.fetchNative.mockResolvedValueOnce(new Response('boom', { status: 500 }))
        const result = await api.requestOpenAIResponseAPI(baseArg({ useStreaming: true }))
        expect(result).toEqual({ type: 'fail', result: 'boom' })
    })

    it('http 오류는 언어 문구 뒤에 응답 데이터를 붙인다 (responses.ts:532-537)', async () => {
        kit.globalFetch.mockResolvedValueOnce({ ok: false, data: { x: 1 } } as any)
        const result = await api.requestOpenAIResponseAPI(baseArg())
        expect(result).toEqual({ type: 'fail', result: 'HTTP {"x":1}' })
    })

    it('글이 없으면 응답 전체를 실패 글로 돌려준다 (responses.ts:572-576)', async () => {
        kit.globalFetch.mockResolvedValueOnce({ ok: true, data: { output: [] } } as any)
        const result = await api.requestOpenAIResponseAPI(baseArg())
        expect(result).toEqual({ type: 'fail', result: '{"output":[]}' })
    })

    it('기억된 도구 호출은 function_call 과 function_call_output 항목으로 풀린다 (responses.ts:27-76, 96-99)', async () => {
        const kit2 = makeDeps({}, {
            tools: {
                callTool: kit.callTool,
                encodeToolCall: async () => '',
                decodeToolCall: async () => ({ call: { id: 'c9', name: 'lookup', arg: '{"a":1}' }, response: [{ type: 'text', text: 'R1' }, { type: 'text', text: 'R2' }] }),
            },
        })
        const api2 = createOpenAIRequests(kit2.deps)
        const body = await api2.__testResponsesAPI.buildResponsesBody(baseArg({
            formated: [{ role: 'assistant', content: 'before<tool_call>XYZ</tool_call>after' }],
        }))
        expect(body.input).toEqual([
            { content: [{ type: 'output_text', text: 'before', annotations: [] }], role: 'assistant', status: 'completed', type: 'message' },
            { type: 'function_call', call_id: 'c9', name: 'lookup', arguments: '{"a":1}', status: 'completed' },
            { type: 'function_call_output', call_id: 'c9', output: 'R1\nR2' },
            { content: [{ type: 'output_text', text: 'after', annotations: [] }], role: 'assistant', status: 'completed', type: 'message' },
        ])
    })

    it('tool 역할 메시지는 function_call_output, function 역할은 건너뛴다 (responses.ts:85-94)', async () => {
        const body = await api.__testResponsesAPI.buildResponsesBody(baseArg({
            formated: [
                { role: 'function', content: 'ignored' },
                { role: 'tool', content: 'tool out', tool_call_id: 't1' },
            ],
        }))
        expect(body.input).toEqual([{ type: 'function_call_output', call_id: 't1', output: 'tool out' }])
    })

    it('newOAIHandle 가 false 이면 빈 글도 input_text 로 넣는다 (responses.ts:133-135)', async () => {
        kit.db.newOAIHandle = false
        const body = await api.__testResponsesAPI.buildResponsesBody(baseArg({ formated: [{ role: 'user', content: '' }] }))
        expect(body.input).toEqual([{ content: [{ type: 'input_text', text: '' }], role: 'user' }])
    })

    it('ollama-cloud 는 store 를 지운다 (responses.ts:360-362)', async () => {
        const body = await api.__testResponsesAPI.buildResponsesBody(baseArg({ aiModel: 'ollama-cloud' }))
        expect(body).not.toHaveProperty('store')
    })

    it('주소 자동 채움: v1 로 끝나면 /responses, 다른 경로는 /v1/responses, 이미 responses 면 그대로 (responses.ts:181-224)', () => {
        kit.db.autofillRequestUrl = true
        const url = (customURL: string) => api.__testResponsesAPI.getResponsesRequestURL(baseArg({ aiModel: 'reverse_proxy', customURL })).requestURL
        expect(url('https://p.example/v1')).toBe('https://p.example/v1/responses')
        expect(url('https://p.example/v1/')).toBe('https://p.example/v1/responses')
        expect(url('https://p.example/responses')).toBe('https://p.example/responses')
        expect(url('https://p.example/openai/deployments/x/responses?api-version=2025')).toBe('https://p.example/openai/deployments/x/responses?api-version=2025')
        expect(url('https://p.example')).toBe('https://p.example/v1/responses')
    })

    it('주소 자동 채움: 주소로 풀 수 없으면 문자열로 이어 붙인다 (responses.ts:202-223)', () => {
        kit.db.autofillRequestUrl = true
        const url = (customURL: string) => api.__testResponsesAPI.getResponsesRequestURL(baseArg({ aiModel: 'reverse_proxy', customURL })).requestURL
        expect(url('not a url')).toBe('not a url/v1/responses')
        expect(url('not a url/')).toBe('not a url/v1/responses')
        expect(url('foo/v1?x=1')).toBe('foo/v1/responses?x=1')
    })

    it('risu:: 접두어는 떼고 X-Proxy-Risu 머리를 붙인다 (responses.ts:175-179, 240-242)', async () => {
        const result = await api.requestOpenAIResponseAPI(baseArg({ customURL: 'risu::https://risu.example/v1/responses', previewBody: true }))
        const preview = JSON.parse(result.result as string)
        expect(preview.url).toBe('https://risu.example/v1/responses')
        expect(preview.headers['X-Proxy-Risu']).toBe('RisuAI')
    })

    it('로컬 네트워크 모드이면 로컬 주소 요청에 networkRoute 를 붙이고, 스트리밍일 때만 시간 제한을 붙인다 (shared.ts:9-22)', async () => {
        kit.db.localNetworkMode = true
        kit.db.localNetworkTimeoutSec = 30
        kit.globalFetch.mockResolvedValueOnce({ ok: true, data: { output_text: 'ok' } } as any)
        await api.requestOpenAIResponseAPI(baseArg({ aiModel: 'reverse_proxy', customURL: 'http://192.168.0.5:8000/v1/responses' }))
        expect(kit.globalFetch.mock.calls[0][1]).toMatchObject({ networkRoute: 'local_network', requestTimeoutMs: undefined })

        kit.fetchNative.mockResolvedValueOnce(sseResponse([]))
        await api.requestOpenAIResponseAPI(baseArg({ aiModel: 'reverse_proxy', customURL: 'http://192.168.0.5:8000/v1/responses', useStreaming: true }))
        expect(kit.fetchNative.mock.calls[0][1]).toMatchObject({ networkRoute: 'local_network', requestTimeoutMs: 30000 })
    })
})
