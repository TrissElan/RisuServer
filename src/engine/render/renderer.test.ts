import { describe, it, expect, vi } from 'vitest'
import type { HtmlDomNode, HtmlDomWindow } from '../../ports/htmlDom'
import { createJsdomWindow } from '../../adapters/render/jsdomWindow'
import { createRenderer } from './renderer'
import type { RenderContext, RenderSettings } from './types'

const jsdomWin = createJsdomWindow()
const win = (): HtmlDomWindow => jsdomWin

type Over = Partial<Omit<RenderContext, 'settings'>> & { settings?: Partial<RenderSettings> }
function makeCtx(over: Over = {}): RenderContext {
    const { settings, ...rest } = over
    return {
        settings: { assetMaxDifference: 2, ...settings } as RenderSettings,
        strings: { error: 'Error', cot: 'Chain of Thoughts', toolCalled: "Tool '{{tool}}' Called" },
        clientInfo: { screenWidth: 1, screenHeight: 1, language: 'en-US', timeZone: 'UTC' },
        logger: { debug() {}, info() {}, warn() {}, error() {} },
        parseCbs: (t) => t,
        findCharacterById: () => { throw new Error('unused') },
        currentCharacter: { image: '' } as RenderContext['currentCharacter'],
        getUserIcon: () => '',
        getModuleAssets: () => [],
        getFileSrc: async (p) => 'SRC:' + p,
        inlays: { get: async () => null, createUrl: () => '' },
        runDisplayScripts: async (_c, d) => ({ data: d }),
        ...rest,
    }
}

const charWithFoo = () => ({
    type: 'character', chaId: 'c1', additionalAssets: [['Foo', 'foo.png', 'png']], emotionImages: [],
}) as never

// 기대값은 원본 reference/src/ts/parser/parser.svelte.ts:740-781, 801-807, 933-954 를 따라가 구했다.
describe('parseMarkdown 모드 (원본 740-781)', () => {
    it('normal: 마크다운으로 렌더하고 sanitize 한다 (773-780)', async () => {
        const r = createRenderer({ window: win() })
        expect(await r.parseMarkdown(makeCtx(), '**b**')).toBe('<p><strong>b</strong></p>\n')
        expect(await r.parseMarkdown(makeCtx(), '<img src=x onerror=alert(1)>')).not.toContain('onerror')
    })

    it('back: 마크다운은 렌더하지 않고 sanitize 만 한다 (773, 780)', async () => {
        const r = createRenderer({ window: win() })
        expect(await r.parseMarkdown(makeCtx(), '**b**<script>x</script>', null, 'back')).toBe('**b**')
    })

    it('pretranslate: back 처럼 렌더하지 않는다 (773)', async () => {
        const r = createRenderer({ window: win() })
        expect(await r.parseMarkdown(makeCtx(), '**b**', null, 'pretranslate')).toBe('**b**')
    })

    it('notrim: 렌더만 하고 sanitize 하지 않는다 (776-778)', async () => {
        const r = createRenderer({ window: win() })
        const out = await r.parseMarkdown(makeCtx(), '<img src=x onerror=alert(1)>', null, 'notrim')
        expect(out).toContain('onerror=alert(1)')
        // 줄 하나를 다 차지하는 완전한 태그는 HTML 블록이라 <p> 로 감싸지 않는다(CommonMark 의 7번 HTML 블록)
        expect(out).toBe('<img src=x onerror=alert(1)>')
    })

    it('빈 입력은 normal 에서 빈 글이 된다 (811)', async () => {
        const r = createRenderer({ window: win() })
        expect(await r.parseMarkdown(makeCtx(), '', null, 'back')).toBe('')
    })

    it('코드 블록은 강조한다 (774, 210-410)', async () => {
        const r = createRenderer({ window: win() })
        const out = await r.parseMarkdown(makeCtx(), '```js\nconst a = 1;\n```')
        expect(out).toContain('<pre class="hljs" x-hl-lang="js"><code>')
        expect(out).toContain('hljs-keyword')
    })

    it('risuerror 코드 블록은 오류 제목을 쓴다 (393-395)', async () => {
        const r = createRenderer({ window: win() })
        const out = await r.parseMarkdown(makeCtx(), '```risuerror\nbad\n```', null, 'notrim')
        expect(out).toContain('<div class="risu-error"><h1>Error</h1>bad\n</div>')
    })

    it('생각 블록과 tool_call 을 바꾼다 (770)', async () => {
        const r = createRenderer({ window: win() })
        const out = await r.parseMarkdown(makeCtx(), '<Thoughts>t</Thoughts>', null, 'back')
        expect(out).toBe('<details><summary>Chain of Thoughts</summary>t</details>')
    })

    it('<style> 은 범위가 좁혀진 style 이 된다 (772, 841-853)', async () => {
        const r = createRenderer({ window: win() })
        expect(await r.parseMarkdown(makeCtx(), '<style>.a{color:red}</style>', null, 'back')).toBe('<style>.chattext .x-risu-a{color:red;}</style>')
    })

    it('인레이를 바꾼다 (768)', async () => {
        const r = createRenderer({ window: win() })
        const ctx = makeCtx({ inlays: { get: async () => ({ type: 'image', data: 1 }), createUrl: () => 'blob:abc' } })
        expect(await r.parseMarkdown(ctx, '{{inlay::a}}', null, 'back')).toBe('<img src="blob:abc" loading="lazy" decoding="async">')
    })
})

describe('parseMarkdown 캐릭터 (원본 747-766)', () => {
    it('문자열 id 는 findCharacterById 로 찾는다 (749)', async () => {
        const r = createRenderer({ window: win() })
        const found = charWithFoo()
        const findCharacterById = vi.fn(() => found)
        const out = await r.parseMarkdown(makeCtx({ findCharacterById }), '{{raw::foo}}', 'some-id', 'back')
        expect(findCharacterById).toHaveBeenCalledWith('some-id')
        expect(out).toBe('SRC:foo.png')
    })

    it('runDisplayScripts 에 (char, data, chatID, cbsConditions) 를 넘긴다 (759)', async () => {
        const r = createRenderer({ window: win() })
        const runDisplayScripts = vi.fn(async (_c: unknown, d: string) => ({ data: d + '!' }))
        const char = charWithFoo()
        const out = await r.parseMarkdown(makeCtx({ runDisplayScripts: runDisplayScripts as never }), 'hi', char, 'back', 4, { firstmsg: true })
        expect(runDisplayScripts).toHaveBeenCalledWith(char, 'hi', 4, { firstmsg: true })
        expect(out).toBe('hi!')
    })

    it('chatID 와 cbsConditions 의 기본값은 -1, {} (744-745)', async () => {
        const r = createRenderer({ window: win() })
        const runDisplayScripts = vi.fn(async (_c: unknown, d: string) => ({ data: d }))
        await r.parseMarkdown(makeCtx({ runDisplayScripts: runDisplayScripts as never }), 'hi', charWithFoo(), 'back')
        expect(runDisplayScripts.mock.calls[0].slice(2)).toEqual([-1, {}])
    })

    it('group 이면 에셋을 건너뛰고 runDisplayScripts 는 부른다 (751, 758, 762)', async () => {
        const r = createRenderer({ window: win() })
        const getFileSrc = vi.fn(async (p: string) => 'SRC:' + p)
        const runDisplayScripts = vi.fn(async (_c: unknown, d: string) => ({ data: d + '{{raw::foo}}' }))
        const group = { type: 'group', chaId: 'g' } as never
        const out = await r.parseMarkdown(makeCtx({ getFileSrc, runDisplayScripts: runDisplayScripts as never }), 'x', group, 'back')
        expect(runDisplayScripts).toHaveBeenCalledTimes(1)
        expect(getFileSrc).not.toHaveBeenCalled()
        expect(out).toBe('x{{raw::foo}}')
    })

    it('캐릭터가 없으면 에셋도 스크립트도 건너뛴다 (751, 758)', async () => {
        const r = createRenderer({ window: win() })
        const runDisplayScripts = vi.fn(async (_c: unknown, d: string) => ({ data: d }))
        const getFileSrc = vi.fn(async (p: string) => p)
        expect(await r.parseMarkdown(makeCtx({ runDisplayScripts: runDisplayScripts as never, getFileSrc }), '{{raw::foo}}', null, 'back')).toBe('{{raw::foo}}')
        expect(runDisplayScripts).not.toHaveBeenCalled()
        expect(getFileSrc).not.toHaveBeenCalled()
    })

    it('스크립트가 데이터를 바꾸면 에셋을 다시 해석한다 (762-766)', async () => {
        const r = createRenderer({ window: win() })
        const runDisplayScripts = vi.fn(async (_c: unknown, d: string) => ({ data: d + '{{raw::foo}}' }))
        const out = await r.parseMarkdown(makeCtx({ runDisplayScripts: runDisplayScripts as never }), 'x', charWithFoo(), 'back')
        expect(out).toBe('xSRC:foo.png')
    })

    it('스크립트가 데이터를 바꾸지 않으면 다시 해석하지 않는다 (762)', async () => {
        const r = createRenderer({ window: win() })
        const getModuleAssets = vi.fn(() => [] as [string, string, string][])
        const getFileSrc = vi.fn(async (p: string) => 'SRC:' + p)
        // 첫 해석에서 데이터가 바뀌므로 firstParsed 와 스크립트 결과가 같다. 다시 해석하면 SRC:foo.png 안의 {{ }} 가 없어 어차피 같지만, 호출 수로 확인한다.
        await r.parseMarkdown(makeCtx({ getModuleAssets, getFileSrc }), '{{raw::foo}}', charWithFoo(), 'back')
        expect(getFileSrc).toHaveBeenCalledTimes(1)
    })

    it('mode 가 back 이면 bg 에셋을 배경 div 로 만든다 (748)', async () => {
        const r = createRenderer({ window: win() })
        const out = await r.parseMarkdown(makeCtx(), '{{bg::foo}}', charWithFoo(), 'back')
        expect(out).toContain('background-size: cover')
        const normal = await r.parseMarkdown(makeCtx(), '{{bg::foo}}', charWithFoo(), 'normal')
        expect(normal).toBe('')
    })

    it('resetAssetsCache 로 채운 캐시를 쓴다', async () => {
        const r = createRenderer({ window: win() })
        r.resetAssetsCache('en-US', [['Zed', 'z.png', 'png']], [], [])
        const char = { type: 'character', chaId: 'c', additionalAssets: [], emotionImages: [] } as never
        expect(await r.parseMarkdown(makeCtx(), '{{raw::zed}}', char, 'back')).toBe('SRC:z.png')
    })

    it('렌더러마다 캐시가 따로다', async () => {
        const a = createRenderer({ window: win() })
        const b = createRenderer({ window: win() })
        a.resetAssetsCache('en-US', [['Zed', 'z.png', 'png']], [], [])
        const char = { type: 'character', chaId: 'c', additionalAssets: [], emotionImages: [] } as never
        expect(await b.parseMarkdown(makeCtx(), '{{raw::zed}}', char, 'back')).toBe('')
    })
})

describe('parseOnboardingHTML (원본 801-807)', () => {
    it('parseCbs 를 (data, {chara}) 로 부르고 risu-change-var-* 속성을 지킨다', async () => {
        const r = createRenderer({ window: win() })
        const char = { type: 'character', chaId: 'c', additionalAssets: [['Foo', 'foo.png', 'png']], emotionImages: [] } as never
        const parseCbs = vi.fn((t: string) => t.replace('NAME', 'n'))
        const out = await r.parseOnboardingHTML(makeCtx({ parseCbs }), '<div risu-change-var-name="NAME">{{raw::foo}}</div>', char)
        expect(parseCbs).toHaveBeenCalledWith('<div risu-change-var-name="NAME">SRC:foo.png</div>', { chara: char })
        expect(out).toBe('<div risu-change-var-name="n">SRC:foo.png</div>')
    })

    it('일반 trimMarkdown 은 risu-change-var-* 를 지운다 (790-793)', () => {
        const r = createRenderer({ window: win() })
        expect(r.trimMarkdown(makeCtx(), '<div risu-change-var-name="a">x</div>')).toBe('<div>x</div>')
    })

    it('<style> 도 범위를 좁힌다', async () => {
        const r = createRenderer({ window: win() })
        const char = { type: 'character', chaId: 'c', emotionImages: [] } as never
        expect(await r.parseOnboardingHTML(makeCtx(), '<style>.a{color:red}</style>', char)).toBe('<style>.chattext .x-risu-a{color:red;}</style>')
    })
})

describe('trimMarkdown (원본 809-856)', () => {
    it('빈 값은 빈 글', () => {
        const r = createRenderer({ window: win() })
        expect(r.trimMarkdown(makeCtx(), '')).toBe('')
    })
    it('risu-style 이 없으면 sanitize 한 문자열', () => {
        const r = createRenderer({ window: win() })
        expect(r.trimMarkdown(makeCtx(), '<p class="a">x</p><script>1</script>')).toBe('<p class="x-risu-a">x</p>')
    })
    it('CSS 오류는 returnCSSError 에 따라 글이나 빈 글이 된다 (843-846)', () => {
        const r = createRenderer({ window: win() })
        const hex = Array.from(new TextEncoder().encode('.a{color:red'), (b) => b.toString(16).padStart(2, '0')).join('')
        expect(r.trimMarkdown(makeCtx(), `a<risu-style>${hex}</risu-style>b`)).toBe('ab')
        expect(r.trimMarkdown(makeCtx({ settings: { returnCSSError: true } }), `a<risu-style>${hex}</risu-style>b`).startsWith('aCSS ERROR: ')).toBe(true)
    })
})

describe('postTranslationParse (원본 933-945)', () => {
    it('< 로 시작하는 줄은 앞뒤 공백을 지운 뒤 렌더한다', async () => {
        const r = createRenderer({ window: win() })
        // 앞 4칸 공백이 남으면 들여쓰기 코드(꺼져 있음)라 문단이 되지만, trim 하면 HTML 블록이 된다.
        expect(await r.postTranslationParse(makeCtx(), '    <div>x</div>')).toBe('<div>x</div>')
    })
    it('< 로 시작하지 않는 줄은 그대로 렌더한다', async () => {
        const r = createRenderer({ window: win() })
        expect(await r.postTranslationParse(makeCtx(), '  hello')).toBe('<p>hello</p>\n')
    })
    it('sanitize 하지 않는다', async () => {
        const r = createRenderer({ window: win() })
        expect(await r.postTranslationParse(makeCtx(), '<script>x</script>')).toBe('<script>x</script>')
    })
})

describe('parseMarkdownSafe (원본 947-954)', () => {
    it('a, style 태그와 style, href, class 속성을 지운다', () => {
        const r = createRenderer({ window: win() })
        expect(r.parseMarkdownSafe(makeCtx(), '<a href="https://a.test/">l</a><b class="c" style="color:red">t</b>')).toBe('<p>l<b>t</b></p>\n')
    })
    it('forbidTags 를 더한다', () => {
        const r = createRenderer({ window: win() })
        expect(r.parseMarkdownSafe(makeCtx(), '<b>t</b><i>u</i>', { forbidTags: ['i'] })).toBe('<p><b>t</b>u</p>\n')
    })
    it('forbidTags 없이는 b, i 를 둔다', () => {
        const r = createRenderer({ window: win() })
        expect(r.parseMarkdownSafe(makeCtx(), '<b>t</b><i>u</i>')).toBe('<p><b>t</b><i>u</i></p>\n')
    })
})

describe('나머지 공개 함수', () => {
    it('applyMarkdownToNode', () => {
        const r = createRenderer({ window: win() })
        const div = (jsdomWin.document as any).createElement('div')
        div.textContent = '*a*'
        r.applyMarkdownToNode(makeCtx(), div as unknown as HtmlDomNode)
        expect(div.innerHTML).toBe('<span><p><em>a</em></p>\n</span>')
    })
    it('addMetadataToElement 는 data 를 그대로 돌려준다 (917-920)', () => {
        const r = createRenderer({ window: win() })
        expect(r.addMetadataToElement(makeCtx(), '<p>x</p>', 'gpt')).toBe('<p>x</p>')
    })
    it('sanitizeHtml 은 훅이 붙은 sanitize 다 (플러그인 v3 가 쓴다)', () => {
        const r = createRenderer({ window: win() })
        expect(r.sanitizeHtml({}, '<div class="a">x</div>')).toBe('<div class="x-risu-a">x</div>')
        expect(r.sanitizeHtml({ hideAllImages: true }, '<img src="https://a.test/x.png">')).toContain('none.webp')
    })
})
