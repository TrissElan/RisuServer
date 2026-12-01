// 화면의 원본 교차 확인: 플러그인 아이콘(reference/src/lib/Others/PluginDefinedIcon.svelte).
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 한 모습과 src/view/Others/PluginDefinedIcon 가 같은 상태로 만든 HTML 을 견준다.
// 원본은 DOMPurify 로 html 아이콘을 정화한다. 이쪽 화면은 정화 함수를 서비스로 받으므로, 원본과 같은 DOMPurify 를 넣어 견준다.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import DOMPurify from 'dompurify'
import type { HtmlSanitizeConfig } from '../src/engine/contracts/render'
import type { ViewServices } from '../src/view/core'
import { createTestView } from '../src/view/core/view.testkit'
import { PluginDefinedIcon } from '../src/view/Others/PluginDefinedIcon'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'

let mounted: MountedOriginal | null = null
beforeAll(async () => {
  await loadOriginalComponent('lib/Others/PluginDefinedIcon.svelte')
}, 180_000)
afterEach(() => {
  mounted?.destroy()
  mounted = null
})

// 원본과 같은 DOMPurify 인스턴스(parity setup 이 parser 의 훅을 붙인 것)를 이쪽 화면의 정화 서비스로 넣는다.
const sanitize = (html: string, config?: HtmlSanitizeConfig): string => DOMPurify.sanitize(html, config as never) as unknown as string

function projectView() {
  return createTestView({ services: { sanitize } as unknown as Partial<ViewServices> })
}

async function compare(ico: { iconType: 'html' | 'img' | 'none', icon: string }, className?: string): Promise<string> {
  const Original = await loadOriginalComponent('lib/Others/PluginDefinedIcon.svelte')
  mounted = await mountOriginal(Original, { ico, className })
  const t = projectView()
  const mine = (await PluginDefinedIcon({ ico, className }, t.ctx)).html
  return formatDiffs(diffMounted(mounted.host, mine))
}

describe('PluginDefinedIcon: 그린 모습이 원본과 같다', () => {
  it('none 은 빈 상자', async () => {
    expect(await compare({ iconType: 'none', icon: '' })).toBe('')
  })

  it('className 이 있으면 그 class 를 단다', async () => {
    expect(await compare({ iconType: 'none', icon: '' }, 'foo bar')).toBe('')
  })

  it('html 아이콘을 정화해 넣는다', async () => {
    expect(await compare({ iconType: 'html', icon: '<b>hi</b>' })).toBe('')
  })

  it('html 의 script·style·iframe·object·embed 를 뺀다', async () => {
    expect(await compare({ iconType: 'html', icon: '<script>alert(1)</script><style>x{}</style><iframe></iframe><object></object><embed><b>hi</b>' })).toBe('')
  })

  it('html 의 onerror·onclick·onload·onmouseover·style·class 속성을 뺀다', async () => {
    expect(await compare({ iconType: 'html', icon: '<b onerror="x" onclick="y" onload="z" onmouseover="w" style="color:red" class="c">hi</b>' })).toBe('')
  })

  it('img 는 http: 주소를 쓴다', async () => {
    expect(await compare({ iconType: 'img', icon: 'http://example.com/a.png' })).toBe('')
  })

  it('img 는 https: 주소를 쓴다', async () => {
    expect(await compare({ iconType: 'img', icon: 'https://example.com/a.png' })).toBe('')
  })

  it('img 는 data: 주소를 쓴다', async () => {
    expect(await compare({ iconType: 'img', icon: 'data:image/png;base64,AAAA' })).toBe('')
  })

  it('img 는 blob: 주소를 쓴다', async () => {
    expect(await compare({ iconType: 'img', icon: 'blob:http://localhost/abc' })).toBe('')
  })

  it('img 는 허용하지 않는 프로토콜이면 src 를 비운다', async () => {
    expect(await compare({ iconType: 'img', icon: 'javascript:alert(1)' })).toBe('')
  })

  it('img 는 주소가 아니면 src 를 비운다', async () => {
    expect(await compare({ iconType: 'img', icon: 'not a url' })).toBe('')
  })
})

describe('PluginDefinedIcon: 비교가 헛돌지 않는다', () => {
  it('원본과 다르게 그리면 차이를 찾아낸다', async () => {
    const Original = await loadOriginalComponent('lib/Others/PluginDefinedIcon.svelte')
    mounted = await mountOriginal(Original, { ico: { iconType: 'none', icon: '' } })
    const t = projectView()
    const mine = (await PluginDefinedIcon({ ico: { iconType: 'none', icon: '' }, className: 'different' }, t.ctx)).html
    expect(formatDiffs(diffMounted(mounted.host, mine))).not.toBe('')
  })
})
