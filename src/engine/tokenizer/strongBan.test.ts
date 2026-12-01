import { describe, expect, it } from 'vitest'
import type { StrongBanCache } from '../../ports/strongBanCache'

// 가짜 캐시(engine 은 adapters 를 가져다 쓰지 않는다)
function createMemoryStrongBanCache(): StrongBanCache {
    const m = new Map<string, string>()
    return { get: async (k) => m.get(k) ?? null, set: async (k, v) => { m.set(k, v) } }
}
import { strongBan } from './strongBan'

// 가짜 tokenizeNum: 첫 글자의 코드 하나. 빈 문자열은 빈 배열. 부른 인자를 기록한다.
function setup(language = 'en') {
    const calls: string[] = []
    const cache = createMemoryStrongBanCache()
    const tokenizeNum = async (t: string) => {
        calls.push(t)
        return t.length === 0 ? [] : [t.codePointAt(0) as number]
    }
    return { calls, cache, deps: { tokenizeNum, cache, language } }
}

describe('strongBan (원본 tokenizer.ts:491-542)', () => {
    it('캐시에 있으면 tokenizeNum 을 부르지 않고 저장된 객체를 돌려준다(지금 bias 는 무시)', async () => {
        const { calls, cache, deps } = setup()
        await cache.set('strongBan_ab', '{"7":-100}')
        const bias = { 1: 5 }
        const r = await strongBan(deps, 'ab', bias)
        expect(r).toEqual({ 7: -100 })
        expect(r).not.toBe(bias)
        expect(bias).toEqual({ 1: 5 })
        expect(calls).toEqual([])
    })
    it('캐시 값이 빈 문자열이면 무시하고 계산한다', async () => {
        const { calls, cache, deps } = setup()
        await cache.set('strongBan_ab', '')
        await strongBan(deps, 'ab', {})
        expect(calls.length).toBeGreaterThan(0)
    })
    it('빈 data 는 원본처럼 TypeError', async () => {
        const { deps } = setup()
        await expect(strongBan(deps, '', {})).rejects.toThrow(new TypeError("Cannot read properties of undefined (reading 'toLocaleUpperCase')"))
        await expect(strongBan(deps, '', {})).rejects.toBeInstanceOf(TypeError)
    })
    it("키는 'strongBan_' + data 이고 결과가 저장되며 같은 bias 객체가 돌아온다", async () => {
        const { cache, deps } = setup()
        const bias: { [k: number]: number } = { 5: 1 }
        const r = await strongBan(deps, 'ab', bias)
        expect(r).toBe(bias)
        expect(await cache.get('strongBan_ab')).toBe(JSON.stringify(bias))
    })
    it('손으로 계산한 bias: data "ab" 의 첫 글자 소문자(97), 대문자(65)만 -100', async () => {
        // 원본 식: 4번 단계가 banChars 첫 토큰을 모두 unban 목록에 넣으므로 c, c+alt 는 걸리지 않는다.
        // alt+c 의 첫 토큰이 banChars 가 아닌 alt[0] 일 때만 걸린다. charAlt 의 첫 글자는 a, a, A, a, A, a.
        const { deps } = setup()
        const r = await strongBan(deps, 'ab', { 5: 1 })
        expect(r).toEqual({ 5: 1, 97: -100, 65: -100 })
    })
    it('호출 순서: 먼저 banChars 의 각 글자, 그 뒤 글자마다 c, alt+c, c+alt 를 charAlt 순서로', async () => {
        const { calls, deps } = setup()
        await strongBan(deps, 'ab', {})
        const banChars = " !\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~“”‘’«»「」…–―※"
        const chars = [...banChars]
        expect(calls.slice(0, chars.length)).toEqual(chars)
        const alts = ['ab', 'ab', 'AB', 'ab', 'Ab', 'ab']
        const second = calls.slice(chars.length, chars.length + 1 + alts.length * 2)
        expect(second).toEqual([
            ' ',
            ...alts.flatMap((a) => [a + ' ', ' ' + a]),
        ])
        expect(calls.length).toBe(chars.length + chars.length * (1 + alts.length * 2))
    })
    it("language 'tr' 이면 'i' 의 대문자 'İ' 가 쓰이고, 'en' 이면 쓰이지 않는다", async () => {
        const tr = setup('tr')
        await strongBan(tr.deps, 'i', {})
        expect(tr.calls).toContain('İ ')
        const en = setup('en')
        await strongBan(en.deps, 'i', {})
        expect(en.calls).not.toContain('İ ')
        expect(en.calls).toContain('I ')
    })
    it('data[0] 은 UTF-16 한 단위, trim 된 값이 쓰인다', async () => {
        const { calls, deps } = setup()
        await strongBan(deps, ' x', {})
        expect(calls).toContain('x ')
        expect(calls).toContain(' x ')
    })
})
