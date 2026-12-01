// 화면의 원본 교차 확인: PlaygroundImageTrans.
// canvas 가 없는 초기 상태와 auto/manual 모드 전환을 실제 원본 Svelte 와 비교한다. AI·canvas 후반 처리는 단위 테스트와 남은 것에 나눴다.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { registerPlaygroundImageTransActions } from '../src/app/actions/Playground/PlaygroundImageTransActions'
import { PlaygroundImageTrans } from '../src/view/Playground/PlaygroundImageTrans'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const selectProto = (window as unknown as { HTMLSelectElement: { prototype: { querySelector: (selector: string) => Element | null, options: ArrayLike<Element>, selectedIndex: number } } }).HTMLSelectElement.prototype
const realQuerySelector = selectProto.querySelector
beforeAll(() => {
  selectProto.querySelector = function (this: typeof selectProto, selector: string) {
    return selector === ':checked' ? (this.options[this.selectedIndex] ?? null) : realQuerySelector.call(this, selector)
  }
})

let mounted: MountedOriginal | null = null
afterEach(() => {
  mounted?.destroy()
  mounted = null
})

describe('PlaygroundImageTrans', () => {
  it('초기 모습과 auto/manual 모드 전환이 원본과 같다', async () => {
    const Original = await loadOriginalComponent('lib/Playground/PlaygroundImageTrans.svelte')
    const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [] })
    mounted = await mountOriginal(Original)
    const t = await createProjectView({ db, now: 1_700_000_000_000 })
    const press = createProjectPress(t)
    registerPlaygroundImageTransActions(press.registry, {
      pickFiles: async () => [],
      requestChatData: async () => { throw new Error('이 시험에서는 AI 요청을 부르지 않는다') },
      image: {
        getSize: async () => { throw new Error('이 시험에서는 그림을 고르지 않는다') },
        reencodeImage: async () => { throw new Error('이 시험에서는 그림을 고르지 않는다') },
      },
    })
    const render = async () => (await PlaygroundImageTrans({}, t.ctx)).html
    const diff = async () => formatDiffs(diffMounted(mounted!.host, await render()))
    expect(await diff()).toBe('')
    const select = (el: Element) => el.tagName === 'SELECT'
    pressOriginal(mounted, select, { event: 'change', value: 'manual' })
    await mounted.settle()
    await pressProject(press, await render(), select, { event: 'change', value: 'manual' })
    expect(await diff()).toBe('')
  })
})
