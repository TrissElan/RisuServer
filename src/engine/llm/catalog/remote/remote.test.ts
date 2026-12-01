import { describe, expect, it, vi } from 'vitest'
import type { FetchNativeArgs, GlobalFetchArgs, GlobalFetchResult, HttpClient } from '../../../../ports/http'
import { createHordeRemote } from './horde'
import { createNanoGPTRemote, toModelGridItem as nanoGrid } from './nanogpt'
import { createOllamaRemote, toModelGridItem as ollamaGrid } from './ollama'
import { createOpenRouterRemote, toModelGridItem as orGrid } from './openrouter'

type NativeCall = { url: string, arg: FetchNativeArgs }

function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), { status })
}

function fakeHttp(opts: {
    native?: (url: string, arg: FetchNativeArgs) => Promise<Response>
    global?: (url: string, arg?: GlobalFetchArgs) => Promise<GlobalFetchResult>
} = {}) {
    const nativeCalls: NativeCall[] = []
    const globalCalls: { url: string, arg?: GlobalFetchArgs }[] = []
    const http: HttpClient = {
        async fetchNative(url, arg) {
            nativeCalls.push({ url, arg })
            if (!opts.native) throw new Error('no native')
            return opts.native(url, arg)
        },
        async globalFetch(url, arg) {
            globalCalls.push({ url, arg })
            if (!opts.global) throw new Error('no global')
            return opts.global(url, arg)
        },
    }
    return { http, nativeCalls, globalCalls }
}

const orModels = {
    data: [
        { id: 'a/paid', name: 'Alpha: Paid Model', context_length: 1000, description: 'd',
          pricing: { prompt: '0.000001', completion: '0.000002', input_cache_read: '0.0000001' } },
        { id: 'b/free-small', name: 'Beta Free', context_length: 100, pricing: { prompt: '0', completion: '0' } },
        { id: 'c/free-big', name: 'Gamma: Free', context_length: 5000, pricing: { prompt: '0', completion: '0' } },
        { id: 'd/neg', name: 'Neg', context_length: 1, pricing: { prompt: '-1', completion: '-1' } },
    ],
}

describe('openrouter', () => {
    it('모델 요청의 주소·방식·헤더', async () => {
        const { http, nativeCalls } = fakeHttp({ native: async () => jsonResponse(orModels) })
        const r = createOpenRouterRemote({ getClientLanguage: () => 'en', http, settings: { openrouterKey: 'k1' } })
        await r.getOpenRouterModels()
        expect(nativeCalls).toHaveLength(1)
        expect(nativeCalls[0].url).toBe('https://openrouter.ai/api/v1/models')
        // 기대값은 reference/src/ts/model/openrouter.ts:59-61 (fetch(주소, { headers })). 원본에 method 가 없어 GET
        expect(nativeCalls[0].arg).toEqual({ method: 'GET', headers: { Authorization: 'Bearer k1', 'Content-Type': 'application/json' }, logFetch: false })
    })

    it('키는 호출할 때마다 읽는다', async () => {
        const { http, nativeCalls } = fakeHttp({ native: async () => jsonResponse(orModels) })
        const settings = { openrouterKey: 'k1' }
        const r = createOpenRouterRemote({ getClientLanguage: () => 'en', http, settings })
        settings.openrouterKey = 'k2'
        await r.getOpenRouterModels()
        expect(nativeCalls[0].arg.headers!.Authorization).toBe('Bearer k2')
    })

    it('응답 해석: 이름 나누기, 가격, 필터, 정렬', async () => {
        const { http } = fakeHttp({ native: async () => jsonResponse(orModels) })
        const r = createOpenRouterRemote({ getClientLanguage: () => 'en', http, settings: { openrouterKey: '' } })
        const list = await r.getOpenRouterModels()
        // 음수 가격은 걸러지고, 가격 오름차순(같으면 원래 순서)
        expect(list.map(m => m.id)).toEqual(['b/free-small', 'c/free-big', 'a/paid'])
        const paid = list.find(m => m.id === 'a/paid')!
        // (1e-6*3 + 2e-6)/4 = 1.25e-6
        expect(paid.price).toBeCloseTo(1.25e-6, 12)
        expect(paid.priceDisplay).toBe('$0.00125/1k')
        expect(paid.name).toBe('Alpha: Paid Model - $0.00125/1k')
        expect(paid.provider).toBe('Alpha')
        expect(paid.cleanName).toBe('Paid Model')
        expect(paid.promptPrice1M).toBeCloseTo(1, 9)
        expect(paid.completionPrice1M).toBeCloseTo(2, 9)
        expect(paid.cacheReadPrice1M).toBeCloseTo(0.1, 9)
        expect(paid.cacheWritePrice1M).toBeUndefined()
        expect(paid.internalReasoningPrice1M).toBeUndefined()
        const noColon = list.find(m => m.id === 'b/free-small')!
        expect(noColon.provider).toBe('b')
        expect(noColon.cleanName).toBe('Beta Free')
        expect(noColon.name).toBe('Beta Free - Free')
        expect(noColon.priceDisplay).toBe('Free')
        expect(noColon.description).toBe('')
    })

    it('오류 응답·깨진 JSON·던지는 네트워크는 빈 목록', async () => {
        const bad = fakeHttp({ native: async () => new Response('not json', { status: 500 }) })
        const r1 = createOpenRouterRemote({ getClientLanguage: () => 'en', http: bad.http, settings: { openrouterKey: '' } })
        expect(await r1.getOpenRouterModels()).toEqual([])
        expect(await r1.getOpenRouterProviders()).toEqual([])
        const noData = fakeHttp({ native: async () => jsonResponse({ error: 'x' }) })
        const r2 = createOpenRouterRemote({ getClientLanguage: () => 'en', http: noData.http, settings: { openrouterKey: '' } })
        expect(await r2.getOpenRouterModels()).toEqual([])
        const thrower = fakeHttp({ native: async () => { throw new Error('down') } })
        const r3 = createOpenRouterRemote({ getClientLanguage: () => 'en', http: thrower.http, settings: { openrouterKey: '' } })
        expect(await r3.getOpenRouterModels()).toEqual([])
    })

    it('공급자 목록: 이름순 정렬, 주소', async () => {
        const { http, nativeCalls } = fakeHttp({
            native: async () => jsonResponse({ data: [{ name: 'Zed', slug: 'z', x: 1 }, { name: 'Abe', slug: 'a' }] }),
        })
        const r = createOpenRouterRemote({ getClientLanguage: () => 'en', http, settings: { openrouterKey: 'k' } })
        expect(await r.getOpenRouterProviders()).toEqual([{ name: 'Abe', slug: 'a' }, { name: 'Zed', slug: 'z' }])
        expect(nativeCalls[0].url).toBe('https://openrouter.ai/api/v1/providers')
        // 기대값은 reference/src/ts/model/openrouter.ts:41-43
        expect(nativeCalls[0].arg).toEqual({ method: 'GET', headers: { Authorization: 'Bearer k', 'Content-Type': 'application/json' }, logFetch: false })
    })

    it('공급자 목록: 사용자 브라우저의 언어로 정렬한다(원본의 localeCompare)', async () => {
        const data = { data: [{ name: 'Zed', slug: 'z' }, { name: 'Äbe', slug: 'a' }] }
        const names = async (lang: string) => {
            const { http } = fakeHttp({ native: async () => jsonResponse(data) })
            const r = createOpenRouterRemote({ http, settings: { openrouterKey: 'k' }, getClientLanguage: () => lang })
            return (await r.getOpenRouterProviders()).map(p => p.name)
        }
        // 기대값은 같은 ICU 규칙의 'Äbe'.localeCompare('Zed', lang)
        expect(await names('sv')).toEqual(['Zed', 'Äbe'])
        expect(await names('de')).toEqual(['Äbe', 'Zed'])
        expect(await names('!!')).toHaveLength(2)
        expect(await names('')).toHaveLength(2)
    })

    it('언어는 부를 때마다 읽는다', async () => {
        const { http } = fakeHttp({ native: async () => jsonResponse({ data: [{ name: 'Zed', slug: 'z' }, { name: 'Äbe', slug: 'a' }] }) })
        let lang = 'sv'
        const r = createOpenRouterRemote({ http, settings: { openrouterKey: 'k' }, getClientLanguage: () => lang })
        expect((await r.getOpenRouterProviders()).map(p => p.name)).toEqual(['Zed', 'Äbe'])
        lang = 'de'
        expect((await r.getOpenRouterProviders()).map(p => p.name)).toEqual(['Äbe', 'Zed'])
    })

    it('무료 모델: 이름이 Free 로 끝나는 것 중 문맥이 가장 긴 것의 id', async () => {
        const { http } = fakeHttp({ native: async () => jsonResponse(orModels) })
        const r = createOpenRouterRemote({ getClientLanguage: () => 'en', http, settings: { openrouterKey: '' } })
        expect(await r.getFreeOpenRouterModels()).toBe('c/free-big')
    })

    it('무료 모델이 하나도 없으면 원본처럼 던진다', async () => {
        const { http } = fakeHttp({ native: async () => jsonResponse({ data: [orModels.data[0]] }) })
        const r = createOpenRouterRemote({ getClientLanguage: () => 'en', http, settings: { openrouterKey: '' } })
        await expect(r.getFreeOpenRouterModels()).rejects.toThrow(TypeError)
    })

    it('격자 항목', () => {
        const item = orGrid({
            id: 'x', name: 'n', cleanName: 'Clean', provider: 'P', price: 0.5, priceDisplay: '',
            context_length: 10, description: 'dd',
            promptPrice1M: 1.234, completionPrice1M: 0, cacheReadPrice1M: undefined,
            cacheWritePrice1M: 2, internalReasoningPrice1M: undefined,
        })
        expect(item).toEqual({
            id: 'x', displayName: 'Clean', providerName: 'P', description: 'dd', context_length: 10, sortPrice: 0.5,
            prices: [
                { label: 'In', value: '$1.23' },
                { label: 'Out', value: 'Free' },
                { label: 'Cache Out', value: '$2.00' },
            ],
        })
    })
})

describe('nanogpt', () => {
    const body = {
        data: [
            { id: 'm1', name: 'M One', owned_by: 'o', context_length: 8, max_output_tokens: 4, description: 'ds',
              capabilities: { vision: true }, pricing: { prompt: '1.5', completion: 0 } },
            { id: 'm2', pricing: { prompt: '', completion: 'abc' } },
        ],
    }

    it('키 없으면 일반 목록 주소, 인증 헤더 없음', async () => {
        const { http, nativeCalls } = fakeHttp({ native: async () => jsonResponse(body) })
        const r = createNanoGPTRemote({ http, settings: { nanogptKey: '' } })
        const list = await r.getNanoGPTModels()
        expect(nativeCalls[0].url).toBe('https://nano-gpt.com/api/v1/models?detailed=true')
        // 기대값은 reference/src/ts/model/nanogpt.ts:173 (fetch(endpoint, { headers })). 원본에 method 가 없어 GET
        expect(nativeCalls[0].arg).toEqual({ method: 'GET', headers: { 'Content-Type': 'application/json' }, logFetch: false })
        expect(list[0]).toEqual({
            id: 'm1', name: 'M One', owned_by: 'o', context_length: 8, max_output_tokens: 4, description: 'ds',
            capabilities: { vision: true }, promptPrice1M: 1.5, completionPrice1M: 0,
        })
        expect(list[1]).toEqual({
            id: 'm2', name: 'm2', owned_by: '', context_length: 0, max_output_tokens: 0, description: '',
            capabilities: {}, promptPrice1M: undefined, completionPrice1M: undefined,
        })
    })

    it('키 있으면 개인화 주소와 Bearer 헤더', async () => {
        const { http, nativeCalls } = fakeHttp({ native: async () => jsonResponse(body) })
        const r = createNanoGPTRemote({ http, settings: { nanogptKey: 'kk' } })
        await r.getNanoGPTModels()
        expect(nativeCalls[0].url).toBe('https://nano-gpt.com/api/personalized/v1/models?detailed=true')
        expect(nativeCalls[0].arg).toEqual({ method: 'GET', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer kk' }, logFetch: false })
    })

    it('모델 목록은 ok 를 보지 않고 깨진 JSON·네트워크 오류는 빈 목록', async () => {
        const notOk = fakeHttp({ native: async () => jsonResponse(body, 500) })
        expect((await createNanoGPTRemote({ http: notOk.http, settings: { nanogptKey: '' } }).getNanoGPTModels()).length).toBe(2)
        const bad = fakeHttp({ native: async () => new Response('<<', { status: 200 }) })
        expect(await createNanoGPTRemote({ http: bad.http, settings: { nanogptKey: '' } }).getNanoGPTModels()).toEqual([])
        const thr = fakeHttp({ native: async () => { throw new Error('x') } })
        expect(await createNanoGPTRemote({ http: thr.http, settings: { nanogptKey: '' } }).getNanoGPTModels()).toEqual([])
        const noData = fakeHttp({ native: async () => jsonResponse(null) })
        expect(await createNanoGPTRemote({ http: noData.http, settings: { nanogptKey: '' } }).getNanoGPTModels()).toEqual([])
    })

    it('구독 모델: 키 없으면 요청하지 않고, ok 아니면 빈 목록', async () => {
        const { http, nativeCalls } = fakeHttp({ native: async () => jsonResponse(body) })
        const r = createNanoGPTRemote({ http, settings: { nanogptKey: '' } })
        expect(await r.getNanoGPTSubscriptionModels('')).toEqual([])
        expect(nativeCalls).toHaveLength(0)
        expect((await r.getNanoGPTSubscriptionModels('k')).length).toBe(2)
        expect(nativeCalls[0].url).toBe('https://nano-gpt.com/api/subscription/v1/models?detailed=true')
        // 기대값은 reference/src/ts/model/nanogpt.ts:140-142
        expect(nativeCalls[0].arg).toEqual({ method: 'GET', headers: { Authorization: 'Bearer k' }, logFetch: false })
        const bad = fakeHttp({ native: async () => jsonResponse(body, 401) })
        expect(await createNanoGPTRemote({ http: bad.http, settings: { nanogptKey: '' } }).getNanoGPTSubscriptionModels('k')).toEqual([])
    })

    it('잔액: POST, x-api-key, ok 아니면 null', async () => {
        const bal = { usd_balance: '1', nano_balance: '2', nanoDepositAddress: 'a' }
        const { http, nativeCalls } = fakeHttp({ native: async () => jsonResponse(bal) })
        const r = createNanoGPTRemote({ http, settings: { nanogptKey: '' } })
        expect(await r.getNanoGPTBalance('k')).toEqual(bal)
        expect(nativeCalls[0].url).toBe('https://nano-gpt.com/api/check-balance')
        // 기대값은 reference/src/ts/model/nanogpt.ts:62-65. 원본은 본문 없는 POST 라 fetchNative 에 빈 글 body 를 준다
        expect(nativeCalls[0].arg).toEqual({ method: 'POST', headers: { 'x-api-key': 'k', 'Content-Type': 'application/json' }, body: '', logFetch: false })
        const bad = fakeHttp({ native: async () => jsonResponse(bal, 403) })
        expect(await createNanoGPTRemote({ http: bad.http, settings: { nanogptKey: '' } }).getNanoGPTBalance('k')).toBeNull()
        const thr = fakeHttp({ native: async () => { throw new Error('x') } })
        expect(await createNanoGPTRemote({ http: thr.http, settings: { nanogptKey: '' } }).getNanoGPTBalance('k')).toBeNull()
    })

    it('구독 사용량·모델별 공급자: 주소, 헤더, 실패는 null', async () => {
        const { http, nativeCalls } = fakeHttp({ native: async () => jsonResponse({ active: true }) })
        const r = createNanoGPTRemote({ http, settings: { nanogptKey: '' } })
        expect(await r.getNanoGPTSubscription('k')).toEqual({ active: true })
        expect(nativeCalls[0].url).toBe('https://nano-gpt.com/api/subscription/v1/usage')
        // 기대값은 reference/src/ts/model/nanogpt.ts:75-77, 127-129. 원본에 method 가 없어 GET
        expect(nativeCalls[0].arg).toEqual({ method: 'GET', headers: { Authorization: 'Bearer k' }, logFetch: false })
        await r.getNanoGPTModelProviders('k', 'a/b c')
        expect(nativeCalls[1].url).toBe('https://nano-gpt.com/api/models/a%2Fb%20c/providers')
        expect(nativeCalls[1].arg).toEqual({ method: 'GET', headers: { Authorization: 'Bearer k' }, logFetch: false })
        const bad = fakeHttp({ native: async () => new Response('x', { status: 404 }) })
        const r2 = createNanoGPTRemote({ http: bad.http, settings: { nanogptKey: '' } })
        expect(await r2.getNanoGPTSubscription('k')).toBeNull()
        expect(await r2.getNanoGPTModelProviders('k', 'm')).toBeNull()
    })

    it('격자 항목: 가격을 모르면 무한대', () => {
        const item = nanoGrid({
            id: 'i', name: 'N', owned_by: 'O', context_length: 1, max_output_tokens: 1, description: 'd',
            capabilities: {}, promptPrice1M: undefined, completionPrice1M: 3,
        })
        expect(item.sortPrice).toBe(Infinity)
        expect(item.prices).toEqual([{ label: 'Out', value: '$3.00' }])
        expect(item.providerName).toBe('O')
    })
})

describe('ollama', () => {
    const tags = { models: [
        { name: 'llama3', model: 'llama3:latest', details: { parameter_size: '8B', quantization_level: 'Q4', format: 'gguf', family: 'llama' } },
        { name: 'cloud-x', remote_model: 'rm', remote_host: 'rh' },
    ] }

    it('로컬: 끝 슬래시를 떼고 요청, 헤더 없음', async () => {
        const { http, globalCalls } = fakeHttp({ global: async () => ({ ok: true, data: tags, headers: {}, status: 200 }) })
        const items = await createOllamaRemote({ http }).getOllamaModels('http://h:11434/', 'local', 'ignored')
        expect(globalCalls[0].url).toBe('http://h:11434/api/tags')
        expect(globalCalls[0].arg).toEqual({ method: 'GET', headers: {}, interceptor: 'ollama_models' })
        expect(items[0]).toEqual({
            id: 'llama3:latest', displayName: 'llama3', providerName: 'Local',
            description: '8B / Q4 / gguf / llama', context_length: 0, sortPrice: 0, prices: [],
        })
    })

    it('클라우드: 고정 주소와 Bearer 헤더', async () => {
        const { http, globalCalls } = fakeHttp({ global: async () => ({ ok: true, data: tags, headers: {}, status: 200 }) })
        const items = await createOllamaRemote({ http }).getOllamaModels('ignored', 'cloud', 'key')
        expect(globalCalls[0].url).toBe('https://ollama.com/api/tags')
        expect(globalCalls[0].arg!.headers).toEqual({ Authorization: 'Bearer key' })
        expect(items[1]).toEqual({
            id: 'cloud-x', displayName: 'cloud-x', providerName: 'Cloud',
            description: 'Remote: rm / Host: rh', context_length: 0, sortPrice: 1, prices: [],
        })
        const noKey = fakeHttp({ global: async () => ({ ok: true, data: tags, headers: {}, status: 200 }) })
        await createOllamaRemote({ http: noKey.http }).getOllamaModels('x', 'cloud')
        expect(noKey.globalCalls[0].arg!.headers).toEqual({})
    })

    it('실패: ok 가 아니거나 데이터가 이상하거나 던지면 빈 목록', async () => {
        const notOk = fakeHttp({ global: async () => ({ ok: false, data: 'e', headers: {}, status: 400 }) })
        expect(await createOllamaRemote({ http: notOk.http }).getOllamaModels('h', 'local')).toEqual([])
        const noModels = fakeHttp({ global: async () => ({ ok: true, data: 'text', headers: {}, status: 200 }) })
        expect(await createOllamaRemote({ http: noModels.http }).getOllamaModels('h', 'local')).toEqual([])
        const thr = fakeHttp({ global: async () => { throw new Error('x') } })
        expect(await createOllamaRemote({ http: thr.http }).getOllamaModels('h', 'local')).toEqual([])
    })

    it('항목 변환: model 이 없으면 name, 둘 다 없으면 빈 글', () => {
        expect(ollamaGrid({ name: 'n' }, 'local').id).toBe('n')
        expect(ollamaGrid({}, 'local')).toMatchObject({ id: '', displayName: '' })
    })
})

describe('horde', () => {
    const list = [{ performance: 1, queued: 0, jobs: 0, eta: 0, type: 'text', name: 'n', count: 1 }]

    it('주소·방식, 성공하면 기억해 두고 다시 요청하지 않는다', async () => {
        const { http, nativeCalls } = fakeHttp({ native: async () => jsonResponse(list) })
        const r = createHordeRemote({ http })
        expect(await r.getHordeModels()).toEqual(list)
        expect(await r.getHordeModels()).toEqual(list)
        expect(nativeCalls).toHaveLength(1)
        expect(nativeCalls[0].url).toBe('https://stablehorde.net/api/v2/status/models?type=text')
        // 기대값은 reference/src/ts/horde/getModels.ts:24 (fetch(주소)). 원본에 method 가 없어 GET
        expect(nativeCalls[0].arg).toEqual({ method: 'GET', logFetch: false })
    })

    it('실패하면 빈 목록이고 기억하지 않아 다음에 다시 요청한다', async () => {
        let n = 0
        const { http, nativeCalls } = fakeHttp({
            native: async () => { n++; if (n === 1) throw new Error('down'); return jsonResponse(list) },
        })
        const r = createHordeRemote({ http })
        expect(await r.getHordeModels()).toEqual([])
        expect(await r.getHordeModels()).toEqual(list)
        expect(nativeCalls).toHaveLength(2)
    })

    it('깨진 JSON 도 빈 목록', async () => {
        const { http } = fakeHttp({ native: async () => new Response('<<') })
        expect(await createHordeRemote({ http }).getHordeModels()).toEqual([])
    })

    it('받는 중에 또 부르면 기다렸다가 같은 결과(요청은 한 번)', async () => {
        let release!: () => void
        const gate = new Promise<void>(res => { release = res })
        const native = vi.fn(async () => { await gate; return jsonResponse(list) })
        const { http } = fakeHttp({ native })
        const r = createHordeRemote({ http })
        const a = r.getHordeModels()
        const b = r.getHordeModels()
        release()
        expect(await a).toEqual(list)
        expect(await b).toEqual(list)
        expect(native).toHaveBeenCalledTimes(1)
    })

    it('받는 중에 실패하면 기다리던 쪽이 다시 요청한다', async () => {
        let release!: () => void
        const gate = new Promise<void>(res => { release = res })
        let n = 0
        const native = vi.fn(async () => {
            n++
            if (n === 1) { await gate; throw new Error('down') }
            return jsonResponse(list)
        })
        const { http } = fakeHttp({ native })
        const r = createHordeRemote({ http })
        const a = r.getHordeModels()
        const b = r.getHordeModels()
        release()
        expect(await a).toEqual([])
        expect(await b).toEqual(list)
        expect(native).toHaveBeenCalledTimes(2)
    })

    it('객체마다 기억이 따로다', async () => {
        const { http, nativeCalls } = fakeHttp({ native: async () => jsonResponse(list) })
        await createHordeRemote({ http }).getHordeModels()
        await createHordeRemote({ http }).getHordeModels()
        expect(nativeCalls).toHaveLength(2)
    })
})
