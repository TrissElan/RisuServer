import { describe, it, expect, vi } from 'vitest'
import { createMarkdownEngines, renderMarkdown } from './markdown'
import type { RenderSettings } from './types'

const logger = () => ({ debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() })
const make = (settings: Partial<RenderSettings> = {}) => ({ settings: settings as RenderSettings, logger: logger() })
const { md, mdHighlight } = createMarkdownEngines()

// 기대값은 원본 reference/src/ts/parser/parser.svelte.ts 를 따라가 손으로 구했다.
describe('따옴표 분기 (원본 185-205)', () => {
    it('기본: quote2 / quote1 mark 로 감싼다 (203-204)', () => {
        expect(renderMarkdown(make(), md, '"hi"')).toBe('<p><mark risu-mark="quote2">“hi”</mark></p>\n')
        expect(renderMarkdown(make(), md, "'hi'")).toBe('<p><mark risu-mark="quote1">‘hi’</mark></p>\n')
    })

    it('입력의 둥근 따옴표는 곧은 따옴표로 바꾼 뒤 처리한다 (183)', () => {
        expect(renderMarkdown(make(), md, '“hi”')).toBe(renderMarkdown(make(), md, '"hi"'))
        expect(renderMarkdown(make(), md, '‘hi’')).toBe(renderMarkdown(make(), md, "'hi'"))
    })

    it('unformatQuotes: mark 없이 따옴표 글자만 (185-188)', () => {
        const ctx = make({ unformatQuotes: true })
        expect(renderMarkdown(ctx, md, '"hi"')).toBe('<p>“hi”</p>\n')
        expect(renderMarkdown(ctx, md, "'hi'")).toBe('<p>‘hi’</p>\n')
    })

    it('blockquoteStyling: 큰따옴표는 blockquote2, 작은따옴표는 blockquote1 (189-195)', () => {
        const ctx = make({ blockquoteStyling: true })
        expect(renderMarkdown(ctx, md, '"hi"')).toBe('<p><br><br><mark risu-mark="blockquote2">“hi”</mark><br><br></p>\n')
        expect(renderMarkdown(ctx, md, "'hi'")).toBe('<p><br><br><mark risu-mark="blockquote1">‘hi’</mark><br><br></p>\n')
    })

    it('blockquoteStyling: 큰따옴표 안의 작은따옴표는 quote1 (191)', () => {
        const ctx = make({ blockquoteStyling: true })
        expect(renderMarkdown(ctx, md, `"a 'b' c"`)).toBe(
            '<p><br><br><mark risu-mark="blockquote2">“a <mark risu-mark="quote1">‘b’</mark> c”</mark><br><br></p>\n'
        )
    })

    it('unformatQuotes 가 blockquoteStyling 보다 먼저다 (185, 189)', () => {
        const ctx = make({ unformatQuotes: true, blockquoteStyling: true })
        expect(renderMarkdown(ctx, md, '"hi"')).toBe('<p>“hi”</p>\n')
    })

    it('customQuotes 는 customQuotesData 를 쓴다 (158-160)', () => {
        const ctx = make({ customQuotes: true, customQuotesData: ['«', '»', '‹', '›'] })
        expect(renderMarkdown(ctx, md, '"hi"')).toBe('<p><mark risu-mark="quote2">«hi»</mark></p>\n')
        expect(renderMarkdown(ctx, md, "'hi'")).toBe('<p><mark risu-mark="quote1">‹hi›</mark></p>\n')
    })

    it('customQuotes 가 참이어도 데이터가 없으면 기본 따옴표 (159)', () => {
        const ctx = make({ customQuotes: true })
        expect(renderMarkdown(ctx, md, '"hi"')).toBe('<p><mark risu-mark="quote2">“hi”</mark></p>\n')
    })

    it('customQuotes 가 거짓이면 데이터를 무시한다 (158)', () => {
        const ctx = make({ customQuotes: false, customQuotesData: ['«', '»', '‹', '›'] })
        expect(renderMarkdown(ctx, md, '"hi"')).toBe('<p><mark risu-mark="quote2">“hi”</mark></p>\n')
    })
})

describe('수식 (원본 161-182)', () => {
    it('성공하면 MathML 로 바꾼다', () => {
        const out = renderMarkdown(make(), md, '$$x^2$$')
        expect(out).toContain('<math')
        expect(out).toContain('<msup>')
        expect(out).not.toContain('$$')
    })

    it('U+E9B8~E9BB 는 { } ( ) 로 되돌려 수식에 넣는다 (167-171)', () => {
        const out = renderMarkdown(make(), md, '$$\\frac\u{E9B8}1\u{E9B9}\u{E9B8}2\u{E9B9}$$')
        expect(out).toContain('<mfrac>')
    })

    it('실패하면 원문 그대로 두고 logger.error 를 부른다 (178-181)', () => {
        const ctx = make()
        const out = renderMarkdown(ctx, md, '$$\\frac{$$')
        expect(out).toBe('<p>$$\\frac{$$</p>\n')
        expect(ctx.logger.error).toHaveBeenCalledTimes(1)
        expect((ctx.logger.error as ReturnType<typeof vi.fn>).mock.calls[0][0]).toBe('KaTeX render error:')
    })

    it('여러 수식을 각각 처리한다 (gs 플래그)', () => {
        const out = renderMarkdown(make(), md, '$$a$$ and $$b$$')
        expect(out.match(/<math/g)?.length).toBe(2)
    })
})

describe('마크다운 엔진 (원본 24-44, 183)', () => {
    it('U+E9BC, E9BD 는 렌더 뒤 &lt; &gt; 로 바뀐다 (126-142)', () => {
        expect(renderMarkdown(make(), md, 'a\u{E9BC}b\u{E9BD}c')).toBe('<p>a&lt;b&gt;c</p>\n')
    })

    it('U+E9BE, E9BF 는 : ; 로 바뀐다 (133-134)', () => {
        expect(renderMarkdown(make(), md, 'a\u{E9BE}b\u{E9BF}c')).toBe('<p>a:b;c</p>\n')
    })

    it('breaks: 줄바꿈이 <br> 이 된다 (26)', () => {
        expect(renderMarkdown(make(), md, 'a\nb')).toBe('<p>a<br>\nb</p>\n')
    })

    it('html: 원시 HTML 을 통과시킨다 (25)', () => {
        expect(renderMarkdown(make(), md, '<b>x</b>')).toBe('<p><b>x</b></p>\n')
    })

    it('linkify 는 꺼져 있다 (27)', () => {
        expect(renderMarkdown(make(), md, 'http://a.com')).toBe('<p>http://a.com</p>\n')
    })

    it('code 규칙이 꺼져 있어 들여쓰기 코드가 문단이 된다 (43)', () => {
        expect(renderMarkdown(make(), md, '    x')).toBe('<p>x</p>\n')
    })

    it('mdHighlight: 언어가 있으면 placeholder 로 감싼다 (35-37)', () => {
        const out = renderMarkdown(make(), mdHighlight, '```js\nx\n```')
        expect(out).toBe('<pre-hljs-placeholder lang="js">x\n</pre-hljs-placeholder>\n')
    })

    it('mdHighlight: 언어가 없으면 기본 코드 블록 (38)', () => {
        const out = renderMarkdown(make(), mdHighlight, '```\nx\n```')
        expect(out).toBe('<pre><code>x\n</code></pre>\n')
    })

    it('엔진은 만들 때마다 따로다', () => {
        const a = createMarkdownEngines()
        const b = createMarkdownEngines()
        expect(a.md === b.md).toBe(false)
        expect(a.md === a.mdHighlight).toBe(false)
    })
})
