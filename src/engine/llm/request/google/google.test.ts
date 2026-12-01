// 기대값은 원본 reference/src/ts/process/request/google.ts 를 읽어 구한 것이다.
import { webcrypto } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { LLMFlags, LLMFormat } from '../../../../domain/llm'
import type { toolCallData } from '../../../contracts/tools'
import { createGoogleRequests } from './index'
import { getTranStream } from './transformStream'
import { jsonResponse, makeArg, makeDb, makeDeps, makeModel, sseResponse } from './google.testkit'

const textReply = (text: string, extra: any = {}) => ({ candidates: [{ content: { parts: [{ text }] } }], ...extra })

describe('Gemini API 일반 요청', () => {
    it('주소·본문·머리가 원본과 같다 (google.ts:317-361, 530-562, 683-690)', async () => {
        const t = makeDeps({ responses: [jsonResponse(textReply('hi'))] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        const res = await requestGoogleCloudVertex(makeArg(makeModel()))
        expect(res).toEqual({ type: 'success', result: 'hi' })
        expect(t.fetches).toHaveLength(1)
        const f = t.fetches[0]
        expect(f.url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-test-internal:generateContent?key=DBKEY')
        expect(f.arg.method).toBe('POST')
        expect(f.arg.headers).toEqual({ 'Content-Type': 'application/json' })
        expect(f.arg.interceptor).toBe('gemini_base')
        const category = (c: string, th = 'BLOCK_NONE') => ({ category: c, threshold: th })
        expect(JSON.parse(f.arg.body as string)).toEqual({
            contents: [{ role: 'user', parts: [{ text: 'hello' }] }],
            generation_config: { maxOutputTokens: 100, temperature: 0.8 },
            safetySettings: [
                category('HARM_CATEGORY_SEXUALLY_EXPLICIT'),
                category('HARM_CATEGORY_HATE_SPEECH'),
                category('HARM_CATEGORY_HARASSMENT'),
                category('HARM_CATEGORY_DANGEROUS_CONTENT'),
                category('HARM_CATEGORY_CIVIC_INTEGRITY'),
            ],
            systemInstruction: { parts: [{ text: 'SYS' }] },
        })
    })

    it('arg.key 가 db 키보다 먼저 쓰인다', async () => {
        const t = makeDeps({ responses: [jsonResponse(textReply('x'))] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        await requestGoogleCloudVertex(makeArg(makeModel(), { key: 'ARGKEY' }))
        expect(t.fetches[0].url).toContain('?key=ARGKEY')
    })

    it('system 이 없으면 systemInstruction 을 뺀다 (google.ts:384-386)', async () => {
        const t = makeDeps({ responses: [jsonResponse(textReply('x'))] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        await requestGoogleCloudVertex(makeArg(makeModel(), { formated: [{ role: 'user', content: 'a' }] }))
        expect(JSON.parse(t.fetches[0].arg.body as string).systemInstruction).toBeUndefined()
    })

    it('noCivilIntegrity 는 마지막 범주를 빼고, geminiBlockOff 는 OFF 로 바꾼다 (google.ts:307-315)', async () => {
        const t = makeDeps({ responses: [jsonResponse(textReply('x'))] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        const model = makeModel({ flags: [LLMFlags.noCivilIntegrity, LLMFlags.geminiBlockOff] })
        await requestGoogleCloudVertex(makeArg(model))
        const safety = JSON.parse(t.fetches[0].arg.body as string).safetySettings
        expect(safety).toHaveLength(4)
        expect(safety.every((s: any) => s.threshold === 'OFF')).toBe(true)
        expect(safety.map((s: any) => s.category)).not.toContain('HARM_CATEGORY_CIVIC_INTEGRITY')
    })

    it('customURL 은 models/<id>:generateContent 와 key 를 붙인다 (google.ts:533-545)', async () => {
        const t = makeDeps({ responses: [jsonResponse(textReply('x')), sseResponse([textReply('s')])] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        await requestGoogleCloudVertex(makeArg(makeModel(), { customURL: 'https://proxy.example/v1beta' }))
        expect(t.fetches[0].url).toBe('https://proxy.example/v1beta/models/gemini-test-internal:generateContent?key=DBKEY')
        await requestGoogleCloudVertex(makeArg(makeModel(), { customURL: 'https://proxy.example/v1beta/', useStreaming: true }))
        expect(t.fetches[1].url).toBe('https://proxy.example/v1beta/models/gemini-test-internal:streamGenerateContent?key=DBKEY&alt=sse')
    })

    it('previewBody 는 요청을 보내지 않고 url, body, headers 를 돌려준다 (google.ts:570-579)', async () => {
        const t = makeDeps()
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        const res = await requestGoogleCloudVertex(makeArg(makeModel(), { previewBody: true }))
        expect(t.fetches).toHaveLength(0)
        expect(res.type).toBe('success')
        const parsed = JSON.parse(res.result as string)
        expect(parsed.url).toContain('generateContent?key=DBKEY')
        expect(parsed.headers).toEqual({ 'Content-Type': 'application/json' })
        expect(parsed.body.contents).toEqual([{ role: 'user', parts: [{ text: 'hello' }] }])
    })

    it('추가 매개변수를 본문과 머리에 적용한다 (google.ts:568)', async () => {
        const db = makeDb({ aiModel: undefined, additionalParams: [['header::x-a', 'b'], ['foo.bar', '3']], applyAdditionalParamsToAll: true })
        const t = makeDeps({ db, responses: [jsonResponse(textReply('x'))] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        await requestGoogleCloudVertex(makeArg(makeModel(), { aiModel: 'gemini-test' }))
        expect(t.fetches[0].arg.headers).toEqual({ 'Content-Type': 'application/json', 'x-a': 'b' })
        expect(JSON.parse(t.fetches[0].arg.body as string).foo).toEqual({ bar: 3 })
    })

    it('JSON 스키마를 켜면 response_schema 를 넣는다 (google.ts:524-528)', async () => {
        const t = makeDeps({ responses: [jsonResponse(textReply('x'))] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        await requestGoogleCloudVertex(makeArg(makeModel(), { schema: 'S' }))
        const gc = JSON.parse(t.fetches[0].arg.body as string).generation_config
        expect(gc.response_mime_type).toBe('application/json')
        expect(gc.response_schema).toEqual({ schema: 'S', excludes: ['$schema', 'additionalProperties'] })
    })

    it('도구 목록이 있으면 functionDeclarations 를 만든다 (google.ts:351-360)', async () => {
        const t = makeDeps({ responses: [jsonResponse(textReply('x'))] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        await requestGoogleCloudVertex(makeArg(makeModel(), {
            tools: [{ name: 'roll', description: 'd', inputSchema: { type: 'object', properties: { n: { type: 'number' } } } }],
        }))
        expect(JSON.parse(t.fetches[0].arg.body as string).tools).toEqual({
            functionDeclarations: [{ name: 'roll', description: 'd', parameters: { type: 'object', properties: { n: { type: 'number' } } } }],
        })
    })

    it('연속된 같은 역할은 합치고 system 은 앞 user 에 붙인다 (google.ts:107-119, 259-282)', async () => {
        const t = makeDeps({ responses: [jsonResponse(textReply('x'))] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        await requestGoogleCloudVertex(makeArg(makeModel(), {
            formated: [
                { role: 'system', content: 'S0' },
                { role: 'user', content: 'a' },
                { role: 'system', content: 'b' },
                { role: 'user', content: 'c' },
                { role: 'assistant', content: 'd' },
                { role: 'function', content: 'e' },
            ],
        }))
        expect(JSON.parse(t.fetches[0].arg.body as string).contents).toEqual([
            { role: 'user', parts: [{ text: 'a\nsystem:b\n\nc' }] },
            { role: 'model', parts: [{ text: 'd' }] },
            { role: 'user', parts: [{ text: 'function:e' }] },
        ])
    })

    it('모델이 받는 멀티모달만 inlineData 로 붙인다 (google.ts:67-91)', async () => {
        const t = makeDeps({ responses: [jsonResponse(textReply('x'))] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        await requestGoogleCloudVertex(makeArg(makeModel(), {
            formated: [{
                role: 'user', content: 'look', multimodals: [
                    { type: 'image', base64: 'data:image/png;base64,AAAA' },
                    { type: 'audio', base64: 'data:audio/wav;base64,BBBB' },
                ],
            }],
        }))
        expect(JSON.parse(t.fetches[0].arg.body as string).contents).toEqual([
            { role: 'user', parts: [{ text: 'look' }, { inlineData: { mimeType: 'image/png', data: 'AAAA' } }] },
        ])
    })

    it('저장된 서명은 모델이 같을 때만 thoughtSignature 로 붙인다 (google.ts:92-100)', async () => {
        const sig = (source: string) => Buffer.from(JSON.stringify({ source, sourceFormat: 5, signatures: [{ type: 'text', content: 'SIGTXT' }] })).toString('base64')
        const t = makeDeps({ db: makeDb({ saveSignatures: true }), responses: [jsonResponse(textReply('x'))] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        await requestGoogleCloudVertex(makeArg(makeModel(), {
            formated: [{
                role: 'user', content: 'u', multimodals: [
                    { type: 'signature', base64: sig('gemini-test-internal') },
                    { type: 'signature', base64: sig('other') },
                ],
            }],
        }))
        expect(JSON.parse(t.fetches[0].arg.body as string).contents).toEqual([
            { role: 'user', parts: [{ text: 'u' }, { thought: true, thoughtSignature: 'SIGTXT' }] },
        ])
    })

    it('thinking 설정을 thinkingConfig 로 감싼다 (google.ts:363-382)', async () => {
        const t = makeDeps({
            db: makeDb({ thinkingTokens: 1024 }),
            responses: [jsonResponse(textReply('x'))],
        })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        const model = makeModel({ flags: [LLMFlags.geminiThinking], parameters: ['temperature', 'thinking_tokens'] })
        await requestGoogleCloudVertex(makeArg(model))
        const gc = JSON.parse(t.fetches[0].arg.body as string).generation_config
        expect(gc.thinkingBudget).toBeUndefined()
        expect(gc.thinkingConfig).toEqual({ thinkingBudget: 1024, includeThoughts: true })
    })

    it('minimal 단계가 없는 모델은 minimal 을 low 로 바꾼다 (google.ts:374-381)', async () => {
        const run = async (flags: LLMFlags[]) => {
            const t = makeDeps({ db: makeDb({ reasoningEffort: -1 }), responses: [jsonResponse(textReply('x'))] })
            const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
            await requestGoogleCloudVertex(makeArg(makeModel({ flags, parameters: ['reasoning_effort'] })))
            return JSON.parse(t.fetches[0].arg.body as string).generation_config.thinkingConfig
        }
        expect(await run([LLMFlags.geminiThinking])).toEqual({ thinkingLevel: 'minimal', includeThoughts: true })
        expect(await run([LLMFlags.geminiThinking, LLMFlags.geminiThinkingNoMinimal])).toEqual({ thinkingLevel: 'low', includeThoughts: true })
    })

    it('오디오·그림 출력 모델은 스트리밍을 끄고 responseModalities 를 넣는다 (google.ts:388-399)', async () => {
        const t = makeDeps({ responses: [jsonResponse(textReply('x'))] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        await requestGoogleCloudVertex(makeArg(makeModel({ flags: [LLMFlags.hasImageOutput] }), { useStreaming: true }))
        expect(t.fetches[0].url).toContain(':generateContent?')
        expect(JSON.parse(t.fetches[0].arg.body as string).generation_config.responseModalities).toEqual(['TEXT', 'IMAGE'])
    })

    it('gptVisionQuality 가 high 면 mediaResolution 을 넣는다 (google.ts:405-407)', async () => {
        const t = makeDeps({ db: makeDb({ gptVisionQuality: 'high' }), responses: [jsonResponse(textReply('x'))] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        await requestGoogleCloudVertex(makeArg(makeModel()))
        expect(JSON.parse(t.fetches[0].arg.body as string).generation_config.mediaResolution).toBe('MEDIA_RESOLUTION_MEDIUM')
    })
})

describe('응답 처리', () => {
    it('생각 조각은 <Thoughts> 로 묶고 나머지는 \\n\\n 으로 잇는다 (google.ts:616-635)', async () => {
        const reply = { candidates: [{ content: { parts: [{ text: 't1', thought: true }, { text: 'a' }, { text: 'b' }] } }] }
        const t = makeDeps({ responses: [jsonResponse(reply)] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        const res = await requestGoogleCloudVertex(makeArg(makeModel()))
        expect(res).toEqual({ type: 'success', result: '<Thoughts>\n\nt1\n\n</Thoughts>\n\na\n\nb' })
    })

    it('여러 덩어리(배열) 응답도 이어 붙인다 (google.ts:785-790)', async () => {
        const t = makeDeps({ responses: [jsonResponse([textReply('a'), textReply('b')])] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        const res = await requestGoogleCloudVertex(makeArg(makeModel()))
        expect(res).toEqual({ type: 'success', result: 'a\n\nb' })
    })

    it('빈 응답은 실패다 (google.ts:942-947)', async () => {
        const t = makeDeps({ responses: [jsonResponse({ candidates: [] })] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        const res = await requestGoogleCloudVertex(makeArg(makeModel()))
        expect(res).toEqual({ type: 'fail', result: 'Got empty response: {"candidates":[]}' })
    })

    it('오류 응답은 본문과 상태를 담아 실패로 돌려준다 (google.ts:693-702)', async () => {
        const t = makeDeps({ responses: [new Response('boom', { status: 500 })] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        const res = await requestGoogleCloudVertex(makeArg(makeModel()))
        expect(res).toEqual({ type: 'fail', result: '"boom" (status: 500)' })
    })

    it('RESOURCE_EXHAUSTED 는 antiServerOverloads 가 꺼져 있으면 서버 오류 실패다 (google.ts:588-596)', async () => {
        const t = makeDeps({ responses: [new Response('RESOURCE_EXHAUSTED', { status: 429 })] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        const res = await requestGoogleCloudVertex(makeArg(makeModel()))
        expect(res).toEqual({ type: 'fail', result: '"RESOURCE_EXHAUSTED"', failByServerError: true })
    })

    it('RESOURCE_EXHAUSTED 는 antiServerOverloads 가 켜져 있으면 다시 요청한다 (google.ts:612)', async () => {
        const t = makeDeps({
            db: makeDb({ antiServerOverloads: true }),
            responses: [new Response('RESOURCE_EXHAUSTED', { status: 429 }), jsonResponse(textReply('ok'))],
        })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        const res = await requestGoogleCloudVertex(makeArg(makeModel()))
        expect(res).toEqual({ type: 'success', result: 'ok' })
        expect(t.fetches).toHaveLength(2)
    })

    it('usageMetadata 가 있으면 meta_gemini 로 가로채기를 부른다 (google.ts:764-778)', async () => {
        const t = makeDeps({ responses: [jsonResponse(textReply('x', { usageMetadata: { n: 1 }, modelStatus: 'ms' }))] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        await requestGoogleCloudVertex(makeArg(makeModel()))
        expect(t.interceptions).toEqual([{ body: { usageMetadata: { n: 1 }, modelStatus: 'ms', promptFeedback: undefined }, type: 'meta_gemini' }])
    })

    it('extractJson 은 JSON 스키마가 있을 때 조각마다 적용한다 (google.ts:617-622)', async () => {
        const t = makeDeps({ responses: [jsonResponse(textReply('raw'))] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        const res = await requestGoogleCloudVertex(makeArg(makeModel(), { schema: 'S', extractJson: 'a.b' }))
        expect(res).toEqual({ type: 'success', result: 'a.b:raw' })
    })
})

describe('이미지·오디오·서명 응답', () => {
    it('그림 응답은 인레이로 저장하고 {{inlayeddata::id}} 를 넣는다 (google.ts:734-747)', async () => {
        const reply = { candidates: [{ content: { parts: [{ text: 'cap' }, { inlineData: { mimeType: 'image/png', data: 'QUJD' } }] } }] }
        const t = makeDeps({ responses: [jsonResponse(reply)], uuids: ['img-1'] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        const res = await requestGoogleCloudVertex(makeArg(makeModel()))
        expect(t.inlayImages).toEqual([{ src: 'data:image/png;base64,QUJD', arg: { id: 'img-1' } }])
        expect(res).toEqual({ type: 'success', result: 'cap\n\n{{inlayeddata::img-1}}' })
    })

    it('그릴 수 없는 그림이면 오류로 끝난다 (AGENTS.md 고치는 원본 결함)', async () => {
        const reply = { candidates: [{ content: { parts: [{ inlineData: { mimeType: 'image/png', data: 'bad' } }] } }] }
        const t = makeDeps({ responses: [jsonResponse(reply)] })
        t.deps.inlay.writeInlayImage = async () => { throw new Error('cannot draw') }
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        await expect(requestGoogleCloudVertex(makeArg(makeModel()))).rejects.toThrow('cannot draw')
    })

    it('오디오 응답은 인레이 에셋으로 저장하되 본문에는 넣지 않는다 (google.ts:748-758)', async () => {
        const reply = { candidates: [{ content: { parts: [{ text: 'cap' }, { inlineData: { mimeType: 'audio/wav', data: 'QQ==' } }] } }] }
        const t = makeDeps({ responses: [jsonResponse(reply)], uuids: ['unused', 'aud-1'] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        const res = await requestGoogleCloudVertex(makeArg(makeModel()))
        expect(t.inlayAssets).toEqual([{
            id: 'aud-1',
            asset: { name: 'gemini-audio', type: 'audio', data: 'data:audio/wav;base64,QQ==', height: 0, width: 0, ext: 'wav' },
        }])
        expect(res).toEqual({ type: 'success', result: 'cap' })
    })

    it('saveSignatures 가 켜져 있으면 thoughtSignature 를 저장하고 본문 앞에 붙인다 (google.ts:721-732)', async () => {
        const reply = { candidates: [{ content: { parts: [{ text: 'answer', thoughtSignature: 'SIG' }] } }] }
        const t = makeDeps({ responses: [jsonResponse(reply)], uuids: ['sig-1'] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        const res = await requestGoogleCloudVertex(makeArg(makeModel(), { saveSignatures: true }))
        expect(t.savedSignatures).toEqual([{
            id: 'sig-1',
            sig: { source: 'gemini-test-internal', sourceFormat: LLMFormat.GoogleCloud, signatures: [{ type: 'text', content: 'answer' }] },
        }])
        expect(res).toEqual({ type: 'success', result: '{{inlayeddata::sig-1}}\n\nanswer' })
    })
})

describe('도구 호출 (일반 응답)', () => {
    const tools = [{ name: 'roll', description: 'd', inputSchema: { type: 'object', properties: {} } }]
    const callReply = { candidates: [{ content: { parts: [{ text: 'let me', }, { functionCall: { name: 'roll', args: { n: 2 } } }] } }] }

    it('도구를 실행하고 결과를 붙여 다시 요청한다 (google.ts:804-937)', async () => {
        const t = makeDeps({
            responses: [jsonResponse(callReply), jsonResponse(textReply('done'))],
            toolResults: { roll: [{ type: 'text', text: '{"v":4}' }, { type: 'image', data: '', mimeType: 'image/png' }] },
        })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        const res = await requestGoogleCloudVertex(makeArg(makeModel(), { tools }))
        expect(t.toolCalls).toEqual([{ name: 'roll', args: { n: 2 } }])
        expect(t.fetches).toHaveLength(2)
        expect(JSON.parse(t.fetches[1].arg.body as string).contents).toEqual([
            { role: 'user', parts: [{ text: 'hello' }] },
            { role: 'model', parts: [{ text: 'let me' }, { functionCall: { name: 'roll', args: { n: 2 } } }] },
            { parts: [{ functionResponse: { name: 'roll', response: { data: { v: 4 } } } }] },
        ])
        expect(res).toEqual({ type: 'success', result: 'let me\n\n\n\ndone' })
    })

    it('simplifiedToolUse 는 functionCall 만 넣고 응답 글은 빼고 돌려준다 (google.ts:809-821, 920)', async () => {
        const t = makeDeps({
            db: makeDb({ simplifiedToolUse: true }),
            responses: [jsonResponse(callReply), jsonResponse(textReply('done'))],
            toolResults: { roll: [{ type: 'text', text: 'plain' }] },
        })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        const res = await requestGoogleCloudVertex(makeArg(makeModel(), { tools }))
        expect(JSON.parse(t.fetches[1].arg.body as string).contents).toEqual([
            { role: 'user', parts: [{ text: 'hello' }] },
            { role: 'model', parts: [{ functionCall: { name: 'roll', args: { n: 2 } } }] },
            { parts: [{ functionResponse: { name: 'roll', response: { data: 'plain' } } }] },
        ])
        expect(res).toEqual({ type: 'success', result: '\n\ndone' })
    })

    it('없는 도구와 결과 없는 도구의 응답 글이 원본과 같다 (google.ts:849-857, 890-897)', async () => {
        const t = makeDeps({
            responses: [
                jsonResponse({ candidates: [{ content: { parts: [{ functionCall: { name: 'roll', args: {} } }, { functionCall: { name: 'ghost', args: {} } }] } }] }),
                jsonResponse(textReply('done')),
            ],
        })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        await requestGoogleCloudVertex(makeArg(makeModel(), { tools }))
        const contents = JSON.parse(t.fetches[1].arg.body as string).contents
        expect(contents[contents.length - 1]).toEqual({
            parts: [
                { functionResponse: { name: 'roll', response: 'No response from tool.' } },
                { functionResponse: { name: 'ghost', response: 'Tool ghost not found.' } },
            ],
        })
    })

    it('rememberToolUsage 면 부호화한 도구 호출을 결과에 붙인다 (google.ts:859-867)', async () => {
        const t = makeDeps({
            responses: [jsonResponse({ candidates: [{ content: { parts: [{ functionCall: { id: 'c1', name: 'roll', args: {} } }] } }] }), jsonResponse(textReply('done'))],
            toolResults: { roll: [{ type: 'text', text: 'x' }] },
        })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        const res = await requestGoogleCloudVertex(makeArg(makeModel(), { tools, rememberToolUsage: true }))
        expect(res).toEqual({ type: 'success', result: '\n\n<tool_call>c1\uF100roll</tool_call>\n\n\n\ndone' })
    })

    it('다음 요청이 계속 실패하면 지금까지의 결과만 돌려주고 알린다 (google.ts:907-927)', async () => {
        const t = makeDeps({
            db: makeDb({ requestRetrys: 1 }),
            responses: [jsonResponse(callReply), new Response('e1', { status: 500 }), new Response('e2', { status: 500 }), new Response('e3', { status: 500 })],
            toolResults: { roll: [{ type: 'text', text: 'x' }] },
        })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        const res = await requestGoogleCloudVertex(makeArg(makeModel(), { tools }))
        // attempt 1, 2 번 시도(requestRetrys 1 이면 attempt <= 1 인 동안 한 번 더). 마지막 응답은 쓰이지 않는다.
        expect(t.fetches.length).toBe(3)
        expect(t.alerts).toEqual(['Failed to fetch model response after tool execution'])
        expect(res).toEqual({ type: 'success', result: 'let me\n\n' })
    })

    it('이전 대화에 들어 있는 <tool_call> 을 functionCall/functionResponse 로 되살린다 (google.ts:138-256)', async () => {
        const decoded: Record<string, toolCallData> = {
            id1: { call: { id: 'id1', name: 'roll', arg: { n: 1 } }, response: [{ type: 'text', text: 'r1' }, { type: 'image', data: '', mimeType: 'image/png' }] },
        }
        const t = makeDeps({ decoded, responses: [jsonResponse(textReply('x'))] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        await requestGoogleCloudVertex(makeArg(makeModel(), {
            tools,
            formated: [
                { role: 'user', content: 'q' },
                { role: 'assistant', content: 'before <tool_call>id1\uF100roll</tool_call> after' },
            ],
        }))
        expect(JSON.parse(t.fetches[0].arg.body as string).contents).toEqual([
            { role: 'user', parts: [{ text: 'q' }] },
            { role: 'model', parts: [{ text: 'before' }, { functionCall: { name: 'roll', args: { n: 1 } } }] },
            { parts: [{ functionResponse: { name: 'roll', response: { data: ['r1'] } } }] },
            { role: 'model', parts: [{ text: 'after' }] },
        ])
    })
})

describe('스트리밍', () => {
    async function readAll(stream: ReadableStream<Record<string, string>>) {
        const out: Record<string, string>[] = []
        const reader = stream.getReader()
        while (true) {
            const { done, value } = await reader.read()
            if (done) break
            out.push(value)
        }
        return out
    }

    it('SSE 를 읽어 누적한 글을 내보낸다 (google.ts:637-681, 1288-1302)', async () => {
        const t = makeDeps({
            responses: [sseResponse([textReply('he'), textReply('llo')])],
        })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        const res = await requestGoogleCloudVertex(makeArg(makeModel(), { useStreaming: true }))
        expect(t.fetches[0].url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-test-internal:streamGenerateContent?key=DBKEY&alt=sse')
        expect(t.fetches[0].arg.interceptor).toBe('gemini_base_stream')
        expect(res.type).toBe('streaming')
        const chunks = await readAll((res as any).result)
        expect(chunks.length).toBeGreaterThan(0)
        expect(chunks[chunks.length - 1]['0']).toBe('hello')
    })

    it('상태가 200 이 아니면 본문을 글로 읽어 실패로 돌려준다 (google.ts:659-668)', async () => {
        const t = makeDeps({ responses: [new Response('bad request', { status: 400 })] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        const res = await requestGoogleCloudVertex(makeArg(makeModel(), { useStreaming: true }))
        expect(res).toEqual({ type: 'fail', result: 'bad request' })
    })

    it('스트림 안에서 도구를 실행하고 이어서 받는다 (google.ts:1108-1272)', async () => {
        const t = makeDeps({
            responses: [
                sseResponse([{ candidates: [{ content: { parts: [{ text: 'pre' }, { functionCall: { name: 'roll', args: { n: 1 } } }] } }] }]),
                sseResponse([textReply('after')]),
            ],
            toolResults: { roll: [{ type: 'text', text: 'T' }] },
        })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        const res = await requestGoogleCloudVertex(makeArg(makeModel(), {
            useStreaming: true,
            tools: [{ name: 'roll', description: 'd', inputSchema: { type: 'object', properties: {} } }],
        }))
        const chunks = await readAll((res as any).result)
        expect(t.toolCalls).toEqual([{ name: 'roll', args: { n: 1 } }])
        expect(t.fetches[1].arg.interceptor).toBe('gemini_tool')
        expect(JSON.parse(t.fetches[1].arg.body as string).contents).toEqual([
            { role: 'user', parts: [{ text: 'hello' }] },
            { role: 'model', parts: [{ text: 'pre' }, { functionCall: { name: 'roll', args: { n: 1 } } }] },
            { parts: [{ functionResponse: { name: 'roll', response: { data: 'T' } } }] },
        ])
        expect(t.fetchLogs).toEqual([{ body: expect.any(Object), response: 'Streaming', success: true, url: t.fetches[1].url, status: 200 }])
        expect(chunks.map((c) => c['0'])).toEqual(['pre', 'pre\n\n', 'pre\n\n\n\nafter'])
    })

    it('생각 조각은 streamGeminiThoughts 에 따라 묶는다 (google.ts:1288-1302)', async () => {
        const events = [{ candidates: [{ content: { parts: [{ text: 'th', thought: true }, { text: 'ans' }] } }] }]
        const t = makeDeps({ db: makeDb({ streamGeminiThoughts: true }), responses: [sseResponse(events)] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        const res = await requestGoogleCloudVertex(makeArg(makeModel(), { useStreaming: true }))
        const chunks = await readAll((res as any).result)
        expect(chunks[chunks.length - 1]['0']).toBe('<Thoughts>\n\nth\n\n</Thoughts>\n\nans')
    })

    it('getTranStream 은 [DONE] 에서 아무것도 내보내지 않고 서명 id 를 본문에 넣는다 (google.ts:990-1024)', async () => {
        const t = makeDeps({ uuids: ['s1'] })
        const ts = getTranStream(t.deps, { modelInfo: makeModel(), saveSignature: true })
        const writer = ts.writable.getWriter()
        const reader = ts.readable.getReader()
        const enc = new TextEncoder()
        const pending = reader.read()
        await writer.write(enc.encode(`data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: 'a', thoughtSignature: 'X' }] } }], usageMetadata: { u: 1 } })}\n`))
        const first = await pending
        expect(first.value).toMatchObject({ '0': 'a{{inlayeddata::s1}}', __sign_text: 'X', __usageMetadata: '{"u":1}' })
        expect(t.savedSignatures[0]).toMatchObject({ id: 's1', sig: { signatures: [{ type: 'text', content: 'a' }] } })
        const afterDone = reader.read()
        await writer.write(enc.encode('data: [DONE]\n'))
        await writer.close()
        expect((await afterDone).done).toBe(true)
    })
})

describe('Vertex AI', () => {
    const vertexModel = () => makeModel({ format: LLMFormat.VertexAIGemini, internalID: 'gemini-2.5-pro' })

    it('토큰이 살아 있으면 저장된 것을 쓰고 지역 주소로 보낸다 (google.ts:546-556, 510-521)', async () => {
        const t = makeDeps({ responses: [jsonResponse(textReply('x'))] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        await requestGoogleCloudVertex(makeArg(vertexModel()))
        expect(t.fetches[0].url).toBe('https://us-central1-aiplatform.googleapis.com/v1/projects/proj/locations/us-central1/publishers/google/models/gemini-2.5-pro:generateContent')
        expect(t.fetches[0].arg.headers).toEqual({ 'Content-Type': 'application/json', Authorization: 'Bearer TOKEN' })
    })

    it('스트리밍이면 ?alt=sse 를 붙인다', async () => {
        const t = makeDeps({ responses: [sseResponse([textReply('x')])] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        await requestGoogleCloudVertex(makeArg(vertexModel(), { useStreaming: true }))
        expect(t.fetches[0].url).toBe('https://us-central1-aiplatform.googleapis.com/v1/projects/proj/locations/us-central1/publishers/google/models/gemini-2.5-pro:streamGenerateContent?alt=sse')
    })

    it.each([['gemini-3-pro-preview'], ['gemini-3.5-flash'], ['gemini-3.8-flash-lite']])('%s 는 global 주소를 쓴다 (google.ts:413-417, 552)', async (id) => {
        const t = makeDeps({ responses: [jsonResponse(textReply('x'))] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        await requestGoogleCloudVertex(makeArg(makeModel({ format: LLMFormat.VertexAIGemini, internalID: id })))
        expect(t.fetches[0].url).toBe(`https://aiplatform.googleapis.com/v1/projects/proj/locations/global/publishers/google/models/${id}:generateContent`)
    })

    it('gemini-3.4-flash 는 지역 주소다', async () => {
        const t = makeDeps({ responses: [jsonResponse(textReply('x'))] })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        await requestGoogleCloudVertex(makeArg(makeModel({ format: LLMFormat.VertexAIGemini, internalID: 'gemini-3.4-flash' })))
        expect(t.fetches[0].url).toContain('https://us-central1-aiplatform.googleapis.com/')
    })

    it('토큰이 끝났는데 인증 정보가 없으면 알리고 실패로 돌려준다 (google.ts:511-515)', async () => {
        const t = makeDeps({ db: makeDb({ vertexAccessTokenExpires: 0 }) })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        const res = await requestGoogleCloudVertex(makeArg(vertexModel()))
        const msg = 'Vertex AI authentication information is missing or incomplete. Please check your settings.'
        expect(res).toEqual({ type: 'fail', result: msg })
        expect(t.alerts).toEqual([msg])
        expect(t.fetches).toHaveLength(0)
    })

    it('서비스 계정 키로 JWT 를 서명해 토큰을 받고 저장한다 (google.ts:419-508)', async () => {
        const pair = await webcrypto.subtle.generateKey(
            { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify'])
        const pkcs8 = Buffer.from(await webcrypto.subtle.exportKey('pkcs8', pair.privateKey)).toString('base64')
        const pem = `-----BEGIN PRIVATE KEY-----\n${pkcs8}\n-----END PRIVATE KEY-----\n`
        const t = makeDeps({
            db: makeDb({ vertexAccessTokenExpires: 0, vertexClientEmail: 'x@p.iam.gserviceaccount.com', vertexPrivateKey: pem }),
            subtle: webcrypto.subtle as SubtleCrypto,
            now: 1_700_000_000_500,
            responses: [jsonResponse({ access_token: 'NEWTOK' }), jsonResponse(textReply('x'))],
        })
        const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
        await requestGoogleCloudVertex(makeArg(vertexModel()))

        const tokenReq = t.fetches[0]
        expect(tokenReq.url).toBe('https://oauth2.googleapis.com/token')
        expect(tokenReq.arg.method).toBe('POST')
        expect(tokenReq.arg.headers).toEqual({ 'Content-Type': 'application/x-www-form-urlencoded' })
        const body = tokenReq.arg.body as string
        const prefix = 'grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion='
        expect(body.startsWith(prefix)).toBe(true)
        const [h, c, s] = body.slice(prefix.length).split('.')
        const fromB64Url = (v: string) => Buffer.from(v.replace(/-/g, '+').replace(/_/g, '/'), 'base64')
        expect(JSON.parse(fromB64Url(h).toString())).toEqual({ alg: 'RS256', typ: 'JWT' })
        expect(JSON.parse(fromB64Url(c).toString())).toEqual({
            iss: 'x@p.iam.gserviceaccount.com', iat: 1_700_000_000, exp: 1_700_003_600,
            scope: 'https://www.googleapis.com/auth/cloud-platform', aud: 'https://oauth2.googleapis.com/token',
        })
        const ok = await webcrypto.subtle.verify('RSASSA-PKCS1-v1_5', pair.publicKey, fromB64Url(s), new TextEncoder().encode(`${h}.${c}`))
        expect(ok).toBe(true)

        expect(t.fetches[1].arg.headers).toEqual({ 'Content-Type': 'application/json', Authorization: 'Bearer NEWTOK' })
        expect(t.db.vertexAccessToken).toBe('NEWTOK')
        expect(t.db.vertexAccessTokenExpires).toBe(1_700_000_000_500 + 3_500_000)
    })

    it('잘못된 이메일·키·토큰 응답은 원본 문구로 던진다 (google.ts:420-430, 486-501)', async () => {
        const run = async (db: any, responses: Response[] = [], subtle: any = webcrypto.subtle) => {
            const t = makeDeps({ db: makeDb({ vertexAccessTokenExpires: 0, ...db }), subtle, responses })
            const { requestGoogleCloudVertex } = createGoogleRequests(t.deps)
            return requestGoogleCloudVertex(makeArg(vertexModel()))
        }
        await expect(run({ vertexClientEmail: 'a@b.com', vertexPrivateKey: 'k' })).rejects.toThrow('Invalid Vertex client email. Must include gserviceaccount.com')
        await expect(run({ vertexClientEmail: 'a@x.gserviceaccount.com', vertexPrivateKey: 'k' })).rejects.toThrow('Invalid Vertex private key. Must include proper key markers.')
        await expect(run({ vertexClientEmail: 'a@x.gserviceaccount.com', vertexPrivateKey: 'k' }, [], null)).rejects.toThrow('Web Crypto API is not available in this environment. Please ensure you are using HTTPS.')
    })
})
