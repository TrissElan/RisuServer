// @vitest-environment jsdom
// 본문 렌더의 원본 교차 확인(캐릭터 인자가 없는 사례).
// 원본 reference/src/ts/parser/parser.svelte.ts 의 함수를 jsdom 에서 그대로 실행하고, 이 프로젝트의 createRenderer 결과와 문자열로 그대로 비교한다(정규화하지 않는다).
// 원본 DOMPurify 는 happy-dom 에서 모든 요소를 지우므로 jsdom 환경이 필요하다. 원본 polyfill 이 부르는 window.matchMedia 는 parity/setup.ts 가 채운다.
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createRenderHarness } from './helpers/renderHarness'
import type { Pair, RenderHarness, RenderMode } from './helpers/renderHarness'
import {
  buildLongText,
  dangerous,
  htmlMixed,
  markdownBasics,
  nodeInputs,
  parseMarkdownGroups,
  postTranslationInputs,
  quotes,
  sanitizeInputs,
  styles,
  trimInputs,
} from './fixtures/renderMarkdownInputs'
import type { Case } from './fixtures/renderMarkdownInputs'

const MODES: RenderMode[] = ['normal', 'back', 'pretranslate', 'notrim']
const same = (p: Pair) => expect(p.proj).toBe(p.orig)

let h: RenderHarness
beforeAll(async () => {
  h = await createRenderHarness()
})

describe('준비', () => {
  it('원본 DOMPurify 인스턴스에 원본 parser 의 훅이 붙어 있다(hideAllImages 를 켜면 img src 가 바뀐다)', async () => {
    await h.setSettings({ hideAllImages: true })
    const orig = h.original.DOMPurify.sanitize('<img src=x>')
    expect(orig).toContain('/none.webp')
    same(h.sanitize('<img src=x>'))
    await h.setSettings({})
    const normal = h.original.DOMPurify.sanitize('<img src=x>')
    expect(normal).toContain('loading="lazy"')
    same(h.sanitize('<img src=x>'))
  })

  it('원본 출력이 비어 있지 않고 기대한 모양이다(빈 문자열끼리 맞는 일을 막는다)', async () => {
    const style = await h.parseMarkdown('<style>.a { color: red; }</style><div class="a">가</div>', 'back')
    expect(style.orig).toContain('<style>.chattext .x-risu-a{color:red;}</style>')
    same(style)
    const code = await h.parseMarkdown('```js\nconst a = 1;\n```', 'normal')
    expect(code.orig).toContain('hljs')
    same(code)
    const script = await h.parseMarkdown('앞<script>alert(1)</script>뒤', 'normal')
    expect(script.orig).not.toContain('alert')
    expect(script.orig).toContain('앞')
    same(script)
    const math = await h.parseMarkdown('$$x^2$$', 'normal')
    expect(math.orig).toContain('katex')
    same(math)
    const node = h.applyMarkdownToNode('**굵게**', 'color: red')
    expect(node.orig).toContain('<strong>')
    expect(node.orig).toContain('color: red')
    same(node)
  })

  it('원본 ParseMarkdown 이 <strong> 을 만든다', async () => {
    const p = await h.parseMarkdown('**a**', 'normal')
    expect(p.orig).toContain('<strong>')
    same(p)
  })
})

describe('ParseMarkdown(data, null, mode)', () => {
  for (const [group, cases] of Object.entries(parseMarkdownGroups)) {
    describe(group, () => {
      beforeAll(() => h.setSettings({}))
      for (const mode of MODES) {
        for (const [name, input] of cases) {
          it(`${mode}: ${name}`, async () => {
            same(await h.parseMarkdown(input, mode))
          })
        }
      }
    })
  }

  describe('아주 긴 글(200KB 안팎)', () => {
    beforeAll(() => h.setSettings({}))
    const long = buildLongText()
    for (const mode of MODES) {
      it(`${mode}`, async () => {
        expect(long.length).toBeGreaterThan(190_000)
        same(await h.parseMarkdown(long, mode))
      })
    }
  })
})

describe('설정 변형(normal)', () => {
  afterAll(() => h.setSettings({}))

  const run = (label: string, overrides: Record<string, any>, cases: Case[]) =>
    describe(label, () => {
      beforeAll(() => h.setSettings(overrides))
      for (const [name, input] of cases) {
        it(name, async () => {
          same(await h.parseMarkdown(input, 'normal'))
        })
      }
    })

  run('customQuotes + customQuotesData', { customQuotes: true, customQuotesData: ['«', '»', '‹', '›'] }, quotes)
  run('customQuotes 참, customQuotesData 없음', { customQuotes: true, customQuotesData: undefined }, quotes.slice(0, 3))
  run('unformatQuotes', { unformatQuotes: true }, quotes)
  run('blockquoteStyling', { blockquoteStyling: true }, [
    ...quotes.filter(([n]) => n.includes('blockquote')),
    ...markdownBasics.filter(([n]) => n === '인용'),
    ['인용 안 html', '> <b>굵게</b> 와 **마크다운**\n> 둘째 줄\n\n> 둘째 인용'],
    ['인용 안 코드', '> ```js\n> const a = 1;\n> ```'],
  ])
  run('hideAllImages', { hideAllImages: true }, [
    ...htmlMixed.filter(([n]) => ['img', 'video', 'audio'].includes(n)),
    ['style 속성 background url', '<div style="background: url(https://example.com/a.png); color: red">가</div><div style="background-image: url(x.png)">나</div>'],
    ['투명 gif', '<img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7">'],
    ['src 없는 img', '<img alt="x"><img src="">'],
    ['마크다운 그림', '![a](https://example.com/a.png) ![b](data:image/png;base64,iVBORw0KGgo=)'],
  ])
  run('returnCSSError 참', { returnCSSError: true }, styles)
  run('returnCSSError 거짓', { returnCSSError: false }, styles)
})

describe('trimMarkdown', () => {
  beforeAll(() => h.setSettings({}))
  for (const [name, input] of trimInputs) {
    it(name, () => {
      same(h.trimMarkdown(input))
    })
  }

  // 원본: reference/src/ts/parser/tests/assetSrcSanitize.test.ts
  const assetUrl = 'asset://localhost/Users/test/Library/Application%20Support/co.aiclient.risu/assets/pic.png'
  it('asset: 주소의 img src 를 지키는지(assetSrcSanitize)', async () => {
    const p = h.trimMarkdown(`<img src="${assetUrl}" alt="${assetUrl}">`)
    expect(p.orig).toContain(`src="${assetUrl}"`)
    same(p)
    const b = await h.parseMarkdown(`<img src="${assetUrl}" alt="${assetUrl}">`, 'back')
    expect(b.orig).toContain(`src="${assetUrl}"`)
    same(b)
  })
  it('blob: 주소의 img/source/video/audio src', () => {
    same(h.trimMarkdown('<img src="blob:https://example.com/1"><video src="blob:x"></video><audio src="asset:y"></audio><source src="blob:z">'))
  })
})

// 원본: reference/src/ts/parser/tests/trimMarkdownStyle.test.ts 의 입력(캐릭터 없이 되는 것 전부)
describe('원본 테스트 trimMarkdownStyle 의 입력', () => {
  beforeAll(() => h.setSettings({}))
  const hex = (s: string) => Buffer.from(s).toString('hex')
  const inputs: Case[] = [
    ['style 을 범위 지정 style 로', '<style>.mybox { color: red; }</style><div class="mybox">hello</div>'],
    ['svg data uri', `<style>.bg { background-image: url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'><circle r='4'/></svg>"); }</style><div class="bg">x</div>`],
    ['마크업 같은 글', `<style>p::after { content: "<hi>"; }</style><p>x</p>\n<style>@media (max-width: 600px){ .box { display:none; } }</style>`],
    ['style 이 아닌 닫는 태그', `<style>p::after { content: "</div>"; }</style>`],
    ['닫는 style 뒤 마크업', `<style>p::after { content: "</style><img src=x onerror=alert(1)>"; }</style>`],
    ['risu-style hex 로 숨긴 마크업', `<risu-style>${hex('.a{content:"</style><img src=x onerror=alert(1)>";}')}</risu-style>`],
    ['CSS 오류로 드러난 마크업', `<risu-style>${hex('<img src=x onerror=alert(1)>')}</risu-style>`],
  ]
  for (const mode of MODES) {
    for (const [name, input] of inputs) {
      it(`${mode}: ${name}`, async () => {
        same(await h.parseMarkdown(input, mode))
      })
    }
  }
  const inner = hex('body{display:none}')
  const outer = hex(`p::after{content:"</style><risu-style>${inner}</risu-style>";}`)
  for (const mode of ['normal', 'back'] as const) {
    it(`${mode}: risu-style 안의 risu-style 을 되살리지 않는다`, async () => {
      same(await h.parseMarkdown(`<risu-style>${outer}</risu-style>`, mode))
    })
  }
})

describe('parseMarkdownSafe', () => {
  beforeAll(() => h.setSettings({}))
  const inputs: Case[] = [...markdownBasics, ...htmlMixed, ...styles.slice(0, 4), ...dangerous, ...quotes.slice(0, 3)]
  for (const forbid of [undefined, ['img'], ['img', 'div']] as (string[] | undefined)[]) {
    const label = forbid ? `forbidTags ${JSON.stringify(forbid)}` : 'forbidTags 없음'
    for (const [name, input] of inputs) {
      it(`${label}: ${name}`, () => {
        same(h.parseMarkdownSafe(input, forbid))
      })
    }
  }
})

describe('postTranslationParse', () => {
  beforeAll(() => h.setSettings({}))
  for (const [name, input] of postTranslationInputs) {
    it(name, async () => {
      same(await h.postTranslationParse(input))
    })
  }
})

describe('addMetadataToElement', () => {
  // 원본 reference/src/ts/globalApi.svelte.ts:2541-2547 의 aiWatermarkingLawApplies 는 늘 false 라 입력이 그대로 나온다.
  // 시각·appVer 는 읽지 않아 시계를 고정할 필요가 없다. 모델 이름은 encodeMetadata 에 닿지 않는다.
  for (const [name, input] of [['p 태그가 있는 글', '<p>가</p><p>나</p>'], ['p 태그 없는 글', '그냥 글'], ['빈 글', '']] as Case[]) {
    for (const model of ['gpt-4o', 'Claude 3.5 Sonnet', '']) {
      it(`${name} / 모델 "${model}"`, () => {
        const p = h.addMetadataToElement(input, model)
        expect(p.orig).toBe(input)
        same(p)
      })
    }
  }
})

describe('DOMPurify sanitize 와 renderer.sanitizeHtml', () => {
  afterAll(() => h.setSettings({}))
  for (const hide of [false, true]) {
    describe(`hideAllImages ${hide}`, () => {
      beforeAll(() => h.setSettings({ hideAllImages: hide }))
      for (const [name, html, config] of sanitizeInputs) {
        it(name, () => {
          same(h.sanitize(html, config))
        })
      }
    })
  }
})

describe('applyMarkdownToNode', () => {
  beforeAll(() => h.setSettings({}))
  for (const [name, html, style] of nodeInputs) {
    it(name, () => {
      same(h.applyMarkdownToNode(html, style))
    })
  }
})

// 캐릭터·에셋·인레이·캐릭터 인자 종류·parseOnboardingHTML 의 사례는 parity/renderCharacter.test.ts 에 있다.
