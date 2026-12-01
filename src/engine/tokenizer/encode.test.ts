import { describe, expect, it } from 'vitest'
import { LLMTokenizer } from '../../domain/llm'
import type { TokenizerBackends } from '../../ports/tokenizer'
import { createEncoder } from './encode'
import type { PluginTokenizerOptions, TokenizerSettings } from './types'

// 가짜 백엔드: encode 가 불릴 때마다 어느 갈래인지 이름을 calls 에 기록한다.
function setup(opts: { settings?: Partial<TokenizerSettings>; tokenizer?: number; plugins?: Record<string, PluginTokenizerOptions> } = {}) {
    const calls: string[] = []
    const settings = {
        aiModel: 'gpt',
        customTokenizer: 'tik',
        currentPluginProvider: '',
        googleClaudeTokenizing: false,
        useTokenizerCaching: false,
        gptVisionQuality: 'low',
        google: { accessToken: 'K', projectId: '' },
        ...opts.settings,
    } as TokenizerSettings
    const model = { tokenizer: (opts.tokenizer ?? LLMTokenizer.Unknown) as LLMTokenizer, internalID: 'gm', flags: [] as any[] }
    const plugins = opts.plugins ?? {}
    const backends: TokenizerBackends = {
        loadTiktoken: async (name) => ({ encode: () => { calls.push('tik:' + name); return [1] }, free() {} }),
        loadWebTokenizer: async (name) => ({ encode: () => { calls.push('web:' + name); return new Int32Array([2]) } }),
        loadGemmaTokenizer: async () => ({ encode: () => { calls.push('gemma'); return [3] } }),
    }
    const enc = createEncoder({
        getSettings: () => settings,
        getModelInfo: () => model,
        getPluginProviderOptions: (n) => plugins[n],
        backends,
        fetchGoogleCountTokens: async () => { calls.push('google'); return { status: 200, json: async () => ({ totalTokens: 4 }) } },
    })
    return { enc, calls, settings, model, plugins }
}

describe('encodeWithTokenizer (원본 tokenizer.ts:47-78)', () => {
    const table: [string, string][] = [
        ['tik', 'tik:cl100k_base'],
        ['mistral', 'web:mistral'],
        ['novelai', 'web:novelai'],
        ['claude', 'web:claude'],
        ['llama', 'web:llama'],
        ['llama3', 'web:llama3'],
        ['novellist', 'web:novellist'],
        ['gemma', 'gemma'],
        ['cohere', 'web:cohere'],
        ['deepseek', 'web:DeepSeek'],
        ['deepseek-v4', 'web:DeepSeekV4'],
        ['glm4', 'web:GLM4'],
        ['glm5', 'web:GLM5'],
        ['anything', 'tik:cl100k_base'],
    ]
    for (const [name, expected] of table) {
        it(name, async () => {
            const { enc, calls } = setup()
            await enc.encodeWithTokenizer('x', name)
            expect(calls).toEqual([expected])
        })
    }
})

describe('encode: openrouter / reverse_proxy (원본 104-132)', () => {
    const table: [string, string][] = [
        ['mistral', 'web:mistral'],
        ['llama', 'web:llama'],
        ['novelai', 'web:novelai'],
        ['claude', 'web:claude'],
        ['novellist', 'web:novellist'],
        ['llama3', 'web:llama'], // 원본 117 그대로
        ['gemma', 'gemma'],
        ['cohere', 'web:cohere'],
        ['deepseek', 'web:DeepSeek'],
        ['deepseek-v4', 'web:DeepSeekV4'],
        ['glm4', 'web:GLM4'],
        ['glm5', 'web:GLM5'],
        ['tik', 'tik:o200k_base'],
        ['other', 'tik:o200k_base'],
    ]
    for (const aiModel of ['openrouter', 'reverse_proxy']) {
        for (const [ct, expected] of table) {
            it(`${aiModel} ${ct}`, async () => {
                const { enc, calls } = setup({ settings: { aiModel, customTokenizer: ct } })
                await enc.encode('x')
                expect(calls).toEqual([expected])
            })
        }
    }
})

describe('encode: custom + 플러그인 토크나이저 (원본 133-167)', () => {
    const table: [string, string][] = [
        ['mistral', 'web:mistral'],
        ['llama', 'web:llama'],
        ['novelai', 'web:novelai'],
        ['claude', 'web:claude'],
        ['novellist', 'web:novellist'],
        ['llama3', 'web:llama'], // 원본 146 그대로
        ['gemma', 'gemma'],
        ['cohere', 'web:cohere'],
        ['deepseek', 'web:DeepSeek'],
        ['deepseek-v4', 'web:DeepSeekV4'],
        ['glm4', 'web:GLM4'],
        ['glm5', 'web:GLM5'],
        ['o200k_base', 'tik:o200k_base'],
        ['cl100k_base', 'tik:cl100k_base'],
        ['none', 'tik:o200k_base'],
        ['zzz', 'tik:o200k_base'],
    ]
    for (const [pt, expected] of table) {
        it(`pluginTokenizer ${pt}`, async () => {
            const { enc, calls } = setup({
                settings: { aiModel: 'custom', currentPluginProvider: 'P' },
                plugins: { P: { tokenizer: pt } },
            })
            await enc.encode('x')
            expect(calls).toEqual([expected])
        })
    }

    it('custom: 함수가 있으면 그 결과를 쓴다', async () => {
        const { enc, calls } = setup({
            settings: { aiModel: 'custom', currentPluginProvider: 'P' },
            plugins: { P: { tokenizer: 'custom', tokenizerFunc: async (c) => [c.length, 9] } },
        })
        expect(await enc.encode('abc')).toEqual([3, 9])
        expect(calls).toEqual([])
    })

    it('custom: 함수가 없으면 [0] 이고 모델 갈래로 가지 않는다', async () => {
        const { enc, calls } = setup({
            settings: { aiModel: 'custom', currentPluginProvider: 'P' },
            plugins: { P: { tokenizer: 'custom' } },
            tokenizer: LLMTokenizer.Claude,
        })
        expect(await enc.encode('abc')).toEqual([0])
        expect(calls).toEqual([])
    })

    it('pluginTokenizer 가 빈 문자열이면 이 갈래를 건너뛰고 모델 갈래로 간다', async () => {
        const { enc, calls } = setup({
            settings: { aiModel: 'custom', currentPluginProvider: 'P' },
            plugins: { P: { tokenizer: '' } },
            tokenizer: LLMTokenizer.Claude,
        })
        await enc.encode('x')
        expect(calls).toEqual(['web:claude'])
    })

    it('등록 안 된 provider 는 none 이라 o200k', async () => {
        const { enc, calls } = setup({ settings: { aiModel: 'custom', currentPluginProvider: 'nope' } })
        await enc.encode('x')
        expect(calls).toEqual(['tik:o200k_base'])
    })
})

describe('encode: 모델의 tokenizer 갈래 (원본 171-201)', () => {
    const table: [number, string][] = [
        [LLMTokenizer.NovelList, 'web:novellist'],
        [LLMTokenizer.Claude, 'web:claude'],
        [LLMTokenizer.NovelAI, 'web:novelai'],
        [LLMTokenizer.Mistral, 'web:mistral'],
        [LLMTokenizer.Llama, 'web:llama'],
        [LLMTokenizer.tiktokenO200Base, 'tik:o200k_base'],
        [LLMTokenizer.Gemma, 'gemma'],
        [LLMTokenizer.GoogleCloud, 'gemma'],
        [LLMTokenizer.DeepSeek, 'web:DeepSeek'],
        [LLMTokenizer.DeepSeekV4, 'web:DeepSeekV4'],
        [LLMTokenizer.GLM4, 'web:GLM4'],
        [LLMTokenizer.GLM5, 'web:GLM5'],
        [LLMTokenizer.Cohere, 'web:cohere'],
        [LLMTokenizer.Unknown, 'tik:cl100k_base'],
        [LLMTokenizer.tiktokenCl100kBase, 'tik:cl100k_base'],
        [LLMTokenizer.Llama3, 'tik:cl100k_base'],
        [LLMTokenizer.Local, 'tik:cl100k_base'],
    ]
    for (const [tk, expected] of table) {
        it(`LLMTokenizer ${tk}`, async () => {
            const { enc, calls } = setup({ tokenizer: tk })
            await enc.encode('x')
            expect(calls).toEqual([expected])
        })
    }

    it('GoogleCloud + googleClaudeTokenizing 참이면 구글 요청', async () => {
        const { enc, calls } = setup({ tokenizer: LLMTokenizer.GoogleCloud, settings: { googleClaudeTokenizing: true } })
        const r = await enc.encode('x')
        expect(calls).toEqual(['google'])
        expect(r.length).toBe(4)
    })
})

describe('encode: 캐시 (원본 15, 26, 85-100, 202-204)', () => {
    it('참이면 같은 입력의 두 번째는 백엔드를 안 부르고 같은 객체를 돌려준다', async () => {
        const { enc, calls } = setup({ settings: { useTokenizerCaching: true } })
        const a = await enc.encode('x')
        const b = await enc.encode('x')
        expect(calls.length).toBe(1)
        expect(b).toBe(a)
    })

    it('거짓이면 매번 부른다', async () => {
        const { enc, calls } = setup()
        await enc.encode('x')
        await enc.encode('x')
        expect(calls.length).toBe(2)
    })

    const keyChanges: [string, (c: ReturnType<typeof setup>) => void][] = [
        ['aiModel', c => { c.settings.aiModel = 'other' }],
        ['customTokenizer', c => { c.settings.customTokenizer = 'claude' }],
        ['currentPluginProvider', c => { c.settings.currentPluginProvider = 'Q' }],
        ['googleClaudeTokenizing', c => { c.settings.googleClaudeTokenizing = true }],
        ['modelInfo.tokenizer', c => { c.model.tokenizer = LLMTokenizer.Mistral }],
        ['pluginTokenizer', c => { c.plugins.Q = { tokenizer: 'none' } }],
    ]
    for (const [name, change] of keyChanges) {
        it(`키의 ${name} 만 바뀌어도 다시 부른다`, async () => {
            const c = setup({ settings: { useTokenizerCaching: true } })
            await c.enc.encode('x')
            change(c)
            // pluginTokenizer 만 바뀌는 경우를 위해 provider 를 맞춘다
            if (name === 'pluginTokenizer') c.settings.currentPluginProvider = 'Q'
            const before = c.calls.length
            await c.enc.encode('x')
            expect(c.calls.length).toBe(before + 1)
        })
    }

    it('입력(data)이 다르면 다시 부른다', async () => {
        const { enc, calls } = setup({ settings: { useTokenizerCaching: true } })
        await enc.encode('x')
        await enc.encode('y')
        expect(calls.length).toBe(2)
    })

    it('1501개를 넣으면 가장 오래 안 쓴 첫 키가 빠져 다시 부른다', async () => {
        const { enc, calls } = setup({ settings: { useTokenizerCaching: true } })
        for (let i = 0; i < 1501; i++) await enc.encode('k' + i)
        expect(calls.length).toBe(1501)
        await enc.encode('k1500') // 남아 있다
        expect(calls.length).toBe(1501)
        await enc.encode('k1') // 남아 있다
        expect(calls.length).toBe(1501)
        await enc.encode('k0') // 빠졌다
        expect(calls.length).toBe(1502)
    })
})
