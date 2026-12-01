import { describe, expect, it } from 'vitest'
import { LLMFormat } from '../../../../domain/llm'
import { baseArg, makeKit, makeModel } from '../requestDeps.testkit'
import type { TestKit } from '../requestDeps.testkit'
import { requestCohere } from './cohere'
import { requestHorde } from './horde'
import { requestKobold } from './kobold'
import { requestNovelAI } from './novelAI'
import { requestNovelList } from './novelList'
import { requestOoba, requestOobaLegacy } from './ooba'
import { requestOllama } from './ollama'
import { requestPlugin } from './plugin'
import type { RequestDataArgumentExtended } from '../types'

function ext(kit: TestKit, over: Partial<RequestDataArgumentExtended> = {}): RequestDataArgumentExtended {
    return {
        ...baseArg(),
        aiModel: 'm',
        modelInfo: makeModel(),
        maxTokens: 300,
        temperature: 0.8,
        mode: 'model',
        continue: false,
        biasString: [],
        useStreaming: false,
        ...over,
    }
}

const okFetch = (data: any) => ({ ok: true, data, headers: {}, status: 200 })
const badFetch = (data: any) => ({ ok: false, data, headers: {}, status: 400 })

describe('requestNovelAI (원본 request.ts:539-648)', () => {
    it('kayra 요청 본문·머리·주소와 결과', async () => {
        const kit = makeKit()
        kit.globalFetchResults = [okFetch({ output: 'out' })]
        const r = await requestNovelAI(kit.deps, ext(kit, { aiModel: 'novelai_kayra', biasString: [['ab', 5]], chatId: 'c1' }))
        expect(r).toEqual({ type: 'success', result: 'U[Char]out' })
        const call = kit.fetchCalls[0]
        expect(call.url).toBe('https://text.novelai.net/ai/generate')
        expect(call.arg!.headers).toEqual({ Authorization: 'Bearer nai-token' })
        expect(call.arg!.chatId).toBe('c1')
        expect(call.arg!.body).toEqual({
            input: 'NAI[Char|false]',
            model: 'kayra-v1',
            parameters: {
                temperature: 0.8, max_length: 300, min_length: 1,
                top_k: 1, top_p: 2, top_a: 3, tail_free_sampling: 4,
                repetition_penalty: 5, repetition_penalty_range: 6, repetition_penalty_slope: 7,
                repetition_penalty_frequency: 8, repetition_penalty_presence: 9,
                generate_until_sentence: true, use_cache: false, use_string: true, return_full_text: false,
                prefix: 'vanilla', order: [6, 2, 3, 0, 4, 1, 5, 8], typical_p: 10,
                repetition_penalty_whitelist: [49256,49264,49231,49230,49287,85,49255,49399,49262,336,333,432,363,468,492,745,401,426,623,794,1096,2919,2072,7379,1259,2110,620,526,487,16562,603,805,761,2681,942,8917,653,3513,506,5301,562,5010,614,10942,539,2976,462,5189,567,2032,123,124,125,126,127,128,129,130,131,132,588,803,1040,49209,4,5,6,7,8,9,10,11,12],
                stop_sequences: [[49287], [49405]],
                bad_words_ids: [[60], [62]],
                logit_bias_exp: [{ sequence: [97, 98], bias: 5, ensure_sequence_finish: false, generate_once: true }],
                mirostat_lr: 1, mirostat_tau: 0, cfg_scale: 1, cfg_uc: '',
            },
        })
    })

    it('kayra 가 아니면 clio, NAIadventure 이면 theme_textadventure, arg.key 가 설정보다 우선', async () => {
        const kit = makeKit({ settings: { NAIadventure: true } })
        kit.globalFetchResults = [okFetch({ output: 'o' })]
        await requestNovelAI(kit.deps, ext(kit, { aiModel: 'novelai', key: 'K' }))
        const call = kit.fetchCalls[0]
        expect(call.url).toBe('https://api.novelai.net/ai/generate')
        expect((call.arg!.body as any).model).toBe('clio-v1')
        expect((call.arg!.body as any).parameters.prefix).toBe('theme_textadventure')
        expect(call.arg!.headers).toEqual({ Authorization: 'Bearer K' })
    })

    it('실패 응답과 output 없는 응답은 httpError + JSON', async () => {
        const kit = makeKit()
        kit.globalFetchResults = [badFetch('nope')]
        expect(await requestNovelAI(kit.deps, ext(kit))).toEqual({ type: 'fail', result: 'Error: error in request:"nope"' })
        kit.globalFetchResults = [okFetch({})]
        expect(await requestNovelAI(kit.deps, ext(kit))).toEqual({ type: 'fail', result: 'Error: error in request:{}' })
    })

    it('미리보기는 요청하지 않는다', async () => {
        const kit = makeKit()
        const r = await requestNovelAI(kit.deps, ext(kit, { previewBody: true }))
        expect(r).toEqual({ type: 'success', result: JSON.stringify({ error: 'This model is not supported in preview mode' }) })
        expect(kit.fetchCalls).toHaveLength(0)
    })
})

describe('requestOobaLegacy (원본 request.ts:650-787)', () => {
    it('blocking 요청: 본문·머리·결과', async () => {
        const kit = makeKit()
        kit.globalFetchResults = [okFetch({ results: [{ text: 't' }] })]
        const r = await requestOobaLegacy(kit.deps, ext(kit, { aiModel: 'ooba_x' }))
        expect(r).toEqual({ type: 'success', result: 'U[Char]t' })
        const call = kit.fetchCalls[0]
        expect(call.url).toBe('http://ooba.local:5000/api/v1/generate')
        expect(call.arg!.headers).toEqual({ 'X-API-KEY': 'mancer-key' })
        expect(call.arg!.body).toEqual({
            max_new_tokens: 300, do_sample: true, temperature: 0.8, top_p: 0.5, typical_p: 0.6,
            repetition_penalty: 1.1, encoder_repetition_penalty: 1.2, top_k: 30, min_length: 1,
            no_repeat_ngram_size: 2, num_beams: 3, penalty_alpha: 0.1, length_penalty: 1, early_stopping: false,
            truncation_length: 300, ban_eos_token: false, stopping_strings: ['STOP1', 'STOP2'], seed: -1,
            add_bos_token: true, topP: 0.9, prompt: 'TEMPLATE:sys|hello',
        })
    })

    it("textgen_webui 모델은 머리가 비고, localStopStrings 는 \\n 을 풀어 CBS 해석한다", async () => {
        const kit = makeKit({ settings: { localStopStrings: ['a\\nb'] } })
        kit.globalFetchResults = [okFetch({ results: [{}] })]
        const r = await requestOobaLegacy(kit.deps, ext(kit, { aiModel: 'textgen_webui' }))
        expect(kit.fetchCalls[0].arg!.headers).toEqual({})
        expect((kit.fetchCalls[0].arg!.body as any).stopping_strings).toEqual(['A\nB'])
        expect(r).toEqual({ type: 'success', result: 'U[Char]' })
    })

    it('결과 모양이 틀리면 httpError + 오류, 실패 응답은 httpError + JSON', async () => {
        const kit = makeKit()
        kit.globalFetchResults = [okFetch({})]
        const r = await requestOobaLegacy(kit.deps, ext(kit))
        expect(r.type).toBe('fail')
        expect((r as any).result.startsWith('Error: error in request:TypeError')).toBe(true)
        kit.globalFetchResults = [badFetch({ e: 1 })]
        expect(await requestOobaLegacy(kit.deps, ext(kit))).toEqual({ type: 'fail', result: 'Error: error in request:{"e":1}' })
    })

    it('미리보기', async () => {
        const kit = makeKit()
        const r = await requestOobaLegacy(kit.deps, ext(kit, { previewBody: true, aiModel: 'textgen_webui' }))
        expect(JSON.parse((r as any).result)).toMatchObject({ url: 'http://ooba.local:5000/api/v1/generate', headers: {} })
    })

    it('스트리밍: 소켓을 열어 본문을 보내고 누적 글을 내보낸다', async () => {
        const kit = makeKit()
        const p = requestOobaLegacy(kit.deps, ext(kit, { useStreaming: true }))
        kit.sockets[0].onopen!()
        const r = await p
        expect(kit.sockets[0].url).toBe('http://ooba.local:5005/api/v1/stream')
        expect(r.type).toBe('streaming')
        expect(JSON.parse(kit.sockets[0].sent[0]).prompt).toBe('TEMPLATE:sys|hello')
        const reader = (r as any).result.getReader()
        const s = kit.sockets[0]
        s.onmessage!({ data: JSON.stringify({ event: 'text_stream', text: 'a' }) })
        s.onmessage!({ data: JSON.stringify({ event: 'other' }) })
        s.onmessage!({ data: JSON.stringify({ event: 'text_stream', text: 'b' }) })
        s.onmessage!({ data: JSON.stringify({ event: 'stream_end' }) })
        expect(await reader.read()).toEqual({ done: false, value: 'a' })
        expect(await reader.read()).toEqual({ done: false, value: 'ab' })
        expect((await reader.read()).done).toBe(true)
        expect(s.closed).toBe(1)
    })

    it('스트리밍: 연결에 실패하면 안내 글로 실패하고 소켓을 닫는다', async () => {
        const kit = makeKit()
        const p = requestOobaLegacy(kit.deps, ext(kit, { useStreaming: true }))
        kit.sockets[0].onerror!()
        expect(await p).toEqual({ type: 'fail', result: "WebSocket connection failed to 'http://ooba.local:5005/api/v1/stream' failed!" })
        expect(kit.sockets[0].closed).toBe(1)
    })

    it('스트리밍: 연결이 열려도 이미 중단됐으면 중단 이유로 실패한다', async () => {
        const kit = makeKit()
        const ac = new AbortController()
        ac.abort('why')
        const p = requestOobaLegacy(kit.deps, ext(kit, { useStreaming: true, abortSignal: ac.signal }))
        kit.sockets[0].onopen!()
        expect(await p).toEqual({ type: 'fail', result: 'why' })
    })
})

describe('requestOoba (원본 request.ts:789-861)', () => {
    it('본문, 허용된 reverseProxyOobaArgs 만 덮어쓰고 나머지 키는 지운다', async () => {
        const kit = makeKit({ settings: { reverseProxyOobaArgs: { min_p: 0.1, top_p: null, temperature: 5, top_k: undefined } } })
        kit.globalFetchResults = [okFetch({ choices: [{ text: 'a##\nb' }] })]
        const r = await requestOoba(kit.deps, ext(kit))
        expect(r).toEqual({ type: 'success', result: 'ab' })
        expect(kit.fetchCalls[0].url).toBe('http://ooba.local:5000/v1/completions')
        expect(kit.fetchCalls[0].arg!.headers).toEqual({})
        expect(kit.fetchCalls[0].arg!.body).toEqual({
            prompt: 'TEMPLATE:sys|hello', presence_penalty: 0.1, frequency_penalty: 0.2, logit_bias: {},
            max_tokens: 300, stop: ['STOP1', 'STOP2'], min_p: 0.1,
        })
    })

    it('arg 의 PresensePenalty 가 있으면 설정보다 우선', async () => {
        const kit = makeKit()
        kit.globalFetchResults = [okFetch({ choices: [{}] })]
        await requestOoba(kit.deps, ext(kit, { PresensePenalty: 0.5, frequencyPenalty: 0.6 }))
        const b: any = kit.fetchCalls[0].arg!.body
        expect([b.presence_penalty, b.frequency_penalty, b.temperature, b.top_p]).toEqual([0.5, 0.6, 0.8, 0.9])
    })

    it('실패 응답과 미리보기', async () => {
        const kit = makeKit()
        kit.globalFetchResults = [badFetch('x')]
        expect(await requestOoba(kit.deps, ext(kit))).toEqual({ type: 'fail', result: 'Error: error in request:"x"' })
        const p = await requestOoba(kit.deps, ext(kit, { previewBody: true }))
        expect(JSON.parse((p as any).result).url).toBe('http://ooba.local:5000/v1/completions')
    })
})

describe('requestKobold (원본 request.ts:965-1032)', () => {
    it('주소 보정, 본문, 결과', async () => {
        const kit = makeKit()
        kit.globalFetchResults = [okFetch({ results: [{ text: 'kt' }] })]
        const r = await requestKobold(kit.deps, ext(kit))
        expect(r).toEqual({ type: 'success', result: 'kt' })
        const call = kit.fetchCalls[0]
        expect(call.url).toBe('http://kobold.local:5001/api/v1/generate')
        expect(call.arg!.method).toBe('POST')
        expect(call.arg!.headers).toEqual({ 'content-type': 'application/json' })
        expect(call.arg!.body).toEqual({
            prompt: 'TEMPLATE:sys|hello', max_length: 300, max_context_length: 4000, n: 1,
            temperature: 0.8, top_p: 0.9, rep_pen: 1.05, top_k: 40, top_a: 0.3,
        })
    })

    it('경로가 이미 있으면 그대로 두고, 실패는 noRetry', async () => {
        const kit = makeKit({ settings: { koboldURL: 'http://k/api/v1/generate' } })
        kit.globalFetchResults = [badFetch({ e: 1 })]
        const r = await requestKobold(kit.deps, ext(kit))
        expect(kit.fetchCalls[0].url).toBe('http://k/api/v1/generate')
        expect(r).toEqual({ type: 'fail', result: '{"e":1}', noRetry: true })
        kit.globalFetchResults = [badFetch('plain')]
        expect(await requestKobold(kit.deps, ext(kit))).toEqual({ type: 'fail', result: 'plain', noRetry: true })
    })

    it('추가 파라미터를 본문과 머리에 적용한다', async () => {
        const kit = makeKit({ settings: { aiModel: 'reverse_proxy', additionalParams: [['extra', '5'], ['header::X-A', 'b']] } })
        kit.globalFetchResults = [okFetch({ results: [{ text: 'k' }] })]
        await requestKobold(kit.deps, ext(kit, { aiModel: 'reverse_proxy' }))
        expect((kit.fetchCalls[0].arg!.body as any).extra).toBe(5)
        expect(kit.fetchCalls[0].arg!.headers).toEqual({ 'content-type': 'application/json', 'X-A': 'b' })
    })
})

describe('requestNovelList (원본 request.ts:1034-1116)', () => {
    it('본문과 multiline 결과', async () => {
        const kit = makeKit()
        kit.globalFetchResults = [okFetch({ data: ['DATA'] })]
        const r = await requestNovelList(kit.deps, ext(kit, { aiModel: 'novellist_damsel', biasString: [['x', 1.5], ['y', 2]] }))
        expect(r).toEqual({ type: 'multiline', result: [['char', 'Char:DATA']] })
        const call = kit.fetchCalls[0]
        expect(call.url).toBe('https://api.tringpt.com//api')
        expect(call.arg!.method).toBe('POST')
        expect(call.arg!.headers).toEqual({ Authorization: 'Bearer nl-key', 'Content-Type': 'application/json' })
        expect(call.arg!.body).toEqual({
            text: 'AIN[Char|false]', length: 300, temperature: 0.8, top_p: 1, top_k: 2, rep_pen: 3, top_a: 4,
            rep_pen_slope: 5, rep_pen_range: 6, typical_p: 7, badwords: 'bw', model: 'damsel',
            stoptokens: '「st', logit_bias: 'x<<|>>y', logit_bias_values: '1.5|2',
        })
    })

    it('damsel 이 아니면 supertrin, customURL 이 있으면 그 주소, 오류 글의 token 은 api key 로', async () => {
        const kit = makeKit()
        kit.globalFetchResults = [okFetch({ error: 'bad token' })]
        const r = await requestNovelList(kit.deps, ext(kit, { customURL: 'https://c' }))
        expect(kit.fetchCalls[0].url).toBe('https://c')
        expect((kit.fetchCalls[0].arg!.body as any).model).toBe('supertrin')
        expect(r).toEqual({ type: 'fail', result: 'bad api key' })
        kit.globalFetchResults = [badFetch('raw')]
        expect(await requestNovelList(kit.deps, ext(kit))).toEqual({ type: 'fail', result: 'raw' })
    })
})

describe('requestCohere (원본 request.ts:1230-1357)', () => {
    it('마지막 user 를 message 로, 맨 앞 system 을 preamble 로, 나머지를 chat_history 로', async () => {
        const kit = makeKit()
        kit.globalFetchResults = [okFetch({ text: 'ct' })]
        const arg = ext(kit, {
            aiModel: 'cohere-x',
            formated: [
                { role: 'system', content: 'sys' },
                { role: 'user', content: 'u1' },
                { role: 'assistant', content: 'a1' },
                { role: 'user', content: 'last' },
            ],
        })
        const r = await requestCohere(kit.deps, arg)
        expect(r).toEqual({ type: 'success', result: 'ct' })
        const call = kit.fetchCalls[0]
        expect(call.url).toBe('https://api.cohere.com/v1/chat')
        expect(call.arg!.method).toBe('POST')
        expect(call.arg!.headers).toEqual({ Authorization: 'Bearer co-key', 'Content-Type': 'application/json' })
        expect(call.arg!.body).toEqual({
            message: 'last',
            chat_history: [{ role: 'USER', message: 'u1' }, { role: 'CHATBOT', message: 'a1' }],
            temperature: 0.8, k: 40, p: 0.9, presence_penalty: 0.1, frequency_penalty: 0.2,
            safety_mode: 'NONE', preamble: 'sys',
        })
    })

    it('command-r 두 모델은 safety_mode 를 넣지 않고, 기록이 비면 message 에 system 을 붙인다', async () => {
        const kit = makeKit()
        kit.globalFetchResults = [okFetch({ text: 'x' })]
        await requestCohere(kit.deps, ext(kit, {
            aiModel: 'cohere-command-r-03-2024',
            formated: [{ role: 'system', content: 'S' }, { role: 'user', content: 'q' }],
        }))
        const b: any = kit.fetchCalls[0].arg!.body
        expect(b.safety_mode).toBeUndefined()
        expect(b.message).toBe('system: S')
        expect(b.preamble).toBeUndefined()
        expect(b.chat_history).toEqual([])
    })

    it('마지막이 user 가 아니면 user 를 만날 때까지 합치고, user 가 없으면 실패', async () => {
        const kit = makeKit()
        kit.globalFetchResults = [okFetch({ text: 'x' })]
        await requestCohere(kit.deps, ext(kit, {
            formated: [{ role: 'user', content: 'x' }, { role: 'user', content: 'q' }, { role: 'assistant', content: 'a' }],
        }))
        expect((kit.fetchCalls[0].arg!.body as any).message).toBe('\nqassistant: \na')
        expect((kit.fetchCalls[0].arg!.body as any).chat_history).toEqual([{ role: 'USER', message: 'x' }])
        // 원본 그대로: 합치다 메시지가 모두 비면 formated[0] 을 읽다가 TypeError
        await expect(requestCohere(kit.deps, ext(kit, {
            formated: [{ role: 'user', content: 'q' }, { role: 'assistant', content: 'a' }],
        }))).rejects.toThrow(TypeError)
        const r = await requestCohere(kit.deps, ext(kit, { formated: [{ role: 'assistant', content: 'a' }] }))
        expect(r).toEqual({ type: 'fail', result: 'Cohere requires a user message to generate a response' })
    })

    it('응답이 실패이거나 text 가 없으면 응답 JSON 으로 실패', async () => {
        const kit = makeKit()
        kit.globalFetchResults = [badFetch({ m: 1 })]
        expect(await requestCohere(kit.deps, ext(kit))).toEqual({ type: 'fail', result: '{"m":1}' })
        kit.globalFetchResults = [okFetch({ m: 2 })]
        expect(await requestCohere(kit.deps, ext(kit))).toEqual({ type: 'fail', result: '{"m":2}' })
    })
})

describe('requestHorde (원본 request.ts:1360-1467)', () => {
    const json = (v: any, status = 200) => new Response(JSON.stringify(v), { status })

    it('작업을 올리고 2초마다 확인해 결과를 돌려준다', async () => {
        const kit = makeKit()
        kit.rawFetchResponses = [json({ id: 'job1', message: '' }, 202), json({ is_possible: true, done: false }), json({ is_possible: true, done: true, generations: [{ text: 'gen' }] })]
        const r = await requestHorde(kit.deps, ext(kit, { aiModel: 'horde:::my-model' }))
        expect(r).toEqual({ type: 'success', result: 'U[Char]gen' })
        expect(kit.sleeps).toEqual([2000, 2000])
        const first = kit.rawFetchCalls[0]
        expect(first.input).toBe('https://stablehorde.net/api/v2/generate/text/async')
        expect(first.init!.method).toBe('POST')
        expect(first.init!.headers).toEqual({ 'content-type': 'application/json', apikey: '0000000000' })
        expect(JSON.parse(first.init!.body as string)).toEqual({
            prompt: 'TEMPLATE:sys|hello',
            params: { n: 1, max_context_length: 4100, max_length: 300, singleline: false, temperature: 0.8, top_k: 40, top_p: 0.9 },
            trusted_workers: false, workerslow_workers: true, _blacklist: false, dry_run: false,
            models: ['my-model', 'my-model', ' my-model', 'my-model '],
        })
        expect(kit.rawFetchCalls[1].input).toBe('https://stablehorde.net/api/v2/generate/text/status/job1')
    })

    it('auto 는 models 를 빼고, apiKey 가 3자 이상이면 그 키를 쓴다', async () => {
        const kit = makeKit({ settings: { hordeConfig: { apiKey: 'abc' } } })
        kit.rawFetchResponses = [json({ id: 'j' }, 202), json({ is_possible: true, done: true, generations: [{}] })]
        const r = await requestHorde(kit.deps, ext(kit, { aiModel: 'horde:::auto' }))
        expect(r).toEqual({ type: 'success', result: 'U[Char]' })
        expect((kit.rawFetchCalls[0].init!.headers as any).apikey).toBe('abc')
        expect(JSON.parse(kit.rawFetchCalls[0].init!.body as string).models).toBeUndefined()
    })

    it('접수가 202 가 아니면 응답 글로 실패', async () => {
        const kit = makeKit()
        kit.rawFetchResponses = [new Response('denied', { status: 403 })]
        expect(await requestHorde(kit.deps, ext(kit, { aiModel: 'horde:::m' }))).toEqual({ type: 'fail', result: 'denied' })
    })

    it('불가능한 요청은 작업을 지우고 noRetry 실패(경고 글 포함)', async () => {
        const kit = makeKit()
        kit.rawFetchResponses = [json({ id: 'j9', message: 'slow' }, 202), json({ is_possible: false })]
        const r = await requestHorde(kit.deps, ext(kit, { aiModel: 'horde:::m' }))
        expect(r).toEqual({ type: 'fail', result: 'Response not possiblewith slow', noRetry: true })
        const last = kit.rawFetchCalls.at(-1)!
        expect(last.input).toBe('https://stablehorde.net/api/v2/generate/text/status/j9')
        expect(last.init).toEqual({ method: 'DELETE' })
    })

    it('미리보기', async () => {
        const kit = makeKit()
        const r = await requestHorde(kit.deps, ext(kit, { previewBody: true, aiModel: 'horde:::m' }))
        expect(r).toEqual({ type: 'success', result: JSON.stringify({ error: 'Preview body is not supported for Horde' }) })
    })
})

describe('requestPlugin (원본 request.ts:863-948)', () => {
    it('플러그인 3.0 모델: 공급자에 파라미터를 넘기고 응답 모델 이름은 모델 ID', async () => {
        const kit = makeKit()
        let got: any
        ;(kit as any).pluginProviders.set('p1', async (a: any, signal: any) => { got = { a, signal }; return { success: true, content: 'txt' } })
        const ac = new AbortController()
        const r = await requestPlugin(kit.deps, ext(kit, { aiModel: 'pluginmodel:::p1', abortSignal: ac.signal }))
        expect(r).toEqual({ type: 'success', result: 'txt', model: 'pluginmodel:::p1' })
        expect(got.signal).toBe(ac.signal)
        expect(got.a).toEqual({
            prompt_chat: baseArg().formated, mode: 'model', bias: [], max_tokens: 300,
            frequency_penalty: 0.2, min_p: 0.02, presence_penalty: 0.1, repetition_penalty: 1.05,
            top_k: 40, top_p: 0.9, temperature: 0.8,
        })
    })

    it('공급자가 없으면 pluginProcess(1.0 경로)를 쓰고, 응답 모델 이름은 custom', async () => {
        const kit = makeKit()
        const r = await requestPlugin(kit.deps, ext(kit, { aiModel: 'custom' }))
        expect(r).toEqual({ type: 'fail', result: 'plugin provider not found', model: 'custom' })
    })

    it('공급자 응답: 비어 있으면 unknownModel, 글 스트림은 누적 조각으로, 실패의 스트림은 글로', async () => {
        const kit = makeKit()
        const providers = (kit as any).pluginProviders as Map<string, any>
        providers.set('e', async () => undefined)
        expect(await requestPlugin(kit.deps, ext(kit, { aiModel: 'pluginmodel:::e' })))
            .toEqual({ type: 'fail', result: 'Error: Unknown model selected', model: 'pluginmodel:::e' })

        providers.set('s', async () => ({
            success: true,
            content: new ReadableStream<string>({ start(c) { c.enqueue('a'); c.enqueue('b'); c.close() } }),
        }))
        const r = await requestPlugin(kit.deps, ext(kit, { aiModel: 'pluginmodel:::s' }))
        expect(r.type).toBe('streaming')
        const reader = (r as any).result.getReader()
        expect(await reader.read()).toEqual({ done: false, value: { 0: 'a' } })
        expect(await reader.read()).toEqual({ done: false, value: { 0: 'ab' } })
        expect((await reader.read()).done).toBe(true)

        providers.set('f', async () => ({ success: false, content: new ReadableStream<Uint8Array>({ start(c) { c.enqueue(new TextEncoder().encode('bad')); c.close() } }) as any }))
        expect(await requestPlugin(kit.deps, ext(kit, { aiModel: 'pluginmodel:::f' })))
            .toEqual({ type: 'fail', result: 'bad', model: 'pluginmodel:::f' })

        providers.set('n', async () => ({ success: true, content: undefined }))
        expect(await requestPlugin(kit.deps, ext(kit, { aiModel: 'pluginmodel:::n' })))
            .toEqual({ type: 'success', result: '', model: 'pluginmodel:::n' })
    })

    it('공급자가 던지면 Plugin Error 로 실패하고 오류를 기록한다', async () => {
        const kit = makeKit()
        ;(kit as any).pluginProviders.set('t', async () => { throw 'oops' })
        const r = await requestPlugin(kit.deps, ext(kit, { aiModel: 'pluginmodel:::t' }))
        expect(r).toEqual({ type: 'fail', result: 'Plugin Error from plug: "oops"', model: 'pluginmodel:::t' })
        expect(kit.logs.length).toBe(1)
    })

    it('미리보기', async () => {
        const kit = makeKit()
        const r = await requestPlugin(kit.deps, ext(kit, { aiModel: 'pluginmodel:::p', previewBody: true }))
        expect(r).toEqual({ type: 'success', result: JSON.stringify({ error: 'Plugin is not supported in preview mode' }) })
    })
})

describe('requestOllama (원본 request.ts:1118-1228)', () => {
    it('로컬 일반 요청: 본문, 클라이언트 설정, 생각 내용을 <Thoughts> 로 감싼 결과', async () => {
        const kit = makeKit()
        kit.ollamaResponse.value = { message: { thinking: 'th', content: 'c' } }
        const arg = ext(kit, {
            aiModel: 'ollama-hosted',
            formated: [{ role: 'system', content: 's' }, { role: 'function' as any, content: 'f' }, { role: 'user', content: 'u' }],
        })
        const r = await requestOllama(kit.deps, arg)
        expect(r).toEqual({ type: 'success', result: 'U[]<Thoughts>\nth\n</Thoughts>\n\nc', model: 'ollama-hosted' })
        expect(kit.ollamaCalls[0].options).toEqual({ host: 'http://ollama.local:11434', headers: undefined, fetch: undefined })
        expect(kit.ollamaCalls[0].body).toEqual({
            model: 'local-model', stream: false, think: undefined,
            messages: [{ role: 'system', content: 's' }, { role: 'user', content: 'u' }],
        })
    })

    it('생각 방식 설정이 think 에 들어간다(on/off/low/medium/high 외에는 비움)', async () => {
        for (const [mode, expected] of [['off', false], ['on', true], ['high', 'high'], ['auto', undefined]] as const) {
            const kit = makeKit({ settings: { ollamaThinkingMode: mode } })
            kit.ollamaResponse.value = { message: { content: 'c' } }
            await requestOllama(kit.deps, ext(kit, { aiModel: 'ollama-hosted' }))
            expect(kit.ollamaCalls[0].body.think).toBe(expected)
        }
    })

    it('스트리밍: 조각마다 누적한 글을 내보낸다', async () => {
        const kit = makeKit()
        kit.ollamaResponse.value = (async function* () {
            yield { message: { thinking: 't', content: '' } }
            yield { message: { content: 'x' } }
            yield { message: { content: 'y' } }
        })()
        const r = await requestOllama(kit.deps, ext(kit, { aiModel: 'ollama-hosted', useStreaming: true }))
        expect(r.type).toBe('streaming')
        expect(kit.ollamaCalls[0].body.stream).toBe(true)
        const reader = (r as any).result.getReader()
        const seen: string[] = []
        for (;;) { const { done, value } = await reader.read(); if (done) break; seen.push(value['0']) }
        expect(seen).toEqual(['<Thoughts>\nt\n</Thoughts>\n\n', '<Thoughts>\nt\n</Thoughts>\n\nx', '<Thoughts>\nt\n</Thoughts>\n\nxy'])
    })

    it('클라우드 + 일반 요청: 머리에 키를 넣고 주소는 ollama.com, fetch 는 원본 어댑터', async () => {
        const kit = makeKit()
        kit.ollamaResponse.value = { message: { content: 'c' } }
        await requestOllama(kit.deps, ext(kit, { aiModel: 'ollama-cloud' }))
        const o = kit.ollamaCalls[0]
        expect(o.options.host).toBe('https://ollama.com')
        expect(o.options.headers).toEqual({ Authorization: 'Bearer ollama-key' })
        expect(typeof o.options.fetch).toBe('function')
        expect(o.body.model).toBe('cloud-model')
    })

    it('클라우드 + OpenAI 호환: 주소·키·모델 ID 를 바꿔 requestOpenAI 로 넘긴다', async () => {
        const kit = makeKit({ settings: { ollamaRequestFormat: LLMFormat.OpenAICompatible } })
        const arg = ext(kit, { aiModel: 'ollama-cloud' })
        const r = await requestOllama(kit.deps, arg)
        expect(r).toEqual({ type: 'success', result: 'requestOpenAI' })
        expect(kit.providerCalls[0].arg).toMatchObject({ customURL: 'https://ollama.com/v1/chat/completions', key: 'ollama-key' })
        expect(kit.providerCalls[0].arg.modelInfo.internalID).toBe('cloud-model')
    })

    it('클라우드 + Response API', async () => {
        const kit = makeKit({ settings: { ollamaRequestFormat: LLMFormat.OpenAIResponseAPI } })
        await requestOllama(kit.deps, ext(kit, { aiModel: 'ollama-cloud' }))
        expect(kit.providerCalls[0].name).toBe('requestOpenAIResponseAPI')
        expect(kit.providerCalls[0].arg.customURL).toBe('https://ollama.com/v1/responses')
    })

    it('클라우드 + Anthropic: 모델 정보를 복사해 매개변수를 바꿔 requestClaude 로 넘긴다', async () => {
        const kit = makeKit({ settings: { ollamaRequestFormat: LLMFormat.Anthropic } })
        const arg = ext(kit, { aiModel: 'ollama-cloud' })
        const original = arg.modelInfo
        await requestOllama(kit.deps, arg)
        expect(kit.providerCalls[0].name).toBe('requestClaude')
        expect(kit.providerCalls[0].arg.customURL).toBe('https://ollama.com/v1/messages')
        expect(kit.providerCalls[0].arg.modelInfo.parameters).toEqual(['temperature', 'top_k', 'top_p'])
        expect(kit.providerCalls[0].arg.modelInfo.internalID).toBe('cloud-model')
        expect(original!.internalID).toBeUndefined()
    })

    it('미리보기', async () => {
        const kit = makeKit()
        const r = await requestOllama(kit.deps, ext(kit, { aiModel: 'ollama-hosted', previewBody: true }))
        expect(JSON.parse((r as any).result)).toMatchObject({ url: 'http://ollama.local:11434/api/chat', model: 'local-model', source: 'local', stream: false })
        expect(kit.ollamaCalls).toHaveLength(0)
    })
})
