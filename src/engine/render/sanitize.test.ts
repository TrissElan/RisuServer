import { describe, it, expect } from 'vitest'
import type { HtmlDomWindow } from '../../ports/htmlDom'
import { createJsdomWindow } from '../../adapters/render/jsdomWindow'
import { createHtmlSanitizer, ONBOARDING_PURIFY_CONFIG, TRIM_PURIFY_CONFIG } from './sanitize'

const win: HtmlDomWindow = createJsdomWindow()
const s = createHtmlSanitizer(win)
const plain = {}
const hide = { hideAllImages: true }

// 훅의 동작은 원본 reference/src/ts/parser/parser.svelte.ts:46-123 을 따라가 구했다.
describe('class 훅 (원본 88-101)', () => {
    it('hljs, x-risu- 로 시작하지 않으면 x-risu- 접두를 붙인다', () => {
        expect(s.sanitize(plain, '<div class="a hljs-x x-risu-b hljs c">x</div>')).toBe('<div class="x-risu-a hljs-x x-risu-b hljs x-risu-c">x</div>')
    })
})

describe('href 훅 (원본 102-109)', () => {
    it('http:// 와 https:// 는 두고 target=_blank 를 붙인다', () => {
        expect(s.sanitize(plain, '<a href="http://a.test/">x</a>')).toBe('<a href="http://a.test/" target="_blank">x</a>')
        expect(s.sanitize(plain, '<a href="https://a.test/">x</a>')).toBe('<a href="https://a.test/" target="_blank">x</a>')
    })
    it('javascript: 와 상대 주소는 빈 값으로 만든다', () => {
        expect(s.sanitize(plain, '<a href="javascript:alert(1)">x</a>')).toBe('<a href="">x</a>')
        expect(s.sanitize(plain, '<a href="/rel/path">x</a>')).toBe('<a href="">x</a>')
        expect(s.sanitize(plain, '<a href="mailto:a@b.c">x</a>')).toBe('<a href="">x</a>')
    })
})

describe('rel 훅 (원본 110-113)', () => {
    it('rel 은 늘 noopener noreferrer', () => {
        expect(s.sanitize(plain, '<a href="https://a.test/" rel="opener">x</a>')).toContain('rel="noopener noreferrer"')
    })
})

describe('iframe (원본 47-52)', () => {
    it('youtube embed 만 허용한다', () => {
        const ok = s.sanitize(plain, '<iframe src="https://www.youtube.com/embed/abc"></iframe>', TRIM_PURIFY_CONFIG)
        expect(ok).toContain('<iframe')
        expect(ok).toContain('src="https://www.youtube.com/embed/abc"')
    })
    it('다른 주소와 src 없는 iframe 은 지운다', () => {
        expect(s.sanitize(plain, 'a<iframe src="https://evil.test/x"></iframe>b', TRIM_PURIFY_CONFIG)).toBe('ab')
        expect(s.sanitize(plain, 'a<iframe></iframe>b', TRIM_PURIFY_CONFIG)).toBe('ab')
        expect(s.sanitize(plain, 'a<iframe src="https://www.youtube.com/watch?v=1"></iframe>b', TRIM_PURIFY_CONFIG)).toBe('ab')
    })
})

describe('img 훅 (원본 53-73)', () => {
    it('loading 과 decoding 이 없으면 lazy, async 를 넣는다', () => {
        const out = s.sanitize(plain, '<img src="https://a.test/x.png">')
        expect(out).toContain('loading="lazy"')
        expect(out).toContain('decoding="async"')
    })
    it('이미 있으면 그대로 둔다', () => {
        const out = s.sanitize(plain, '<img src="https://a.test/x.png" loading="eager" decoding="sync">')
        expect(out).toContain('loading="eager"')
        expect(out).toContain('decoding="sync"')
        expect(out).not.toContain('lazy')
    })
    it('hideAllImages 면 src 를 /none.webp, alt 를 ? 로 바꾸고 loading 은 넣지 않는다 (55-63)', () => {
        const out = s.sanitize(hide, '<img src="https://a.test/x.png" alt="orig">')
        expect(out).toContain('src="/none.webp"')
        expect(out).toContain('alt="?"')
        expect(out).not.toContain('loading')
    })
    it('hideAllImages 라도 1x1 gif 데이터는 그대로 둔다 (58)', () => {
        const src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'
        expect(s.sanitize(hide, `<img src="${src}">`)).toContain(`src="${src}"`)
    })
    it('hideAllImages 의 src 없는 img 는 건드리지 않는다 (57-58)', () => {
        const out = s.sanitize(hide, '<img alt="a">')
        expect(out).not.toContain('none.webp')
    })
})

describe('style 훅 (원본 78-87)', () => {
    it('hideAllImages 면 background 의 url 을 지운다', () => {
        expect(s.sanitize(hide, '<div style="background-image:url(https://a.test/x.png);color:red">x</div>')).toBe('<div style="color:red">x</div>')
        expect(s.sanitize(hide, '<div style="background: red url(https://a.test/x.png) no-repeat;color:blue">x</div>')).toBe('<div style="color:blue">x</div>')
    })
    it('hideAllImages 가 아니면 그대로', () => {
        expect(s.sanitize(plain, '<div style="color:red">x</div>')).toBe('<div style="color:red">x</div>')
        expect(s.sanitize(plain, '<div style="background-image:url(https://a.test/x.png)">x</div>')).toContain('background-image')
    })
})

describe('blob:, asset: src (원본 117-123)', () => {
    it('img, video, audio, source 의 blob:, asset: src 를 지키고 다른 scheme 은 지운다', () => {
        expect(s.sanitize(plain, '<img src="blob:http://a/1">')).toContain('src="blob:http://a/1"')
        expect(s.sanitize(plain, '<img src="asset://localhost/p.png">')).toContain('src="asset://localhost/p.png"')
        expect(s.sanitize(plain, '<video src="blob:http://a/2"></video>')).toContain('src="blob:http://a/2"')
        expect(s.sanitize(plain, '<audio src="asset://x/a.mp3"></audio>')).toContain('src="asset://x/a.mp3"')
        expect(s.sanitize(plain, '<video><source src="blob:http://a/3"></video>')).toContain('src="blob:http://a/3"')
        expect(s.sanitize(plain, '<img src="javascript:alert(1)">')).not.toContain('javascript')
    })
})

describe('hideAllImages 상태 (원본 55, 80)', () => {
    it('호출이 끝나면 되돌려 다음 호출에 새지 않는다', () => {
        s.sanitize(hide, '<img src="https://a.test/x.png">')
        expect(s.sanitize(plain, '<img src="https://a.test/x.png">')).toContain('src="https://a.test/x.png"')
    })
    it('두 sanitizer 는 서로 영향이 없다', () => {
        const other = createHtmlSanitizer(win)
        expect(other.sanitize(hide, '<img src="https://a.test/x.png">')).toContain('none.webp')
        expect(s.sanitize(plain, '<img src="https://a.test/x.png">')).not.toContain('none.webp')
    })
})

describe('sanitize 설정과 sanitizeToBody (원본 783-793, 830-833)', () => {
    it('기본 설정은 script 와 on* 속성을 지운다', () => {
        expect(s.sanitize(plain, '<p onclick="x()">a</p><script>x()</script>')).toBe('<p>a</p>')
    })
    it('TRIM 설정은 style, risu-style, risu-* 속성을 허용한다', () => {
        const out = s.sanitize(plain, '<risu-style>aa</risu-style><div risu-btn="x" x-hl-lang="js">a</div>', TRIM_PURIFY_CONFIG)
        expect(out).toBe('<risu-style>aa</risu-style><div risu-btn="x" x-hl-lang="js">a</div>')
    })
    it('ONBOARDING 설정만 risu-change-var-* 를 허용한다', () => {
        const html = '<div risu-change-var-name="a" risu-change-var-value="b">x</div>'
        expect(s.sanitize(plain, html, TRIM_PURIFY_CONFIG)).toBe('<div>x</div>')
        expect(s.sanitize(plain, html, ONBOARDING_PURIFY_CONFIG)).toBe(html)
    })
    it('ONBOARDING 설정은 TRIM 설정의 값을 그대로 포함한다', () => {
        for (const t of TRIM_PURIFY_CONFIG.ADD_TAGS) expect(ONBOARDING_PURIFY_CONFIG.ADD_TAGS).toContain(t)
        for (const t of TRIM_PURIFY_CONFIG.ADD_ATTR) expect(ONBOARDING_PURIFY_CONFIG.ADD_ATTR).toContain(t)
    })
    it('FORBID_TAGS, FORBID_ATTR', () => {
        expect(s.sanitize(plain, '<a href="https://a.test/">l</a><b style="color:red" class="c">t</b>', { FORBID_TAGS: ['a'], FORBID_ATTR: ['style', 'href', 'class'] })).toBe('l<b>t</b>')
    })
    it('sanitizeToBody 는 sanitize 된 body 요소를 돌려준다', () => {
        const body = s.sanitizeToBody(plain, '<p class="a">x</p><script>y</script>', {})
        expect(body?.innerHTML).toBe('<p class="x-risu-a">x</p>')
        expect(body?.nodeName).toBe('BODY')
    })
    it('sanitizeToBody 도 hideAllImages 를 따른다', () => {
        const body = s.sanitizeToBody(hide, '<img src="https://a.test/x.png">', {})
        expect(body?.innerHTML).toContain('none.webp')
    })
})
