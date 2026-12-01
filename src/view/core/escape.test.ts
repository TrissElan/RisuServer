// html 로 끼우는 값의 이스케이프 시험. AGENTS.md 화면을 만드는 방식(글 자리와 속성 자리를 가리지 않고 & < > " ' 를 이스케이프).
// 기대값은 브라우저(jsdom)가 푼 DOM 에서 구한다.
import fs from 'node:fs'
import path from 'node:path'
import { JSDOM } from 'jsdom'
import { describe, expect, it } from 'vitest'
import { attr, av, classAttr, esc, html, raw, styleAttr } from './html'
import { escapeHtml } from './svelteAttrs'

const { document } = (new JSDOM('') as unknown as { window: { document: Document } }).window

function parse(s: string): DocumentFragment {
    const t = document.createElement('template')
    t.innerHTML = s
    return t.content
}

const attacks = [
    '&', '<', '>', '"', "'",
    'x" onerror="alert(1)',
    "x' onerror='alert(1)",
    '</p><script>alert(1)</script>',
    '"><img src=x onerror=alert(1)>',
    '&amp;&lt;',
    '<!--x-->',
    'javascript:alert(1)',
]

describe('글 자리', () => {
    for (const v of attacks) {
        it(`${JSON.stringify(v)}`, () => {
            const c = parse(html`<p>${v}</p>`.html)
            expect(c.querySelectorAll('*').length).toBe(1)
            expect(c.querySelector('p')!.textContent).toBe(v)
        })
    }
})

function checkAttr(src: string, expected: string, name = 'title'): void {
    const c = parse(src)
    expect(c.querySelectorAll('*').length).toBe(1)
    const el = c.querySelector('*')!
    expect(el.attributes.length).toBe(1)
    expect(el.getAttribute(name)).toBe(expected)
}

describe('속성 자리', () => {
    for (const v of attacks) {
        it(`큰따옴표 ${JSON.stringify(v)}`, () => {
            checkAttr(html`<div title="${v}"></div>`.html, v)
        })
        it(`홑따옴표 ${JSON.stringify(v)}`, () => {
            checkAttr(html`<div title='${v}'></div>`.html, v)
        })
        it(`style ${JSON.stringify(v)}`, () => {
            checkAttr(html`<div style="color: ${v}"></div>`.html, 'color: ' + v, 'style')
        })
        // javascript: 도 그대로 들어간다. 원본 svelte 도 주소를 거르지 않는다.
        it(`src ${JSON.stringify(v)}`, () => {
            checkAttr(html`<img src="${v}">`.html, v, 'src')
        })
        it(`href ${JSON.stringify(v)}`, () => {
            checkAttr(html`<a href="${v}">x</a>`.html, v, 'href')
        })
        it(`av ${JSON.stringify(v)}`, () => {
            checkAttr(html`<div title="${av(v)}"></div>`.html, v)
        })
        it(`attr ${JSON.stringify(v)}`, () => {
            checkAttr(html`<div${attr('title', v)}></div>`.html, v)
        })
        it(`classAttr ${JSON.stringify(v)}`, () => {
            checkAttr(html`<div${classAttr(v)}></div>`.html, v, 'class')
        })
        it(`styleAttr(attr 로) ${JSON.stringify(v)}`, () => {
            checkAttr(html`<div${attr('style', 'color: ' + v)}></div>`.html, 'color: ' + v, 'style')
        })
        if (!v.includes(';') && !v.includes(':')) {
            it(`styleAttr ${JSON.stringify(v)}`, () => {
                checkAttr(html`<div${styleAttr('color: ' + v)}></div>`.html, 'color: ' + v, 'style')
            })
        }
    }
    for (const v of attacks.filter((x) => !/\s/.test(x))) {
        it(`따옴표 없음 ${JSON.stringify(v)}`, () => {
            checkAttr(html`<div title=${v}></div>`.html, v)
        })
    }
})

describe('중첩과 raw', () => {
    for (const v of attacks) {
        it(`중첩 ${JSON.stringify(v)}`, () => {
            const c = parse(html`<p>${html`<b>${v}</b>`}</p>`.html)
            expect(c.querySelector('b')!.textContent).toBe(v)
        })
    }
    it('raw 는 그대로', () => {
        expect(html`${raw('<b>x</b>')}`.html).toBe('<b>x</b>')
    })
})

describe('글자 단위', () => {
    const src = `a&b<c>"d'e`
    it('esc, av', () => {
        expect(esc(src)).toBe('a&amp;b&lt;c&gt;&quot;d&#39;e')
        expect(av(src).html).toBe('a&amp;b&lt;c&gt;&quot;d&#39;e')
    })
    it('escapeHtml 은 svelte 규칙 그대로', () => {
        expect(escapeHtml(src)).toBe('a&amp;b&lt;c>"d\'e')
        expect(escapeHtml(src, true)).toBe('a&amp;b&lt;c>&quot;d\'e')
    })
})

function listTs(dir: string, out: string[] = []): string[] {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, e.name)
        if (e.isDirectory()) {
            listTs(p, out)
        } else if (e.name.endsWith('.ts') && !e.name.endsWith('.test.ts') && !e.name.endsWith('.testkit.ts')) {
            out.push(p)
        }
    }
    return out
}

describe('소스 검사', () => {
    // 다섯 글자 이스케이프는 따옴표 없는 속성에서 공백을 막지 못하므로 그런 자리를 두지 않는다. AGENTS.md 화면을 만드는 방식.
    it('따옴표 없는 속성 값 자리가 없다', () => {
        const hits: string[] = []
        for (const f of listTs(path.join(__dirname, '..'))) {
            const lines = fs.readFileSync(f, 'utf8').split('\n')
            lines.forEach((line, i) => {
                if (/[A-Za-z-]=\$\{/.test(line)) {
                    hits.push(`${f}:${i + 1}`)
                }
            })
        }
        expect(hits).toEqual([])
    })
})
