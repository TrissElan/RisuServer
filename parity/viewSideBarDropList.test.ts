// 화면의 원본 교차 확인: DropList(reference/src/lib/SideBars/DropList.svelte).
// 원본 svelte 컴포넌트를 parity 의 DOM(happy-dom)에 mount 해 그린 HTML 과 src/view/SideBars/DropList 가 같은 상태로 만든 HTML 을 견준다.
// 원본의 list 는 $bindable 이라 부모가 값을 들고 있다. 여기서는 목록 값마다 두 쪽을 같은 값으로 그려 견준다.
// 단추를 누른 뒤의 목록 바뀜은 원본이 배열을 그 자리에서 고쳐 반응이 시험 환경(평범한 배열)에서 일어나지 않으므로,
// 동작의 효과는 src/app/actions/SideBars/DropListActions.test.ts 가 확인한다.
import { describe, expect, it } from 'vitest'
import { DropList } from '../src/view/SideBars/DropList'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000

describe('DropList: 원본과 같다', () => {
  const lists: [string, string[]][] = [
    ['세 항목', ['main', 'jailbreak', 'chats']],
    ['맞바꾼 순서', ['jailbreak', 'main', 'chats']],
    ['한 항목', ['main']],
    ['빈 목록', []],
    ['모르는 키', ['nope']],
  ]
  for (const [name, list] of lists) {
    it(name, async () => {
      const Original = await loadOriginalComponent('lib/SideBars/DropList.svelte')
      const mounted = await mountOriginal(Original, { list })
      try {
        const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [] })
        const t = await createProjectView({ db, now: NOW })
        const rendered = (await DropList({ list }, t.ctx)).html
        expect(formatDiffs(diffMounted(mounted.host, rendered))).toBe('')
      } finally {
        mounted.destroy()
      }
    })
  }
})
