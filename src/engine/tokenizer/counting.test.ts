import { describe, expect, it } from 'vitest'
import { tokenize, tokenizeAccurate, tokenizeNum, tokenizerChar } from './counting'

const encode = async (t: string) => Array.from({ length: [...t].length }, (_, i) => i)

describe('counting (원본 tokenizer.ts:389-406, 486-489)', () => {
    it('tokenizeAccurate: 첫 {{slot}} 하나만 지우고 parse 에 옵션을 넘긴다', async () => {
        const seen: any[] = []
        const parse = (text: string, arg?: any) => {
            seen.push([text, arg])
            return 'xyz'
        }
        expect(await tokenizeAccurate(encode, parse, 'a{{slot}}b{{slot}}', true)).toBe(3)
        expect(await tokenizeAccurate(encode, parse, 'a{{slot}}b{{slot}}')).toBe(3)
        expect(seen[0]).toEqual(['ab{{slot}}', { tokenizeAccurate: true, consistantChar: true }])
        expect(seen[1][0]).toBe('ab{{slot}}')
        expect(seen[1][1]).toEqual({ tokenizeAccurate: true, consistantChar: undefined })
        expect(Object.keys(seen[1][1]).sort()).toEqual(['consistantChar', 'tokenizeAccurate'])
    })
    it('tokenizeAccurate: parse 결과의 길이를 센다', async () => {
        expect(await tokenizeAccurate(encode, () => 'abcde', 'q')).toBe(5)
    })
    it('tokenizerChar: name\\nfirstMessage\\ndesc 를 센다', async () => {
        const seen: string[] = []
        const enc = async (t: string) => { seen.push(t); return [1, 2, 3] }
        expect(await tokenizerChar(enc, { name: 'N', firstMessage: 'F', desc: 'D' })).toBe(3)
        expect(seen).toEqual(['N\nF\nD'])
        expect(await tokenizerChar(encode, { name: 'N', firstMessage: 'F', desc: 'D' })).toBe(5)
    })
    it('tokenize 는 길이, tokenizeNum 은 encode 결과 그대로', async () => {
        expect(await tokenize(encode, 'abc')).toBe(3)
        const arr = new Uint32Array([4, 5])
        expect(await tokenizeNum(async () => arr, 'x')).toBe(arr)
    })
})
