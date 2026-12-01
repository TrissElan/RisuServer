// 화면의 원본 교차 확인: PlaygroundSubtitle.
// whisperLocal 은 제외 기능이라 원본의 그 option 만 뺀다. 초기 상태와 LLM/Whisper 모드 전환을 실제 원본 Svelte 와 비교한다.
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { registerPlaygroundSubtitleActions } from '../src/app/actions/Playground/PlaygroundSubtitleActions'
import { createIds } from '../src/app/session/session.testkit'
import { PlaygroundSubtitle } from '../src/view/Playground/PlaygroundSubtitle'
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

describe('PlaygroundSubtitle', () => {
  it('초기 모습과 LLM/Whisper 모드 전환이 원본과 같다', async () => {
    const Original = await loadOriginalComponent('lib/Playground/PlaygroundSubtitle.svelte')
    const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [], useStreaming: false })
    mounted = await mountOriginal(Original)
    const t = await createProjectView({ db, now: 1_700_000_000_000 })
    const press = createProjectPress(t)
    const parser = await import('src/ts/parser/parser.svelte')
    registerPlaygroundSubtitleActions(press.registry, {
      getDatabase: () => db,
      ids: createIds(),
      pickFiles: async () => [],
      requestChatData: async () => { throw new Error('이 시험에서는 AI 요청을 부르지 않는다') },
      risuChatParser: parser.risuChatParser,
      getHttp: () => { throw new Error('이 시험에서는 HTTP 를 부르지 않는다') },
      download: () => { throw new Error('이 시험에서는 내려받기를 부르지 않는다') },
      playSendSound: async () => { throw new Error('이 시험에서는 소리를 부르지 않는다') },
    })
    const render = async () => (await PlaygroundSubtitle({}, t.ctx)).html
    const diff = async () => {
      for (const option of Array.from(mounted!.host.querySelectorAll('option[value="whisperLocal"]'))) {
        option.remove()
      }
      return formatDiffs(diffMounted(mounted!.host, await render()))
    }
    expect(await diff()).toBe('')
    const select = (el: Element) => el.tagName === 'SELECT'
    pressOriginal(mounted, select, { event: 'change', value: 'whisper' })
    await mounted.settle()
    await pressProject(press, await render(), select, { event: 'change', value: 'whisper' })
    expect(await diff()).toBe('')
  })
})
