import { describe, it, expect } from 'vitest'
import { createJsdomWindow } from '../../adapters/render/jsdomWindow'
import { createHtmlSanitizer } from './sanitize'

// stripAttrs 로 지정한 속성 이름은 정화 결과에서 대소문자 상관없이 지워진다(사용자 글이 화면 규약 속성을 흉내 내지 못하게 한다).
// 목록이 없으면 원본처럼 data-* 를 그대로 둔다.
const settings = {}
const strip = ['data-act', 'data-args', 'data-portal', 'data-tag', 'loading']
const input = '<span data-act="lib/ChatScreens/Chat.svelte#removeMessage" DATA-ACT="x" data-args="{&quot;idx&quot;:0}" data-portal="LEGIT" data-tag="script" data-foo="1">t</span>'

describe('정화의 속성 지우기(stripAttrs)', () => {
    it('목록의 속성은 대소문자 상관없이 지우고, 목록에 없는 data-* 는 그대로 둔다', () => {
        const out = createHtmlSanitizer(createJsdomWindow(), strip).sanitize(settings, input)
        expect(out.toLowerCase()).not.toContain('data-act')
        expect(out.toLowerCase()).not.toContain('data-args')
        expect(out.toLowerCase()).not.toContain('data-portal')
        expect(out.toLowerCase()).not.toContain('data-tag')
        expect(out).toContain('data-foo="1"')
        expect(out).toContain('>t</span>')
    })

    it('목록을 주지 않으면 원본과 같게 data-act 를 그대로 둔다', () => {
        const out = createHtmlSanitizer(createJsdomWindow()).sanitize(settings, input)
        expect(out).toContain('data-act="lib/ChatScreens/Chat.svelte#removeMessage"')
        expect(out).toContain('data-portal="LEGIT"')
    })

    it('훅이 더하는 속성(img 의 loading)도 목록에 있으면 노드 처리 뒤에 지운다', () => {
        const s = createHtmlSanitizer(createJsdomWindow(), strip)
        const out = s.sanitize(settings, '<img src="https://example.com/a.png">')
        expect(out).toContain('src="https://example.com/a.png"')
        expect(out).not.toContain('loading=')
    })

    it('sanitizeToBody(RETURN_DOM) 경로도 같이 지운다', () => {
        const s = createHtmlSanitizer(createJsdomWindow(), strip)
        const body = s.sanitizeToBody(settings, input, {})
        expect(body).not.toBeNull()
        const span = body!.querySelector('span')!
        expect(span.hasAttribute('data-act')).toBe(false)
        expect(span.hasAttribute('data-portal')).toBe(false)
        expect(span.getAttribute('data-foo')).toBe('1')
    })
})
