import { describe, expect, it, vi } from 'vitest'
import { LLMTokenizer } from '../../domain/llm'
import { createGoogleCloudTokenizer } from './googleCloud'
import type { TokenizerModelInfo, TokenizerSettings } from './types'

// 원본: reference/src/ts/tokenizer.ts:216-251
function setup(opts: { token?: string | undefined; internalID?: string; res?: { status: number; json: () => Promise<any> } } = {}) {
    const state = { internalID: opts.internalID ?? 'gemini-x', token: 'token' in opts ? opts.token : 'KEY' }
    const fetch = vi.fn(async (_url: string, _init: any) => opts.res ?? { status: 200, json: async () => ({ totalTokens: 7 }) })
    const web = vi.fn(async (_t: string, _n: string) => [42])
    const tok = createGoogleCloudTokenizer({
        getSettings: () => ({ aiModel: 'm', google: state.token === undefined ? undefined : { accessToken: state.token, projectId: '' } } as unknown as TokenizerSettings),
        getModelInfo: () => ({ tokenizer: LLMTokenizer.GoogleCloud, internalID: state.internalID, flags: [] }) as TokenizerModelInfo,
        fetch,
        tokenizeWebTokenizers: web as any,
    })
    return { tok, fetch, web, state }
}

describe('createGoogleCloudTokenizer', () => {
    it('URL, method, headers, body 가 원본 228-240 과 같다', async () => {
        const { tok, fetch } = setup()
        await tok('안녕 "q"')
        expect(fetch).toHaveBeenCalledTimes(1)
        const [url, init] = fetch.mock.calls[0]
        expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-x:countTokens?key=KEY')
        expect(init.method).toBe('POST')
        expect(init.headers).toEqual({ 'Content-Type': 'application/json' })
        expect(init.body).toBe('{"contents":[{"parts":[{"text":"안녕 \\"q\\""}]}]}')
    })

    it('accessToken 이 없으면 key=undefined', async () => {
        const { tok, fetch } = setup({ token: undefined })
        await tok('a')
        expect(fetch.mock.calls[0][0]).toMatch(/\?key=undefined$/)
    })

    it('200 이면 totalTokens 길이의 Uint32Array(값 0)', async () => {
        const { tok } = setup()
        const r = await tok('a')
        expect(r).toBeInstanceOf(Uint32Array)
        expect(r.length).toBe(7)
        expect(Array.from(r)).toEqual([0, 0, 0, 0, 0, 0, 0])
    })

    it('같은 글·같은 internalID 는 두 번째에 fetch 안 함, internalID 가 다르면 다시 fetch', async () => {
        const { tok, fetch, state } = setup()
        await tok('a')
        const r = await tok('a')
        expect(fetch).toHaveBeenCalledTimes(1)
        expect(r.length).toBe(7)
        state.internalID = 'other'
        await tok('a')
        expect(fetch).toHaveBeenCalledTimes(2)
    })

    it('404 는 웹 gemma 결과이고 캐시하지 않는다', async () => {
        const { tok, fetch, web } = setup({ res: { status: 404, json: async () => ({}) } })
        expect(await tok('a')).toEqual([42])
        expect(web).toHaveBeenCalledWith('a', 'gemma')
        await tok('a')
        expect(fetch).toHaveBeenCalledTimes(2)
    })

    it('totalTokens 가 없으면 길이 0', async () => {
        const { tok } = setup({ res: { status: 200, json: async () => ({}) } })
        const r = await tok('a')
        expect(r).toBeInstanceOf(Uint32Array)
        expect(r.length).toBe(0)
    })
})
