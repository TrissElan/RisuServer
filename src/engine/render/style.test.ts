import { describe, it, expect, vi } from 'vitest'
import { decodeStyleContent, encodeStyle } from './style'
import type { RenderSettings } from './types'

const hex = (s: string) => Array.from(new TextEncoder().encode(s), (b) => b.toString(16).padStart(2, '0')).join('')
const decode = (css: string, settings: Partial<RenderSettings> = {}) =>
    decodeStyleContent({ parseCbs: (t) => t, settings: settings as RenderSettings }, hex(css))

// 기대값은 원본 reference/src/ts/parser/parser.svelte.ts:957-1029 를 따라가 구했다.
describe('encodeStyle (원본 957-962)', () => {
    it('<style> 본문을 hex 로 감싼 risu-style 로 바꾼다', () => {
        expect(encodeStyle('a<style>.x{color:red}</style>b')).toBe(`a<risu-style>${hex('.x{color:red}')}</risu-style>b`)
    })

    it('여러 개, 여러 줄(s 플래그)을 모두 바꾼다', () => {
        expect(encodeStyle('<style>a\nb</style>-<style>c</style>')).toBe(`<risu-style>${hex('a\nb')}</risu-style>-<risu-style>${hex('c')}</risu-style>`)
    })

    it('한글 같은 비 ASCII 는 UTF-8 바이트로 hex 가 된다', () => {
        expect(encodeStyle('<style>.가{}</style>')).toBe(`<risu-style>${hex('.가{}')}</risu-style>`)
    })

    it('style 이 없으면 그대로, 빈 style 은 건드리지 않는다 (.+? 는 한 글자 이상)', () => {
        expect(encodeStyle('plain')).toBe('plain')
        expect(encodeStyle('<style></style>')).toBe('<style></style>')
    })

    it('속성이 붙은 <style> 은 바꾸지 않는다', () => {
        expect(encodeStyle('<style media="x">a</style>')).toBe('<style media="x">a</style>')
    })

    it('연속으로 불러도 결과가 같다 (공유 정규식의 lastIndex 영향이 없다)', () => {
        const a = encodeStyle('<style>a</style>')
        const b = encodeStyle('<style>a</style>')
        expect(a).toBe(b)
    })
})

describe('decodeStyleContent (원본 999-1029)', () => {
    it('선택자 앞에 .chattext 를 붙이고 class 에 x-risu- 접두를 붙인다 (964-984)', () => {
        expect(decode('.mybox { color: red; }')).toEqual({ css: '.chattext .x-risu-mybox{color:red;}' })
    })

    it('이미 x-risu- 로 시작하는 class 는 그대로 (973)', () => {
        expect(decode('.x-risu-a{color:red}')).toEqual({ css: '.chattext .x-risu-a{color:red;}' })
    })

    it('선택자 목록과 class 가 아닌 선택자 (967-983)', () => {
        expect(decode('.a .b, #c{color:red}')).toEqual({ css: '.chattext .x-risu-a .x-risu-b,.chattext #c{color:red;}' })
    })

    it('@media 안의 규칙도 바꾼다 (986-990)', () => {
        expect(decode('@media (max-width: 600px){ .box { display:none; } }')).toEqual({
            css: '@media (max-width: 600px){.chattext .x-risu-box{display:none;}}',
        })
    })

    it('@supports 안의 규칙도 바꾼다 (986)', () => {
        const out = decode('@supports (display:grid){ .g { display:grid; } }')
        expect(out.css).toContain('.chattext .x-risu-g{display:grid;}')
    })

    it('@import 가 data: 로 시작하면 data:, 로 바꾼다 (991-995)', () => {
        expect(decode('@import data:text/css,a{};').css).toContain('@import data:,;')
    })

    it('@import 가 data: 가 아니면 둔다 (992)', () => {
        expect(decode('@import https://x.test/a.css;').css).toContain('@import https://x.test/a.css;')
    })

    it('parseCbs 를 인자 하나로 부른다 (1008)', () => {
        const parseCbs = vi.fn((t: string) => t.replace('RED', 'red'))
        const out = decodeStyleContent({ parseCbs, settings: {} as RenderSettings }, hex('.a{color:RED}'))
        expect(out.css).toBe('.chattext .x-risu-a{color:red;}')
        expect(parseCbs).toHaveBeenCalledTimes(1)
        expect(parseCbs.mock.calls[0].length).toBe(1)
        expect(parseCbs.mock.calls[0][0]).toBe('.a{color:RED}')
    })

    it('파싱 오류: returnCSSError 가 참이면 CSS ERROR 글 (1024-1026)', () => {
        const out = decode('.a{color:red', { returnCSSError: true })
        expect(out.css).toBeUndefined()
        expect(out.fallback?.startsWith('CSS ERROR: ')).toBe(true)
    })

    it('파싱 오류: returnCSSError 가 거짓이거나 없으면 빈 글 (1027)', () => {
        expect(decode('.a{color:red', { returnCSSError: false })).toEqual({ fallback: '' })
        expect(decode('.a{color:red')).toEqual({ fallback: '' })
    })
})
