// 화면의 원본 교차 확인: PlaygroundImageGen.
// AI 그림 생성 호출만 고정된 그림 주소를 돌려주는 대역으로 바꾼다. 원본 createBlankChar 와 컴포넌트는 그대로 실행한다.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { registerPlaygroundImageGenActions } from '../src/app/actions/Playground/PlaygroundImageGenActions'
import { createIds } from '../src/app/session/session.testkit'
import { PlaygroundImageGen } from '../src/view/Playground/PlaygroundImageGen'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

let mounted: MountedOriginal | null = null
afterEach(() => {
  mounted?.destroy()
  mounted = null
  vi.doUnmock('src/ts/process/stableDiff')
})

describe('PlaygroundImageGen', () => {
  it('두 프롬프트와 Generate 결과 그림이 원본과 같다', async () => {
    const calls: string[] = []
    const generateAIImage = async (prompt: string, _char: unknown, neg: string, mode: string) => {
      calls.push(`${prompt}:${neg}:${mode}`)
      return 'data:image/png;base64,AA'
    }
    vi.doMock('src/ts/process/stableDiff', () => ({ generateAIImage }))
    const Original = await loadOriginalComponent('lib/Playground/PlaygroundImageGen.svelte')
    const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [] })
    mounted = await mountOriginal(Original)
    const t = await createProjectView({ db, now: 1_700_000_000_000 })
    const press = createProjectPress(t)
    registerPlaygroundImageGenActions(press.registry, { ids: createIds(), generateAIImage })
    const render = async () => (await PlaygroundImageGen({}, t.ctx)).html
    const diff = async () => formatDiffs(diffMounted(mounted!.host, await render()))
    expect(await diff()).toBe('')

    const area = (el: Element) => el.tagName === 'TEXTAREA'
    for (const [nth, value] of [[0, 'a prompt'], [1, 'a negative']] as const) {
      pressOriginal(mounted, area, { event: 'change', value, nth })
      await mounted.settle()
      await pressProject(press, await render(), area, { event: 'change', value, nth })
    }
    expect(await diff()).toBe('')

    pressOriginal(mounted, 'Generate')
    await mounted.settle()
    await pressProject(press, await render(), 'Generate')
    expect(await diff()).toBe('')
    expect(calls).toEqual(['a prompt:a negative:inlay', 'a prompt:a negative:inlay'])
  })
})
