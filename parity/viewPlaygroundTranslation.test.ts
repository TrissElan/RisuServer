// 화면의 원본 교차 확인: PlaygroundTranslation.
// 번역 요청은 고정된 결과를 돌려주는 대역으로 바꾸고 원본 Svelte 와 입력·버튼 조작은 그대로 둔다.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerPlaygroundTranslationActions } from '../src/app/actions/Playground/PlaygroundTranslationActions'
import { PlaygroundTranslation } from '../src/view/Playground/PlaygroundTranslation'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView, localClientInfo } from './helpers/viewProject'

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
  vi.doUnmock('src/ts/translator/translator')
})

describe('PlaygroundTranslation', () => {
  it('언어·입력과 Translate, Clear Cache 가 원본과 같다', async () => {
    const calls: unknown[] = []
    const runTranslator = async (...args: unknown[]) => {
      calls.push(args)
      return `T:${args[0]}`
    }
    const clearLLMCache = async () => { calls.push(['clear']) }
    vi.doMock('src/ts/translator/translator', async (original) => ({
      ...await original(),
      runTranslator,
      LLMCacheStorage: { clear: clearLLMCache },
    }))
    const Original = await loadOriginalComponent('lib/Playground/PlaygroundTranslation.svelte')
    const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [] })
    mounted = await mountOriginal(Original)
    const client = { ...localClientInfo(), language: navigator.language }
    const t = await createProjectView({ db, now: 1_700_000_000_000, client })
    const press = createProjectPress(t)
    registerPlaygroundTranslationActions(press.registry, {
      runTranslator: runTranslator as never,
      clearLLMCache,
      tokenize: async (text) => text.length,
    })
    const render = async () => (await PlaygroundTranslation({}, t.ctx)).html
    const diff = async () => formatDiffs(diffMounted(mounted!.host, await render()))
    const pressBoth = async (target: PressTarget, event: 'click' | 'input' | 'change', value?: unknown, nth = 0) => {
      pressOriginal(mounted!, target, { event, value, nth })
      await mounted!.settle()
      await pressProject(press, await render(), target, { event, value, nth })
    }
    expect(await diff()).toBe('')
    const textarea = (el: Element) => el.tagName === 'TEXTAREA'
    const select = (el: Element) => el.tagName === 'SELECT'
    await pressBoth(textarea, 'change', 'hello')
    await pressBoth(select, 'change', 'ko', 1)
    expect(await diff()).toBe('')
    await pressBoth('Translate', 'click')
    expect(await diff()).toBe('')
    expect(calls).toHaveLength(2)
    await pressBoth('Clear Cache', 'click')
    expect(await diff()).toBe('')
    expect(calls).toHaveLength(4)
  })
})
