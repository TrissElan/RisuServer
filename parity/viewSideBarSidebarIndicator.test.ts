// 화면의 원본 교차 확인: SidebarIndicator(reference/src/lib/SideBars/SidebarIndicator.svelte).
// 원본 svelte 컴포넌트를 parity 의 DOM(happy-dom)에 mount 해 그린 HTML 과 src/view/SideBars/SidebarIndicator 가 같은 상태로 만든 HTML 을 견준다.
import { describe, expect, it } from 'vitest'
import { SidebarIndicator } from '../src/view/SideBars/SidebarIndicator'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000

describe('SidebarIndicator: 원본과 같다', () => {
  for (const isActive of [true, false]) {
    it(`isActive=${isActive}`, async () => {
      const Original = await loadOriginalComponent('lib/SideBars/SidebarIndicator.svelte')
      const mounted = await mountOriginal(Original, { isActive })
      try {
        const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [] })
        const t = await createProjectView({ db, now: NOW })
        const html = (await SidebarIndicator({ isActive }, t.ctx)).html
        expect(formatDiffs(diffMounted(mounted.host, html))).toBe('')
      } finally {
        mounted.destroy()
      }
    })
  }
})
