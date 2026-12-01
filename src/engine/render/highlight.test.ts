import { describe, it, expect } from 'vitest'
import hljsFull from 'highlight.js'
import { createCodeHighlighter } from './highlight'

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const ph = (lang: string, code: string) => `<pre-hljs-placeholder lang="${lang}">${code}</pre-hljs-placeholder>`

// 기대값의 강조 결과는 highlight.js 전체 번들(원본이 쓰는 같은 라이브러리)로 따로 구한다.
const expected = (language: string, ext: string, code: string) =>
    `<pre class="hljs" x-hl-lang="${ext}"><code>${hljsFull.highlight(code, { language, ignoreIllegals: true }).value}</code></pre>`

// 원본 reference/src/ts/parser/parser.svelte.ts:229-386 의 표: [들어온 lang, 실제 언어, 확장자]
const table: [string, string, string][] = [
    ['bash', 'bash', 'sh'],
    ['c', 'cpp', 'c'],
    ['cpp', 'cpp', 'cpp'],
    ['cs', 'csharp', 'cs'],
    ['csharp', 'csharp', 'cs'],
    ['css', 'css', 'css'],
    ['dart', 'dart', 'dart'],
    ['html', 'xml', 'html'],
    ['svg', 'xml', 'svg'],
    ['xml', 'xml', 'xml'],
    ['java', 'java', 'java'],
    ['js', 'javascript', 'js'],
    ['jsx', 'javascript', 'js'],
    ['javascript', 'javascript', 'js'],
    ['json', 'json', 'json'],
    ['lua', 'lua', 'lua'],
    ['markdown', 'markdown', 'md'],
    ['md', 'markdown', 'md'],
    ['py', 'python', 'py'],
    ['python', 'python', 'py'],
    ['rust', 'rust', 'rs'],
    ['shell', 'shell', 'sh'],
    ['ts', 'typescript', 'ts'],
    ['tsx', 'typescript', 'ts'],
    ['typescript', 'typescript', 'ts'],
    ['txt', 'plaintext', 'txt'],
    ['vtt', 'plaintext', 'vtt'],
    ['yaml', 'yaml', 'yml'],
]

const sampleCode: Record<string, string> = {
    bash: 'echo "a" | grep a\n', cpp: 'int main() { return 0; }\n', csharp: 'class A { int x = 1; }\n',
    css: 'a { color: red; }\n', dart: 'void main() { print(1); }\n', xml: '<a href="x">t</a>\n',
    java: 'public class A { int x = 1; }\n', javascript: 'const a = () => 1;\n', json: '{"a": [1, true]}\n',
    lua: 'local a = 1\nprint(a)\n', markdown: '# title\n*a*\n', python: 'def f(x):\n    return x\n',
    rust: 'fn main() { let x = 1; }\n', shell: '$ ls -la\n', typescript: 'const a: number = 1;\n',
    plaintext: 'plain text\n', yaml: 'a: 1\nb: [x]\n',
}

describe('createCodeHighlighter (원본 210-410)', () => {
    it.each(table)('lang %s -> %s, x-hl-lang=%s (229-376)', async (lang, language, ext) => {
        const hl = createCodeHighlighter()
        const code = sampleCode[language]
        const out = await hl.highlightPlaceholders(ph(lang, code), 'Error', esc)
        if(language === 'shell'){
            // 같은 인스턴스에 bash 가 없으면 highlight.js 는 shell 의 하위 언어(bash)를 붙이지 않는다. 전체 번들은 bash 가 있어 기대값이 다르다.
            expect(out).toBe('<pre class="hljs" x-hl-lang="sh"><code><span class="hljs-meta prompt_">$ </span>ls -la\n</code></pre>')
            return
        }
        expect(out).toBe(expected(language, ext, code))
    })

    it('강조가 실제로 일어난다 (hljs- 클래스가 붙는다)', async () => {
        const out = await createCodeHighlighter().highlightPlaceholders(ph('js', 'const a = 1;\n'), 'Error', esc)
        expect(out).toContain('<span class="hljs-keyword">const</span>')
    })

    it('모르는 언어는 none: 이스케이프만 한 pre/code (382-385, 390-392)', async () => {
        const out = await createCodeHighlighter().highlightPlaceholders(ph('foo', '<b>x</b>\n'), 'Error', esc)
        expect(out).toBe('<pre><code>&lt;b&gt;x&lt;/b&gt;\n</code></pre>')
    })

    it('대소문자를 그대로 비교한다: JS 는 모르는 언어 (229)', async () => {
        const out = await createCodeHighlighter().highlightPlaceholders(ph('JS', 'a\n'), 'Error', esc)
        expect(out).toBe('<pre><code>a\n</code></pre>')
    })

    it('빈 lang 은 placeholder 로 잡히지 않아 그대로 돌려준다 (212-215)', async () => {
        const input = '<pre-hljs-placeholder lang="">a</pre-hljs-placeholder>'
        expect(await createCodeHighlighter().highlightPlaceholders(input, 'Error', esc)).toBe(input)
    })

    it('risuerror: 오류 제목을 넣은 div (377-381, 393-395)', async () => {
        const out = await createCodeHighlighter().highlightPlaceholders(ph('risuerror', 'bad <x>\n'), '오류', esc)
        expect(out).toBe('<div class="risu-error"><h1>오류</h1>bad &lt;x&gt;\n</div>')
    })

    it('placeholder 가 없으면 그대로 돌려준다 (213-215)', async () => {
        const input = '<p>hello</p>'
        expect(await createCodeHighlighter().highlightPlaceholders(input, 'Error', esc)).toBe(input)
    })

    it('여러 placeholder 를 각각 처리하고 바깥 글은 둔다 (217-406)', async () => {
        const hl = createCodeHighlighter()
        const out = await hl.highlightPlaceholders(`A${ph('json', '{"a":1}\n')}B${ph('foo', 'z\n')}C`, 'Error', esc)
        expect(out).toBe(`A${expected('json', 'json', '{"a":1}\n')}B<pre><code>z\n</code></pre>C`)
    })

    it('같은 언어를 두 번째에는 다시 불러오지 않고 같은 결과를 낸다 (233)', async () => {
        const hl = createCodeHighlighter()
        const a = await hl.highlightPlaceholders(ph('css', 'a { color: red; }\n'), 'Error', esc)
        const b = await hl.highlightPlaceholders(ph('css', 'a { color: red; }\n'), 'Error', esc)
        expect(a).toBe(b)
    })

    it('치환 문자열의 $& 가 해석되는 원본 동작을 그대로 둔다 (391)', async () => {
        const placeholder = ph('foo', 'a$&b\n')
        const out = await createCodeHighlighter().highlightPlaceholders(placeholder, 'Error', (s) => s)
        expect(out).toBe(`<pre><code>a${placeholder}b\n</code></pre>`)
    })

    it('줄바꿈이 든 code 도 s 플래그로 잡는다 (212)', async () => {
        const out = await createCodeHighlighter().highlightPlaceholders(ph('txt', 'a\nb\nc\n'), 'Error', esc)
        expect(out).toBe(expected('plaintext', 'txt', 'a\nb\nc\n'))
    })

    it('강조기는 만들 때마다 따로라 언어 등록이 섞이지 않는다', async () => {
        const a = createCodeHighlighter()
        const b = createCodeHighlighter()
        await a.highlightPlaceholders(ph('lua', 'local a = 1\n'), 'Error', esc)
        expect(await b.highlightPlaceholders(ph('lua', 'local a = 1\n'), 'Error', esc)).toBe(expected('lua', 'lua', 'local a = 1\n'))
    })
})
