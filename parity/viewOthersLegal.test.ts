// 화면의 원본 교차 확인: Legal. 원본 Legal.svelte 를 parity 의 DOM 에 mount 해 그린 HTML 과, src/view/Others/Legal.ts 가 같은 브라우저 언어에서 만든 HTML 을 견준다.
// 원본은 navigator.language 로 언어를 고르므로, 시험마다 navigator.language 를 바꿔 세 갈래(ko, zh, 그 밖)를 모두 본다.
import { afterEach, describe, expect, it } from 'vitest'
import { Legal } from '../src/view/Others/Legal'
import { createTestView } from '../src/view/core/view.testkit'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'

let mounted: MountedOriginal | null = null

// navigator.language 를 시험 값으로 바꾼다. 끝나면 원래 값으로 돌린다.
function setBrowserLanguage(language: string): () => void {
  const nav = window.navigator as unknown as Record<string, unknown>
  Object.defineProperty(nav, 'language', { configurable: true, get: () => language })
  return () => {
    delete nav.language
  }
}

afterEach(() => {
  mounted?.destroy()
  mounted = null
})

async function sameLegal(language: string): Promise<void> {
  const restore = setBrowserLanguage(language)
  try {
    const Original = await loadOriginalComponent('lib/Others/Legal.svelte')
    mounted = await mountOriginal(Original)
    const t = createTestView({ client: { screenWidth: 1280, screenHeight: 800, language, timeZone: 'Asia/Seoul' } })
    const mine = (await Legal({}, t.ctx)).html
    const result = diffMounted(mounted.host, mine)
    expect(formatDiffs(result), `원본\n${mounted.html()}\n이쪽\n${mine}`).toBe('')
  } finally {
    restore()
  }
}

describe('Legal: 원본 Legal.svelte 를 mount 한 것과 같다', () => {
  it('영어(그 밖의 언어)', async () => {
    await sameLegal('en-US')
  })

  it('한국어', async () => {
    await sameLegal('ko-KR')
  })

  it('중국어(간체)', async () => {
    await sameLegal('zh-CN')
  })
})
