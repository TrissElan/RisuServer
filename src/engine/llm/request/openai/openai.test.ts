// 기대값은 원본 reference/src/ts/process/request/openAI/requests.ts, shared.ts 를 읽어 구한 것이다.
import { beforeEach, describe, expect, it } from 'vitest'
import { LLMFlags, LLMFormat } from '../../../../domain/llm'
import { createOpenAIRequests } from './index'
import { baseArg, collectStream, makeDeps, makeModel, sseResponse, type OpenAIDepsKit } from './openai.testkit'

let kit: OpenAIDepsKit
let api: ReturnType<typeof createOpenAIRequests>

function setup(dbOver: Record<string, any> = {}) {
    kit = makeDeps(dbOver)
    api = createOpenAIRequests(kit.deps)
}

const chatModel = (over: Record<string, any> = {}) => makeModel({
    id: 'gpt4o',
    internalID: undefined,
    format: LLMFormat.OpenAICompatible,
    flags: [],
    parameters: ['temperature'],
    ...over,
})

const chatArg = (over: Record<string, any> = {}) => baseArg({
    aiModel: 'gpt4o',
    modelInfo: chatModel(),
    formated: [
        { role: 'system', content: 'S' },
        { role: 'user', content: 'U' },
    ],
    previewBody: true,
    ...over,
})

async function preview(over: Record<string, any> = {}) {
    const result = await api.requestOpenAI(chatArg(over))
    expect(result.type).toBe('success')
    return JSON.parse(result.result as string)
}

const okResponse = (data: any) => ({ ok: true, data, headers: {}, status: 200 })

describe('requestOpenAI 요청 본문', () => {
    beforeEach(() => setup())

    it('기본 모델은 주소·머리·본문 키 순서가 원본과 같다 (requests.ts:349-389, 512-514, 547-550)', async () => {
        const p = await preview()
        expect(p.url).toBe('https://api.openai.com/v1/chat/completions')
        expect(p.headers).toEqual({ Authorization: 'Bearer openai-key', 'Content-Type': 'application/json' })
        expect(Object.keys(p.body)).toEqual(['model', 'messages', 'max_tokens', 'stream', 'temperature'])
        expect(p.body).toEqual({
            model: 'gpt-4o',
            messages: [{ role: 'system', content: 'S' }, { role: 'user', content: 'U' }],
            max_tokens: 321,
            stream: false,
            temperature: 0.7,
        })
    })

    it('요청하면 db.cipherChat 을 false 로 쓴다 (requests.ts:348)', async () => {
        expect(kit.db.cipherChat).toBe(true)
        await preview()
        expect(kit.db.cipherChat).toBe(false)
    })

    it('모델 이름 표를 따른다: gpt35 → gpt-3.5-turbo, 비어 있으면 gpt-3.5-turbo, internalID 가 있으면 그것 (requests.ts:352-383)', async () => {
        expect((await preview({ aiModel: 'gpt35' })).body.model).toBe('gpt-3.5-turbo')
        expect((await preview({ aiModel: 'gpt4o1-mini' })).body.model).toBe('o1-mini')
        expect((await preview({ aiModel: 'other', modelInfo: chatModel({ internalID: 'internal-x' }) })).body.model).toBe('internal-x')
        expect((await preview({ aiModel: 'plain-name' })).body.model).toBe('plain-name')
    })

    it('system 은 DeveloperRole 플래그가 있으면 developer 가 된다 (requests.ts:219-226)', async () => {
        const p = await preview({ modelInfo: chatModel({ flags: [LLMFlags.DeveloperRole] }) })
        expect(p.body.messages[0]).toEqual({ role: 'developer', content: 'S' })
    })

    it('name 은 example_ 로 시작하고 newOAIHandle 일 때만 남고, NewChat 메모는 비워 걸러 낸다 (requests.ts:141-183)', async () => {
        const p = await preview({
            formated: [
                { role: 'system', content: 'S', memo: 'NewChat' },
                { role: 'user', content: 'U', name: 'example_user', memo: 'm', removable: true, attr: ['a'], thoughts: ['t'], cachePoint: true },
                { role: 'user', content: 'V', name: 'bob' },
            ],
        })
        expect(p.body.messages).toEqual([
            { role: 'user', content: 'U', name: 'example_user' },
            { role: 'user', content: 'V' },
        ])
    })

    it('newOAIHandle 가 꺼져 있으면 빈 글 메시지를 거르지 않고 name 도 지운다 (requests.ts:143-147, 179-183)', async () => {
        kit.db.newOAIHandle = false
        const p = await preview({
            formated: [
                { role: 'user', content: '', name: 'example_user' },
            ],
        })
        expect(p.body.messages).toEqual([{ role: 'user', content: '' }])
    })

    it('사용자 그림은 image_url 목록 뒤에 text 를 붙인 content 가 된다 (requests.ts:116-134)', async () => {
        const p = await preview({
            formated: [
                { role: 'user', content: 'Describe', multimodals: [{ type: 'image', base64: 'data:image/png;base64,abc' }] },
            ],
        })
        expect(p.body.messages).toEqual([{
            role: 'user',
            content: [
                { type: 'image_url', image_url: { url: 'data:image/png;base64,abc', detail: 'high' } },
                { type: 'text', text: 'Describe' },
            ],
        }])
    })

    it('기억된 도구 호출은 assistant 의 tool_calls 와 tool 메시지로 풀린다 (requests.ts:41-107)', async () => {
        const kit2 = makeDeps({}, {
            tools: {
                callTool: kit.callTool,
                encodeToolCall: async () => '',
                decodeToolCall: async () => ({ call: { id: 'c1', name: 'lookup', arg: '{"q":1}' }, response: [{ type: 'text', text: 'R' }, { type: 'text', text: 'S' }] }),
            },
        })
        const api2 = createOpenAIRequests(kit2.deps)
        const result = await api2.requestOpenAI(chatArg({
            formated: [{ role: 'assistant', content: 'a<tool_call>X</tool_call>b' }],
        }))
        const p = JSON.parse(result.result as string)
        expect(p.body.messages).toEqual([
            { role: 'assistant', content: 'a', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'lookup', arguments: '{"q":1}' } }] },
            { role: 'tool', content: 'R\nS', tool_call_id: 'c1' },
            { role: 'assistant', content: 'b' },
        ])
    })

    it('logit_bias: [[번호]] 는 그 번호에, 글은 토큰마다, -101 은 strongBan 에 (requests.ts:185-203)', async () => {
        const p = await preview({ biasString: [['[[5]]', 10], ['ab', -3]] })
        expect(p.body.logit_bias).toEqual({ 5: 10, 97: -3, 98: -3 })
        const banned = makeDeps({}, { strongBan: async (data, bias) => ({ ...bias, 999: -100 }) })
        const api2 = createOpenAIRequests(banned.deps)
        const result = await api2.requestOpenAI(chatArg({ biasString: [['x', -101]] }))
        expect(JSON.parse(result.result as string).body.logit_bias).toEqual({ 999: -100 })
    })

    it('OAICompletionTokens 는 max_tokens 를 max_completion_tokens 로 옮긴다 (requests.ts:396-399)', async () => {
        const p = await preview({ modelInfo: chatModel({ flags: [LLMFlags.OAICompletionTokens] }) })
        expect(p.body.max_completion_tokens).toBe(321)
        expect(p.body).not.toHaveProperty('max_tokens')
    })

    it('seed, 구조화 출력, prediction, flex 처리를 붙인다 (requests.ts:401-417, 543-545)', async () => {
        kit.db.generationSeed = 7
        kit.db.jsonSchemaEnabled = true
        kit.db.OAIPrediction = 'pred'
        kit.db.openAIFlexProcessing = true
        const p = await preview()
        expect(p.body.seed).toBe(7)
        expect(p.body.response_format).toEqual({
            type: 'json_schema',
            json_schema: { name: 'format', strict: true, schema: { type: 'object', properties: { answer: { type: 'string' } }, required: ['answer'], additionalProperties: false } },
        })
        expect(p.body.prediction).toEqual({ type: 'content', content: 'pred' })
        expect(p.body.service_tier).toBe('flex')
        const p2 = await preview({ modelInfo: chatModel({ flags: [LLMFlags.noStructuredOutput] }) })
        expect(p2.body).not.toHaveProperty('response_format')
    })

    it('flex 처리는 역프록시가 공식 OpenAI 주소일 때도 붙는다 (requests.ts:22-33)', async () => {
        kit.db.openAIFlexProcessing = true
        const model = chatModel({ provider: 9999 as any })
        const official = await preview({ aiModel: 'reverse_proxy', customURL: 'https://api.openai.com/v1/chat/completions', modelInfo: model })
        const other = await preview({ aiModel: 'reverse_proxy', customURL: 'https://proxy.example/v1/chat/completions', modelInfo: model })
        expect(official.body.service_tier).toBe('flex')
        expect(other.body).not.toHaveProperty('service_tier')
    })

    it('deepseek 생각 켜기: thinking 을 넣고 온도 계열을 지운다, 꺼져 있으면 disabled (requests.ts:458-472)', async () => {
        const model = chatModel({ flags: [LLMFlags.deepSeekThinkingToggle] })
        const off = await preview({ modelInfo: model })
        expect(off.body.thinking).toEqual({ type: 'disabled' })
        kit.db.deepseekThinkingType = 'enabled'
        const on = await preview({ modelInfo: model })
        expect(on.body.thinking).toEqual({ type: 'enabled', reasoning_effort: 'high' })
        expect(on.body).not.toHaveProperty('temperature')
    })

    it('도구는 type function 으로 감싼다 (requests.ts:474-485)', async () => {
        const p = await preview({ tools: [{ name: 'lookup', description: 'D', inputSchema: { type: 'object', properties: { q: { type: 'string' } } } }] })
        expect(p.body.tools).toEqual([{ type: 'function', function: { name: 'lookup', description: 'D', parameters: { type: 'object', properties: { q: { type: 'string' } } } } }])
    })

    it('OpenRouter: 주소, 머리, transforms, provider, 무료 모델 (requests.ts:419-446, 555-558)', async () => {
        kit.db.openrouterMiddleOut = true
        kit.db.openrouterFallback = true
        kit.db.openrouterProvider = { order: ['a'], only: [], ignore: ['z'] }
        const p = await preview({ aiModel: 'openrouter' })
        expect(p.url).toBe('https://openrouter.ai/api/v1/chat/completions')
        expect(p.headers).toEqual({ Authorization: 'Bearer openrouter-key', 'Content-Type': 'application/json', 'X-Title': 'RisuAI', 'HTTP-Referer': 'https://risuai.xyz' })
        expect(p.body.model).toBe('openrouter/model')
        expect(p.body.route).toBe('fallback')
        expect(p.body.transforms).toEqual(['middle-out'])
        expect(p.body.provider).toEqual({ order: ['a'], ignore: ['z'] })

        kit.db.openrouterRequestModel = 'risu/free'
        kit.db.openrouterMiddleOut = false
        kit.db.openrouterProvider = { order: [], only: [], ignore: [] }
        const p2 = await preview({ aiModel: 'openrouter' })
        expect(p2.body.model).toBe('free/model')
        expect(p2.body.transforms).toEqual([])
        expect(p2.body).not.toHaveProperty('provider')
    })

    it('OpenRouter 지시문 틀: messages 를 지우고 prompt 를 넣는다 (requests.ts:441-445)', async () => {
        kit.db.useInstructPrompt = true
        const p = await preview({ aiModel: 'openrouter' })
        expect(p.body).not.toHaveProperty('messages')
        expect(p.body.prompt).toBe('system:S|user:U')
    })

    it('NanoGPT: 주소, 모델, 공급자 머리 (requests.ts:211-213, 512, 559-561)', async () => {
        kit.db.nanogptProvider = 'prov'
        const p = await preview({ aiModel: 'nanogpt' })
        expect(p.url).toBe('https://nano-gpt.com/api/v1/chat/completions')
        expect(p.body.model).toBe('nanogpt-model')
        expect(p.headers).toEqual({ Authorization: 'Bearer nanogpt-key', 'Content-Type': 'application/json', 'X-Provider': 'prov' })
        kit.db.nanogptUseSubscriptionEndpoint = true
        const p2 = await preview({ aiModel: 'nanogpt' })
        expect(p2.url).toBe('https://nano-gpt.com/api/subscription/v1/chat/completions')
    })

    it('역프록시: 모델은 customProxyRequestModel, 주소 자동 채움, risu:: 접두어 (requests.ts:206-210, 516-541)', async () => {
        kit.db.autofillRequestUrl = true
        const url = async (customURL: string) => (await preview({ aiModel: 'reverse_proxy', customURL })).url
        expect(await url('https://p.example')).toBe('https://p.example/v1/chat/completions')
        expect(await url('https://p.example/')).toBe('https://p.example/v1/chat/completions')
        expect(await url('https://p.example/v1')).toBe('https://p.example/v1/chat/completions')
        expect(await url('https://p.example/v1/')).toBe('https://p.example/v1/chat/completions')
        expect(await url('https://p.example/chat/completions')).toBe('https://p.example/chat/completions')
        expect(await url('https://p.example/chat/completions/')).toBe('https://p.example/chat/completions/')
        const p = await preview({ aiModel: 'reverse_proxy', customURL: 'risu::https://p.example/x/completions' })
        expect(p.url).toBe('https://p.example/x/completions')
        expect(p.headers['X-Proxy-Risu']).toBe('RisuAI')
        expect(p.headers.Authorization).toBe('Bearer proxy-key')
        expect(p.body.model).toBe('custom-model')
    })

    it('모델의 endpoint 와 keyIdentifier 는 주소와 키를 덮는다 (requests.ts:516-518, 552-554)', async () => {
        kit.db.OaiCompAPIKeys = { k1: 'secret' }
        const p = await preview({ modelInfo: chatModel({ endpoint: 'https://ep.example/v1/chat/completions', keyIdentifier: 'k1' }) })
        expect(p.url).toBe('https://ep.example/v1/chat/completions')
        expect(p.headers.Authorization).toBe('Bearer secret')
    })

    it('역프록시 ooba 모드: system 글을 모아 마지막 system 하나로 보내고 ooba 인자를 본문에 덮는다 (requests.ts:162-176, 487-497)', async () => {
        kit.db.reverseProxyOobaMode = true
        kit.db.reverseProxyOobaArgs = { mode: 'chat', skip: null, extra: 1 } as any
        const p = await preview({
            aiModel: 'reverse_proxy',
            customURL: 'https://p.example/v1/chat/completions',
            formated: [
                { role: 'system', content: 'A' },
                { role: 'user', content: 'U' },
                { role: 'system', content: 'B' },
            ],
        })
        expect(p.body.messages).toEqual([
            { role: 'user', content: 'U' },
            { role: 'system', content: 'A\nB' },
        ])
        expect(p.body.mode).toBe('chat')
        expect(p.body.extra).toBe(1)
        expect(p.body).not.toHaveProperty('skip')
    })

    it('인레이 그림을 지원하는 모델은 gpt 가 아니면 logit_bias 를 뺀다 (requests.ts:499-510)', async () => {
        const kit2 = makeDeps({}, { supportsInlayImage: () => true })
        const api2 = createOpenAIRequests(kit2.deps)
        const body = async (aiModel: string) => JSON.parse((await api2.requestOpenAI(chatArg({ aiModel, bias: { 1: 5 } }))).result as string).body
        expect(await body('gpt4o')).toHaveProperty('logit_bias')
        expect(await body('claude')).not.toHaveProperty('logit_bias')
    })

    it('추가 매개변수: header:: 와 본문 키를 적용하고, 스트리밍이 아니면 stream 을 false 로 되돌린다 (requests.ts:576-582, shared.ts:47-77)', async () => {
        kit.db.applyAdditionalParamsToAll = true
        kit.db.additionalParams = [['header::X-A', '1'], ['stream', 'true'], ['extra', 'json::{"k":2}']]
        const p = await preview()
        expect(p.headers['X-A']).toBe('1')
        expect(p.body.stream).toBe(false)
        expect(p.body.extra).toEqual({ k: 2 })
    })

    it('multiGen 은 n 을 genTime 으로 하고, 도구와 함께면 실패한다 (requests.ts:565-575)', async () => {
        kit.db.genTime = 3
        const p = await preview({ multiGen: true })
        expect(p.body.n).toBe(3)
        const res = await api.requestOpenAI(chatArg({ multiGen: true, tools: [{ name: 't', description: '', inputSchema: {} }] }))
        expect(res).toEqual({ type: 'fail', result: 'MultiGen mode cannot be used with tool calls. Please disable one of them.' })
    })

    it('Mistral 형식: 같은 역할은 합치고 system 은 user 로 접는다 (requests.ts:229-346)', async () => {
        const mistral = chatModel({ format: LLMFormat.Mistral, parameters: ['temperature', 'presence_penalty', 'frequency_penalty', 'top_p'] })
        const result = await api.requestOpenAI(chatArg({
            aiModel: 'mistral-large',
            modelInfo: mistral,
            formated: [
                { role: 'system', content: 'A' },
                { role: 'system', content: 'B' },
                { role: 'user', content: 'C' },
                { role: 'system', content: 'D' },
                { role: 'assistant', content: 'E' },
                { role: 'system', content: 'F' },
            ],
        }))
        const p = JSON.parse(result.result as string)
        expect(p.url).toBe('https://api.mistral.ai/v1/chat/completions')
        expect(p.headers).toEqual({ Authorization: 'Bearer mistral-key' })
        expect(p.body.model).toBe('mistral-large')
        expect(p.body.safe_prompt).toBe(false)
        expect(p.body.max_tokens).toBe(321)
        expect(p.body.messages).toEqual([
            { role: 'system', content: 'A\nB' },
            { role: 'user', content: 'C\nSystem:D' },
            { role: 'assistant', content: 'E' },
            { role: 'user', content: 'System:F' },
        ])
    })

    it('Mistral 형식 응답: 성공, 형식이 다르면 실패, 오류 메시지 (requests.ts:315-345)', async () => {
        const mistral = chatModel({ format: LLMFormat.Mistral })
        const arg = () => chatArg({ aiModel: 'm', modelInfo: mistral, previewBody: false })
        kit.globalFetch.mockResolvedValueOnce(okResponse({ choices: [{ message: { content: 'hello' } }] }))
        expect(await api.requestOpenAI(arg())).toEqual({ type: 'success', result: 'hello' })
        expect(kit.globalFetch.mock.calls[0][1]).toMatchObject({ interceptor: 'mistral', headers: { Authorization: 'Bearer mistral-key' } })
        kit.globalFetch.mockResolvedValueOnce(okResponse({ nope: 1 }))
        expect(await api.requestOpenAI(arg())).toEqual({ type: 'fail', result: 'HTTP {"nope":1}' })
        kit.globalFetch.mockResolvedValueOnce({ ok: false, data: { error: { message: 'bad' } }, headers: {}, status: 400 })
        expect(await api.requestOpenAI(arg())).toEqual({ type: 'fail', result: 'HTTP bad' })
        kit.globalFetch.mockResolvedValueOnce({ ok: false, data: { z: 1 }, headers: {}, status: 400 })
        expect(await api.requestOpenAI(arg())).toEqual({ type: 'fail', result: 'HTTP {"z":1}' })
    })
})

describe('requestOpenAI 일반 응답', () => {
    beforeEach(() => setup())

    it('글을 돌려주고 globalFetch 에 interceptor 와 본문을 넘긴다 (requests.ts:663, 676-684, 872-877)', async () => {
        kit.globalFetch.mockResolvedValueOnce(okResponse({ choices: [{ message: { content: 'hi' } }] }))
        const res = await api.requestOpenAI(chatArg({ previewBody: false, chatId: 'c1' }))
        expect(res).toEqual({ type: 'success', result: 'hi' })
        const [url, arg] = kit.globalFetch.mock.calls[0]
        expect(url).toBe('https://api.openai.com/v1/chat/completions')
        expect(arg).toMatchObject({ interceptor: 'openai_basic', chatId: 'c1', headers: { Authorization: 'Bearer openai-key' } })
        expect((arg!.body as any).model).toBe('gpt-4o')
    })

    it('completions 형식의 text 와 reasoning_content, openrouter reasoning 을 Thoughts 로 붙인다 (requests.ts:686-727)', async () => {
        kit.globalFetch.mockResolvedValueOnce(okResponse({ choices: [{ text: 'plain' }] }))
        expect((await api.requestOpenAI(chatArg({ previewBody: false }))).result).toBe('plain')
        kit.globalFetch.mockResolvedValueOnce(okResponse({ choices: [{ message: { content: 'hi', reasoning_content: 'R' } }] }))
        expect((await api.requestOpenAI(chatArg({ previewBody: false }))).result).toBe('<Thoughts>\nR\n</Thoughts>\nhi')
        kit.globalFetch.mockResolvedValueOnce(okResponse({ choices: [{ message: { content: 'hi', reasoning: 'OR' } }] }))
        expect((await api.requestOpenAI(chatArg({ previewBody: false }))).result).toBe('<Thoughts>\nOR\n</Thoughts>\nhi')
    })

    it('deepSeekThinkingOutput 이면 </think> 앞을 Thoughts 로 옮긴다 (requests.ts:707-717)', async () => {
        kit.globalFetch.mockResolvedValueOnce(okResponse({ choices: [{ message: { content: '<think>why</think>answer' } }] }))
        const res = await api.requestOpenAI(chatArg({ previewBody: false, modelInfo: chatModel({ flags: [LLMFlags.deepSeekThinkingOutput] }) }))
        expect(res.result).toBe('<Thoughts>\nwhy\n</Thoughts>\nanswer')
    })

    it('multiGen 응답은 multiline 으로 돌려준다 (requests.ts:851-870)', async () => {
        kit.globalFetch.mockResolvedValueOnce(okResponse({ choices: [{ message: { content: 'a' } }, { message: { content: null } }] }))
        const res = await api.requestOpenAI(chatArg({ previewBody: false, multiGen: true }))
        expect(res).toEqual({ type: 'multiline', result: [['char', 'a'], ['char', '']] })
    })

    it('오류 응답: error.message 가 있으면 그것, 없으면 전체 데이터 (requests.ts:887-897)', async () => {
        kit.globalFetch.mockResolvedValueOnce({ ok: false, data: { error: { message: 'limit' } }, headers: {}, status: 429 })
        expect(await api.requestOpenAI(chatArg({ previewBody: false }))).toEqual({ type: 'fail', result: 'HTTP limit' })
        kit.globalFetch.mockResolvedValueOnce({ ok: false, data: { x: 1 }, headers: {}, status: 500 })
        expect(await api.requestOpenAI(chatArg({ previewBody: false }))).toEqual({ type: 'fail', result: 'HTTP {"x":1}' })
        kit.globalFetch.mockResolvedValueOnce(okResponse({ nochoices: true }))
        expect(await api.requestOpenAI(chatArg({ previewBody: false }))).toEqual({ type: 'fail', result: 'HTTP {"nochoices":true}' })
    })

    it('도구 호출: 도구를 실행하고 같은 본문에 tool 메시지를 덧붙여 다시 보낸 뒤 이어 붙인다 (requests.ts:731-849)', async () => {
        kit.callTool.mockResolvedValueOnce([{ type: 'text', text: 'tool result' }])
        kit.globalFetch
            .mockResolvedValueOnce(okResponse({ choices: [{ message: { role: 'assistant', content: 'thinking', tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'lookup', arguments: '{"q":"x"}' } }] } }] }))
            .mockResolvedValueOnce(okResponse({ choices: [{ message: { content: 'final' } }] }))
        const res = await api.requestOpenAI(chatArg({
            previewBody: false,
            tools: [{ name: 'lookup', description: 'D', inputSchema: { type: 'object' } }],
        }))
        expect(res).toEqual({ type: 'success', result: 'thinking\n\n\n\nfinal' })
        expect(kit.callTool).toHaveBeenCalledWith('lookup', { q: 'x' })
        expect(kit.globalFetch).toHaveBeenCalledTimes(2)
        const messages = (kit.globalFetch.mock.calls[1][1]!.body as any).messages
        expect(messages.at(-2)).toMatchObject({ role: 'assistant', tool_calls: [{ id: 'call_1' }] })
        expect(messages.at(-1)).toEqual({ role: 'tool', content: 'tool result', tool_call_id: 'call_1' })
    })

    it('도구 호출 + rememberToolUsage: 호출 기록 문자열을 결과 뒤에 붙인다, simplifiedToolUse 는 앞 글을 뺀다 (requests.ts:786-795, 832-833)', async () => {
        kit.db.simplifiedToolUse = true
        kit.callTool.mockResolvedValueOnce([{ type: 'text', text: 'tr' }])
        kit.globalFetch
            .mockResolvedValueOnce(okResponse({ choices: [{ message: { content: 'ignored', tool_calls: [{ id: 'k', type: 'function', function: { name: 'lookup', arguments: '{}' } }] } }] }))
            .mockResolvedValueOnce(okResponse({ choices: [{ message: { content: 'final' } }] }))
        const res = await api.requestOpenAI(chatArg({
            previewBody: false,
            rememberToolUsage: true,
            tools: [{ name: 'lookup', description: 'D', inputSchema: {} }],
        }))
        expect(res).toEqual({ type: 'success', result: '<tool_call>k</tool_call>\n\nfinal' })
    })

    it('도구가 없거나 다시 보낸 요청이 실패하면 알리고 첫 결과만 돌려준다 (requests.ts:770-775, 835-840)', async () => {
        kit.globalFetch
            .mockResolvedValueOnce(okResponse({ choices: [{ message: { content: 'first', tool_calls: [{ id: 'k', type: 'function', function: { name: 'nope', arguments: '{}' } }] } }] }))
            .mockResolvedValueOnce({ ok: false, data: { error: { message: 'x' } }, headers: {}, status: 500 })
        const res = await api.requestOpenAI(chatArg({
            previewBody: false,
            tools: [{ name: 'lookup', description: 'D', inputSchema: {} }],
        }))
        expect(res).toEqual({ type: 'success', result: 'first\n\n' })
        expect(kit.alertError).toHaveBeenCalledWith('Failed to fetch model response after tool execution')
        const messages = (kit.globalFetch.mock.calls[1][1]!.body as any).messages
        expect(messages.at(-1)).toEqual({ role: 'tool', content: 'No tool found with name: nope', tool_call_id: 'k' })
    })

    it('다시 보낸 요청이 실패하면 requestRetrys 번 더 보낸다 (requests.ts:818-828)', async () => {
        kit.db.requestRetrys = 2
        kit.callTool.mockResolvedValueOnce([{ type: 'text', text: 'tr' }])
        kit.globalFetch
            .mockResolvedValueOnce(okResponse({ choices: [{ message: { content: 'first', tool_calls: [{ id: 'k', type: 'function', function: { name: 'lookup', arguments: '{}' } }] } }] }))
            .mockResolvedValue({ ok: false, data: { z: 1 }, headers: {}, status: 500 })
        await api.requestOpenAI(chatArg({ previewBody: false, tools: [{ name: 'lookup', description: 'D', inputSchema: {} }] }))
        expect(kit.globalFetch).toHaveBeenCalledTimes(1 + 3)
    })
})

describe('requestOpenAI 스트리밍', () => {
    beforeEach(() => setup())

    const delta = (content: string, extra: any = {}) => `data: {"choices":[{"index":0,"delta":{"content":${JSON.stringify(content)}${extra.more ?? ''}}}]}\n\n`

    it('stream=true 로 fetchNative 에 POST 하고 조각을 이어 붙인 글을 흘려 준다 (requests.ts:587-650, 972-1136)', async () => {
        kit.fetchNative.mockResolvedValueOnce(sseResponse([delta('Hel'), delta('lo'), 'data: [DONE]\n\n']))
        const res = await api.requestOpenAI(chatArg({ previewBody: false, useStreaming: true, chatId: 'c1' }))
        expect(res.type).toBe('streaming')
        const [url, arg] = kit.fetchNative.mock.calls[0]
        expect(url).toBe('https://api.openai.com/v1/chat/completions')
        expect(arg).toMatchObject({ method: 'POST', interceptor: 'openai_streaming', chatId: 'c1' })
        expect(JSON.parse(arg.body as string).stream).toBe(true)
        const chunks = await collectStream(res.result as ReadableStream<Record<string, string>>)
        expect(chunks.at(-1)).toEqual({ '0': 'Hello' })
        expect(kit.fetchLogs[0]).toMatchObject({ response: 'Streaming', success: true, status: 200 })
    })

    it('200 이 아니거나 event-stream 이 아니면 본문을 실패 글로 돌려준다 (requests.ts:620-632)', async () => {
        kit.fetchNative.mockResolvedValueOnce(new Response('nope', { status: 401 }))
        expect(await api.requestOpenAI(chatArg({ previewBody: false, useStreaming: true }))).toEqual({ type: 'fail', result: 'nope' })
        kit.fetchNative.mockResolvedValueOnce(new Response('html', { status: 200, headers: { 'Content-Type': 'text/html' } }))
        expect(await api.requestOpenAI(chatArg({ previewBody: false, useStreaming: true }))).toEqual({ type: 'fail', result: 'html' })
    })

    it('스트리밍 미리보기는 stream=true 본문을 돌려준다 (requests.ts:599-608)', async () => {
        const p = await preview({ useStreaming: true })
        expect(p.body.stream).toBe(true)
        expect(kit.fetchNative).not.toHaveBeenCalled()
    })

    it('reasoning_content 조각은 Thoughts 로 앞에 붙는다 (requests.ts:1091-1095, 1119-1127)', async () => {
        kit.fetchNative.mockResolvedValueOnce(sseResponse([
            'data: {"choices":[{"index":0,"delta":{"reasoning_content":"T"}}]}\n\n',
            delta('A'),
            'data: [DONE]\n\n',
        ]))
        const res = await api.requestOpenAI(chatArg({ previewBody: false, useStreaming: true }))
        const chunks = await collectStream(res.result as ReadableStream<Record<string, string>>)
        expect(chunks.at(-1)).toEqual({ '0': '<Thoughts>\nT\n</Thoughts>\nA' })
    })

    it('multiGen 은 choice.index 별로 모은다 (requests.ts:1040-1046)', async () => {
        kit.fetchNative.mockResolvedValueOnce(sseResponse([
            'data: {"choices":[{"index":0,"delta":{"content":"a"}},{"index":1,"delta":{"content":"b"}}]}\n\n',
        ]))
        const res = await api.requestOpenAI(chatArg({ previewBody: false, useStreaming: true, multiGen: true }))
        const stream = res.result as ReadableStream<Record<string, string>>
        const chunks = await collectStream(stream)
        // wrapToolStream 은 "0" 만 내보낸다
        expect(chunks.at(-1)).toEqual({ '0': 'a' })
    })

    it('스트리밍 도구 호출: 도구를 실행하고 같은 본문에 이어 openai_tool 로 다시 받아 이어 붙인다 (requests.ts:1138-1317)', async () => {
        kit.callTool.mockResolvedValueOnce([{ type: 'text', text: 'streamed tool result' }])
        kit.fetchNative
            .mockResolvedValueOnce(sseResponse([
                'data: {"choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"id":"call_1","function":{"name":"lookup","arguments":"{\\"q\\":"}}]}}]}\n\n',
                'data: {"choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\\"x\\"}"}}]}}]}\n\n',
            ]))
            .mockResolvedValueOnce(sseResponse([delta('final'), 'data: [DONE]\n\n']))
        const res = await api.requestOpenAI(chatArg({
            previewBody: false,
            useStreaming: true,
            tools: [{ name: 'lookup', description: 'D', inputSchema: {} }],
        }))
        const chunks = await collectStream(res.result as ReadableStream<Record<string, string>>)
        expect(chunks.at(-1)).toEqual({ '0': 'final' })
        expect(kit.callTool).toHaveBeenCalledWith('lookup', { q: 'x' })
        expect(kit.fetchNative).toHaveBeenCalledTimes(2)
        expect(kit.fetchNative.mock.calls[1][1]).toMatchObject({ method: 'POST', interceptor: 'openai_tool' })
        const body = JSON.parse(kit.fetchNative.mock.calls[1][1].body as string)
        expect(body.messages.at(-2)).toEqual({ role: 'assistant', content: '', tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'lookup', arguments: '{"q":"x"}' } }] })
        expect(body.messages.at(-1)).toEqual({ role: 'tool', content: 'streamed tool result', tool_call_id: 'call_1' })
    })

    it('스트리밍 도구 호출 후 다시 받기가 계속 실패하면 알리고 닫는다 (requests.ts:1294-1297)', async () => {
        kit.callTool.mockResolvedValueOnce([{ type: 'text', text: 'r' }])
        kit.fetchNative
            .mockResolvedValueOnce(sseResponse([
                'data: {"choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"id":"c","function":{"name":"lookup","arguments":"{}"}}]}}]}\n\n',
            ]))
            .mockResolvedValue(new Response('x', { status: 500, headers: { 'Content-Type': 'text/plain' } }))
        const res = await api.requestOpenAI(chatArg({ previewBody: false, useStreaming: true, tools: [{ name: 'lookup', description: 'D', inputSchema: {} }] }))
        await collectStream(res.result as ReadableStream<Record<string, string>>)
        expect(kit.alertError).toHaveBeenCalledWith('Failed to fetch model response after tool execution')
        expect(kit.fetchNative).toHaveBeenCalledTimes(2)
    })
})

describe('requestOpenAILegacyInstruct', () => {
    beforeEach(() => setup({ PresensePenalty: 50, frequencyPenalty: 20 }))

    it('프롬프트 모양, 본문, 머리를 원본대로 만든다 (requests.ts:900-956)', async () => {
        kit.globalFetch.mockResolvedValueOnce(okResponse({ choices: [{ text: 'x##\ny' }] }))
        const res = await api.requestOpenAILegacyInstruct(baseArg({
            aiModel: 'instruct',
            temperature: 0.4,
            chatId: 'c2',
            formated: [
                { role: 'system', content: '  S  ' },
                { role: 'user', content: 'U' },
                { role: 'assistant', content: 'A' },
                { role: 'function', content: 'F' },
                { role: 'user', content: '   ' },
            ],
        }))
        expect(res).toEqual({ type: 'success', result: 'xy' })
        const [url, arg] = kit.globalFetch.mock.calls[0]
        expect(url).toBe('https://api.openai.com/v1/completions')
        expect(arg!.headers).toEqual({ 'Content-Type': 'application/json', Authorization: 'Bearer openai-key' })
        expect(arg).toMatchObject({ chatId: 'c2' })
        expect(arg!.body).toEqual({
            model: 'gpt-3.5-turbo-instruct',
            prompt: '\n## Instruction\nS\n## User\nU\n## Assistant\nA\n## function\nF\n## Response\n',
            max_tokens: 321,
            temperature: 0.4,
            top_p: 1,
            stop: ['User:', ' User:', 'user:', ' user:'],
            presence_penalty: 0.5,
            frequency_penalty: 0.2,
        })
    })

    it('미리보기는 지원하지 않는다고 답하고, 실패는 언어 문구와 데이터를 붙인다 (requests.ts:924-931, 958-963)', async () => {
        const res = await api.requestOpenAILegacyInstruct(baseArg({ previewBody: true }))
        expect(JSON.parse(res.result as string)).toEqual({ error: 'This model is not supported in preview mode' })
        kit.globalFetch.mockResolvedValueOnce({ ok: false, data: { e: 1 }, headers: {}, status: 400 })
        expect(await api.requestOpenAILegacyInstruct(baseArg())).toEqual({ type: 'fail', result: 'HTTP {"e":1}' })
    })

    it('arg 의 페널티와 주소, 키가 설정보다 먼저다 (requests.ts:940-951)', async () => {
        kit.globalFetch.mockResolvedValueOnce(okResponse({ choices: [{ text: 't' }] }))
        await api.requestOpenAILegacyInstruct(baseArg({ PresensePenalty: 0.9, frequencyPenalty: 0.8, customURL: 'https://c.example/completions', key: 'K' }))
        const [url, arg] = kit.globalFetch.mock.calls[0]
        expect(url).toBe('https://c.example/completions')
        expect(arg!.headers!.Authorization).toBe('Bearer K')
        expect((arg!.body as any).presence_penalty).toBe(0.9)
        expect((arg!.body as any).frequency_penalty).toBe(0.8)
    })
})
