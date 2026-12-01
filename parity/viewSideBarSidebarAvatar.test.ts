// 화면의 원본 교차 확인: SidebarAvatar(reference/src/lib/SideBars/SidebarAvatar.svelte).
// 원본 svelte 컴포넌트를 parity 의 DOM(happy-dom)에 mount 해 그린 HTML 과 src/view/SideBars/SidebarAvatar 가 같은 상태로 만든 HTML 을 견준다.
// 원본은 use:tooltipRight 로 tippy.js(미설치)를 부른다. 말풍선은 이 프로젝트가 옮기지 않는 브라우저 일이라, 원본이 이 환경에서 mount 되도록
// tooltip 모듈만 빈 함수로 바꾼다(HTML 에는 영향이 없다). 이 차이는 보고의 남은 것에 적었다.
import { createRawSnippet } from 'svelte'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import { SidebarAvatar } from '../src/view/SideBars/SidebarAvatar'
import type { SidebarAvatarProps } from '../src/view/SideBars/SidebarAvatar'
import { html } from '../src/view/core'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000
const snippet = (text: string) => createRawSnippet(() => ({ render: () => text }))

beforeAll(() => {
  vi.doMock('src/ts/gui/tooltip', () => ({ tooltip: () => {}, tooltipRight: () => {} }))
})

interface Case {
  name: string
  original: Record<string, unknown>
  props: SidebarAvatarProps
}

const cases: Case[] = [
  { name: '보통 그림(rounded, size, chaId)', original: { rounded: true, src: '/none.webp', name: 'A', size: '56', chaId: 'abc' }, props: { rounded: true, src: '/none.webp', name: 'A', size: '56', chaId: 'abc' } },
  { name: '보통 그림(rounded 아님, 기본 크기)', original: { rounded: false, src: '/none.webp', name: 'A' }, props: { rounded: false, src: '/none.webp', name: 'A' } },
  { name: 'slot + 배경 그림(색 red)', original: { rounded: true, src: 'slot', name: 'F', size: '56', color: 'red', backgroundimg: 'bg.png' }, props: { rounded: true, src: 'slot', name: 'F', size: '56', color: 'red', backgroundimg: 'bg.png' } },
  { name: 'slot + 배경 그림 없음(모르는 색)', original: { rounded: false, src: 'slot', name: 'F', color: 'nope' }, props: { rounded: false, src: 'slot', name: 'F', color: 'nope' } },
  { name: 'src 가 빔', original: { rounded: true, src: '', name: 'A' }, props: { rounded: true, src: '', name: 'A' } },
  { name: 'bordered', original: { rounded: true, src: '/none.webp', name: 'A', bordered: true }, props: { rounded: true, src: '/none.webp', name: 'A', bordered: true } },
  { name: '색 yellow', original: { rounded: true, src: 'slot', name: 'F', color: 'yellow' }, props: { rounded: true, src: 'slot', name: 'F', color: 'yellow' } },
]

describe('SidebarAvatar: 원본과 같다', () => {
  for (const c of cases) {
    it(c.name, async () => {
      const Original = await loadOriginalComponent('lib/SideBars/SidebarAvatar.svelte')
      const mounted = await mountOriginal(Original, c.original)
      try {
        const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [] })
        const t = await createProjectView({ db, now: NOW })
        const rendered = (await SidebarAvatar(c.props, t.ctx)).html
        expect(formatDiffs(diffMounted(mounted.host, rendered))).toBe('')
      } finally {
        mounted.destroy()
      }
    })
  }

  it('slot + 배경 그림 없음 + children', async () => {
    const Original = await loadOriginalComponent('lib/SideBars/SidebarAvatar.svelte')
    const mounted = await mountOriginal(Original, { rounded: true, src: 'slot', name: 'F', children: snippet('<i>kid</i>') })
    try {
      const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [] })
      const t = await createProjectView({ db, now: NOW })
      const rendered = (await SidebarAvatar({ rounded: true, src: "slot", name: "F", children: html`<i>kid</i>` }, t.ctx)).html
      expect(formatDiffs(diffMounted(mounted.host, rendered))).toBe('')
    } finally {
      mounted.destroy()
    }
  })
})
