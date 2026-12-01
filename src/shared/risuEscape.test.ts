import { describe, it, expect } from 'vitest'
import { risuUnescape, risuEscape } from './risuEscape'

// 기대값은 원본 reference/src/ts/parser/parser.svelte.ts:126-154 의 표에서 구했다.
describe('risuUnescape', () => {
    it('U+E9B8~U+E9BF 여덟 글자를 각각 { } ( ) &lt; &gt; : ; 로 바꾼다', () => {
        const expected = ['{', '}', '(', ')', '&lt;', '&gt;', ':', ';']
        for (let i = 0; i < 8; i++) {
            expect(risuUnescape(String.fromCharCode(0xE9B8 + i))).toBe(expected[i])
        }
        expect(risuUnescape('a\uE9B8b\uE9BFc')).toBe('a{b;c')
    })

    it('범위 밖 글자는 그대로 둔다', () => {
        for (const s of ['\uE9B7', '\uE9C0', '\u{1F600}', '\uD83D', '\uDE00', 'abc {}()']) {
            expect(risuUnescape(s)).toBe(s)
        }
        expect(risuUnescape('\uD83D\uE9B8\uDE00')).toBe('\uD83D{\uDE00')
    })
})

describe('risuEscape', () => {
    it('{ } ( ) 만 바꾼다', () => {
        expect(risuEscape('{}()')).toBe('\uE9B8\uE9B9\uE9BA\uE9BB')
    })

    it('나머지는 그대로 둔다', () => {
        for (const s of ['<>:;&lt;', '[]', '\u{1F600}', 'abc']) {
            expect(risuEscape(s)).toBe(s)
        }
    })

    it('escape 뒤 unescape 하면 { } ( ) 가 돌아온다', () => {
        expect(risuUnescape(risuEscape('a{b}(c)'))).toBe('a{b}(c)')
    })
})
