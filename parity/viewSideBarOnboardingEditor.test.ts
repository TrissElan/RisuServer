// 화면의 원본 교차 확인: OnboardingEditor(reference/src/lib/SideBars/OnboardingEditor.svelte).
// 원본 svelte 컴포넌트를 parity 의 DOM(happy-dom)에 mount 해 그린 HTML 과 src/view/SideBars/OnboardingEditor 가 같은 상태로 만든 HTML 을 견준다.
// 원본은 DBState.db.characters[$selectedCharID] 를 읽는다. 원본 DB 는 prepareOriginalDb 로, 이쪽 DB 는 그 깊은 복사본으로 채운다.
// 미리보기 창(OnboardingModal)은 아직 src/view 로 옮겨지지 않아 원본 쪽은 '[OnboardingModal]' 대역으로 바꾼다. 그 분기는 이쪽이 notMoved 를 던지는지로 확인한다.
// 원본 SegmentedControl 의 밝은 칸 style 은 브라우저 레이아웃 값이라 서버가 낼 수 없다(src/view/UI/GUI/SegmentedControl.ts 머리 주석). 견주기 전에 지운다.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { registerOnboardingEditorActions } from '../src/app/actions/SideBars/OnboardingEditorActions'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { NOT_MOVED_PREFIX } from '../src/view/core'
import { OnboardingEditor } from '../src/view/SideBars/OnboardingEditor'
import { prepareOriginalDb } from './helpers/originalDb'
import { RAW_STYLE, canonicalize, canonicalizeElement, diffCanonical, formatDiffs } from './helpers/viewCompare'
import { loadOriginalWithStubChildren, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressOptions, PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000
const plain = (v: unknown) => JSON.parse(JSON.stringify(v ?? null))

// 원본 svelte 는 class:지시문 클래스를 정해진 자리에 붙이지만 이쪽은 쓴 순서대로 붙인다. 공용 위젯(SegmentedControl 등)의 class 순서는 화면에 영향이 없으므로 양쪽 class 를 정렬해 견준다.
function sortClasses(root: Element): void {
  for (const el of Array.from(root.querySelectorAll('[class]'))) {
    el.setAttribute('class', el.getAttribute('class')!.split(/\s+/).filter((c) => c !== '').sort().join(' '))
  }
}
const sortClassesInHtml = (text: string) => {
  const host = document.createElement('div')
  host.innerHTML = text
  sortClasses(host)
  return host.innerHTML
}

// happy-dom 의 <select> 보정(viewSettingBot.test.ts 와 같은 이유: :checked 가 고른 option 을 돌려주지 못한다)
const selectProto = (window as unknown as { HTMLSelectElement: { prototype: { querySelector: (selector: string) => Element | null, options: ArrayLike<Element>, selectedIndex: number } } }).HTMLSelectElement.prototype
const realQuerySelector = selectProto.querySelector
beforeAll(() => {
  selectProto.querySelector = function (this: typeof selectProto, selector: string) {
    return selector === ':checked' ? (this.options[this.selectedIndex] ?? null) : realQuerySelector.call(this, selector)
  }
})
afterAll(() => {
  selectProto.querySelector = realQuerySelector
})

let Original: unknown
beforeAll(async () => {
  // OnboardingModal 만 대역으로 바꾸고 나머지 자식(Help, GUI 위젯)은 원본 그대로 그린다.
  const loaded = await loadOriginalWithStubChildren('lib/SideBars/OnboardingEditor.svelte', [
    'Help', 'CheckInput', 'TextInput', 'TextAreaInput', 'SelectInput', 'OptionInput', 'SegmentedControl', 'Button',
  ])
  Original = loaded.component
}, 180_000)

let mounted: MountedOriginal | null = null
const wraps: HTMLElement[] = []
afterEach(() => {
  mounted?.destroy()
  mounted = null
  for (const wrap of wraps.splice(0)) {
    wrap.remove()
  }
})

interface Pair {
  original: MountedOriginal
  originalDb: any
  t: Awaited<ReturnType<typeof createProjectView>>
  press: ReturnType<typeof createProjectPress>
  render: () => Promise<string>
  diff: () => Promise<string>
  both: (target: PressTarget, original?: Pick<PressOptions, 'event' | 'nth' | 'value'>, mine?: PressOptions) => Promise<void>
}

async function pair(onboarding: unknown): Promise<Pair> {
  const originalDb = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [], characters: [{ name: 'Test Char', onboarding }] })
  const pre = plain(originalDb)
  const stores = await import('src/ts/stores.svelte')
  stores.selectedCharID.set(0)
  mounted = await mountOriginal(Original, {})
  // 화면에 붙어 있어야 원본의 체크 칸 click 이 체크를 바꾼다(happy-dom). 원본은 CharConfig 의 flex 열 상자 안에 놓인다.
  const wrap = document.createElement('div')
  document.body.appendChild(wrap)
  wrap.appendChild(mounted.host)
  wraps.push(wrap)
  mounted.host.className = 'flex flex-col'
  const t = await createProjectView({ db: pre, now: NOW })
  t.session.stores.selectedCharID.set(0)
  const press = createProjectPress(t)
  registerUiGuiActions(press.registry, { logger: t.logger })
  registerOnboardingEditorActions(press.registry, { getDatabase: () => t.db, ids: { uuid: () => 'new-id' } })
  const render = async () => (await OnboardingEditor({}, t.ctx)).html
  const diff = async () => {
    mounted!.host.querySelectorAll('.segmented-indicator').forEach((el) => el.removeAttribute('style'))
    for (const el of Array.from(mounted!.host.querySelectorAll('*'))) {
      delete (el as unknown as Record<symbol, unknown>)[RAW_STYLE]
    }
    sortClasses(wrap)
    return formatDiffs(diffCanonical(canonicalizeElement(wrap), canonicalize(sortClassesInHtml(`<div class="flex flex-col">${await render()}</div>`))))
  }
  const both = async (target: PressTarget, original: Pick<PressOptions, 'event' | 'nth' | 'value'> = {}, mine: PressOptions = original) => {
    pressOriginal(mounted!, target, original)
    await mounted!.settle()
    await pressProject(press, await render(), target, mine)
    await mounted!.settle()
  }
  return { original: mounted, originalDb, t, press, render, diff, both }
}

const question = (overrides: Record<string, unknown> = {}) => ({
  id: 'q1', title: '', description: '', type: 'single', varName: '', required: false, options: [{ label: '', value: '' }], ...overrides,
})
const onboarding = (overrides: Record<string, unknown> = {}) => ({
  enabled: true, mode: 'form', title: '', description: '', questions: [], html: '', ...overrides,
})

describe('OnboardingEditor: 원본과 같다', () => {
  const cases: [string, unknown][] = [
    ['온보딩 없음', undefined],
    ['켜짐·폼·질문 없음', onboarding()],
    ['켜짐·폼·질문 하나(단일)', onboarding({ questions: [question({ varName: 'route' })] })],
    ['켜짐·폼·질문 하나(복수)', onboarding({ questions: [question({ type: 'multiple', varName: 'route', options: [{ label: 'A', value: 'a' }, { label: 'B', value: '' }] })] })],
    ['켜짐·폼·질문 하나(글)', onboarding({ questions: [question({ type: 'text', varName: 'route', placeholder: 'say' })] })],
    ['켜짐·폼·변수 이름 없음', onboarding({ questions: [question({ varName: '' })] })],
    ['켜짐·폼·질문 둘(첫 위·마지막 아래 끔)', onboarding({ questions: [question({ id: 'a', varName: 'a' }), question({ id: 'b', varName: 'b' })] })],
    ['켜짐·HTML', onboarding({ mode: 'html', html: '<b>x</b>' })],
    ['켜짐·띄우기 단추 켬', onboarding({ floatingButton: true })],
    ['꺼짐', onboarding({ enabled: false })],
  ]
  for (const [name, value] of cases) {
    it(name, async () => {
      const p = await pair(value)
      expect(await p.diff()).toBe('')
    })
  }
})

describe('OnboardingEditor: 조작 뒤에도 원본과 같다', () => {
  it('켜기 체크를 누르면 양쪽 모두 온보딩을 만든다', async () => {
    const p = await pair(undefined)
    expect(await p.diff()).toBe('')
    const box = (el: Element) => el.tagName === 'INPUT' && el.getAttribute('type') === 'checkbox' && el.getAttribute('alt') === 'Enable Onboarding'
    await p.both(box, { event: 'click' }, { event: 'change', value: true })
    expect(await p.diff()).toBe('')
  })

  it('모드를 HTML 로 바꾸면 양쪽 모두 HTML 칸을 그린다', async () => {
    const p = await pair(onboarding())
    expect(await p.diff()).toBe('')
    await p.both('HTML')
    expect(await p.diff()).toBe('')
  })

  it('제목을 치면 양쪽 모두 값이 바뀐다', async () => {
    const p = await pair(onboarding())
    expect(await p.diff()).toBe('')
    const title = (el: Element) => el.tagName === 'INPUT' && el.getAttribute('placeholder') === 'Test Char'
    await p.both(title, { event: 'input', value: 'Hello' })
    expect(await p.diff()).toBe('')
  })

  it('질문을 더하면 양쪽 모두 질문 하나를 그린다', async () => {
    const p = await pair(onboarding())
    expect(await p.diff()).toBe('')
    await p.both('Add Question')
    expect(await p.diff()).toBe('')
  })

  it('선택지를 더하면 양쪽 모두 선택지 줄이 하나 늘어난다', async () => {
    const p = await pair(onboarding({ questions: [question({ varName: 'route' })] }))
    expect(await p.diff()).toBe('')
    await p.both('Add Option')
    expect(await p.diff()).toBe('')
  })

  it('질문 종류를 글(text)로 바꾸면 양쪽 모두 placeholder 칸을 그린다', async () => {
    const p = await pair(onboarding({ questions: [question({ varName: 'route' })] }))
    expect(await p.diff()).toBe('')
    await p.both((el) => el.tagName === 'SELECT', { event: 'change', value: 'text' })
    expect(await p.diff()).toBe('')
  })

  it('미리보기 단추를 누르면 원본은 OnboardingModal 대역을, 이쪽은 notMoved 를 낸다', async () => {
    const p = await pair(onboarding())
    expect(await p.diff()).toBe('')
    pressOriginal(p.original, 'Preview', { event: 'click' })
    await p.original.settle()
    expect(p.original.host.querySelector('[data-parity-stub="OnboardingModal"]')).not.toBeNull()
    await pressProject(p.press, await p.render(), 'Preview', { event: 'click' })
    await expect(OnboardingEditor({}, p.t.ctx)).rejects.toThrow(NOT_MOVED_PREFIX + 'OnboardingModal')
  })
})
