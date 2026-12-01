import { describe, expect, it, vi } from 'vitest'
import type { LoadedTiktoken, LoadedTokenEncoder, TiktokenEncodingName, TokenizerBackends, WebTokenizerName } from '../../ports/tokenizer'
import { createTokenizerLoaders } from './loaders'

const tick = () => new Promise(r => setTimeout(r, 5))

function makeBackends() {
    const loadedTik: { name: string; freed: boolean }[] = []
    const loadTiktoken = vi.fn(async (name: TiktokenEncodingName): Promise<LoadedTiktoken> => {
        await tick()
        const rec = { name, freed: false }
        loadedTik.push(rec)
        return {
            encode: (t: string) => {
                if (rec.freed) throw new Error('freed parser used')
                return [name === 'cl100k_base' ? 1 : 2, t.length]
            },
            free: () => { rec.freed = true },
        }
    })
    const loadWebTokenizer = vi.fn(async (name: WebTokenizerName): Promise<LoadedTokenEncoder> => {
        await tick()
        return { encode: (t: string) => [name.length, t.length] }
    })
    const loadGemmaTokenizer = vi.fn(async (): Promise<LoadedTokenEncoder> => ({ encode: (t: string) => [9, t.length] }))
    const backends: TokenizerBackends = { loadTiktoken, loadWebTokenizer, loadGemmaTokenizer }
    return { backends, loadTiktoken, loadWebTokenizer, loadGemmaTokenizer, loadedTik }
}

// 원본: reference/src/ts/tokenizer.ts:264-290, 317-387
describe('tikJS', () => {
    it('같은 모델 연속 호출은 한 번만 불러온다', async () => {
        const { backends, loadTiktoken } = makeBackends()
        const l = createTokenizerLoaders(backends)
        await l.tikJS('ab')
        await l.tikJS('abc', 'cl100k_base')
        expect(loadTiktoken).toHaveBeenCalledTimes(1)
    })

    it('cl100k 에서 o200k 로 바꾸면 옛 것을 free 한다', async () => {
        const { backends, loadedTik } = makeBackends()
        const l = createTokenizerLoaders(backends)
        await l.tikJS('a')
        expect(await l.tikJS('abc', 'o200k_base')).toEqual([2, 3])
        expect(loadedTik[0].freed).toBe(true)
        expect(loadedTik[1].freed).toBe(false)
    })

    it('서로 다른 모델을 동시에 불러도 free 된 파서를 쓰지 않는다', async () => {
        const { backends } = makeBackends()
        const l = createTokenizerLoaders(backends)
        await l.tikJS('x')
        const r = await Promise.all([l.tikJS('aa', 'o200k_base'), l.tikJS('bbb', 'cl100k_base'), l.tikJS('c', 'o200k_base')])
        expect(r).toEqual([[2, 2], [1, 3], [2, 1]])
    })

    it('불러오기 실패 뒤 다음 호출이 다시 불러온다', async () => {
        const { backends, loadTiktoken } = makeBackends()
        const l = createTokenizerLoaders(backends)
        await l.tikJS('a')
        loadTiktoken.mockRejectedValueOnce(new Error('boom'))
        await expect(l.tikJS('a', 'o200k_base')).rejects.toThrow('boom')
        expect(await l.tikJS('a', 'o200k_base')).toEqual([2, 1])
        expect(loadTiktoken).toHaveBeenCalledTimes(3)
    })
})

describe('tokenizeWebTokenizers', () => {
    it('같은 종류는 한 번만, 종류를 바꾸면 다시 불러온다', async () => {
        const { backends, loadWebTokenizer } = makeBackends()
        const l = createTokenizerLoaders(backends)
        await l.tokenizeWebTokenizers('a', 'claude')
        await l.tokenizeWebTokenizers('a', 'claude')
        expect(loadWebTokenizer).toHaveBeenCalledTimes(1)
        await l.tokenizeWebTokenizers('a', 'llama')
        await l.tokenizeWebTokenizers('a', 'claude')
        expect(loadWebTokenizer.mock.calls.map(c => c[0])).toEqual(['claude', 'llama', 'claude'])
    })
})

describe('gemmaTokenize', () => {
    it('처음 한 번만 불러온다', async () => {
        const { backends, loadGemmaTokenizer } = makeBackends()
        const l = createTokenizerLoaders(backends)
        expect(await l.gemmaTokenize('ab')).toEqual([9, 2])
        await l.gemmaTokenize('c')
        expect(loadGemmaTokenizer).toHaveBeenCalledTimes(1)
    })
})
