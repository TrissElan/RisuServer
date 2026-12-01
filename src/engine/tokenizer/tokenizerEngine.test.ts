import { describe, expect, it } from 'vitest'
import type { StrongBanCache } from '../../ports/strongBanCache'

// 가짜 캐시(engine 은 adapters 를 가져다 쓰지 않는다)
function createMemoryStrongBanCache(): StrongBanCache {
    const m = new Map<string, string>()
    return { get: async (k) => m.get(k) ?? null, set: async (k, v) => { m.set(k, v) } }
}
import { LLMFlags, LLMTokenizer } from '../../domain/llm'
import { createTokenizerEngine } from './tokenizerEngine'

// aiModel 'custom' + 플러그인 tokenizer 'custom' → tokenizerFunc 이 실제 계산. 부른 인자를 기록한다.
function setup(language = 'en') {
    const funcCalls: string[] = []
    const parseCalls: any[] = []
    const settings: any = {
        aiModel: 'custom',
        customTokenizer: 'tik',
        currentPluginProvider: 'p',
        googleClaudeTokenizing: false,
        useTokenizerCaching: true,
        gptVisionQuality: 'high',
        google: { accessToken: '', projectId: '' },
    }
    const engine = createTokenizerEngine({
        getSettings: () => settings,
        getModelInfo: () => ({ tokenizer: LLMTokenizer.Unknown, internalID: 'x', flags: [LLMFlags.hasImageInput] }),
        getPluginProviderOptions: () => ({
            tokenizer: 'custom',
            tokenizerFunc: (t: string) => { funcCalls.push(t); return Array.from({ length: t.length }, (_, i) => i) },
        }),
        backends: {
            loadTiktoken: async () => { throw new Error('unused') },
            loadWebTokenizer: async () => { throw new Error('unused') },
            loadGemmaTokenizer: async () => { throw new Error('unused') },
        },
        fetchGoogleCountTokens: async () => { throw new Error('unused') },
        parse: (t, a) => { parseCalls.push([t, a]); return t.toUpperCase() },
        strongBanCache: createMemoryStrongBanCache(),
        getLanguage: () => language,
    })
    return { engine, funcCalls, parseCalls, settings }
}

describe('createTokenizerEngine', () => {
    it('모든 함수가 같은 encoder(캐시 공유)를 쓴다', async () => {
        const { engine, funcCalls } = setup()
        expect(await engine.tokenize('abc')).toBe(3)
        expect((await engine.tokenizeNum('abc')).length).toBe(3)
        expect((await engine.encode('abc')).length).toBe(3)
        expect((await engine.encodeWithTokenizer('abc', 'tik').catch(() => [])).length).toBe(0)
        const ct = engine.createChatTokenizer(1, 'noName')
        expect(await ct.tokenizeChat({ role: 'user', content: 'abc' })).toBe(4)
        expect(funcCalls).toEqual(['abc'])
    })
    it('tokenizeAccurate 는 parse 를 거친 값을 센다', async () => {
        const { engine, parseCalls } = setup()
        expect(await engine.tokenizeAccurate('a{{slot}}bc', true)).toBe(3)
        expect(parseCalls).toEqual([['abc', { tokenizeAccurate: true, consistantChar: true }]])
    })
    it('tokenizerChar, getCharToken, getChatToken 이 같은 encoder 로 센다', async () => {
        const { engine } = setup()
        expect(await engine.tokenizerChar({ name: 'a', firstMessage: 'b', desc: 'c' })).toBe(5)
        expect(await engine.getCharToken({ type: 'character', name: 'N', desc: 'ab', globalLore: [] } as any)).toEqual({ persistant: 2, dynamic: 0 })
        expect(await engine.getChatToken({ message: [{ role: 'user', data: 'abc' }] } as any)).toBe(3)
    })
    it('createChatTokenizer 는 부를 때마다 설정을 읽는다', async () => {
        const { engine, settings } = setup()
        const ct = engine.createChatTokenizer(3, 'name')
        expect(ct.tokenizeMultiModal({ type: 'image', base64: '', width: 512, height: 512 })).toBe(90)
        settings.gptVisionQuality = 'low'
        expect(ct.tokenizeMultiModal({ type: 'image', base64: '', width: 512, height: 512 })).toBe(87)
    })
    it('strongBan 은 getLanguage 의 언어를 쓰고 캐시에 저장한다', async () => {
        const { engine, funcCalls } = setup('tr')
        const bias = await engine.strongBan('i', {})
        expect(funcCalls).toContain('İ ')
        expect(await engine.strongBan('i', { 1: 1 })).toEqual(bias)
    })
})
