// 화면의 원본 교차 확인: 공용 위젯(UI/GUI) 가운데 SegmentedControl, SliderInput.
// 틀은 viewUiGuiBasic.test.ts 와 같다(원본 mount, 부모 값은 SvelteMap 접근자, 같은 조작을 양쪽에 한다).
//
// 브라우저 레이아웃 값을 쓰는 곳은 원본 쪽에서 지우고 견준다(happy-dom 에는 레이아웃이 없고 서버도 낼 수 없다. 이유는 쓰는 자리에 적었다).
import { SvelteMap } from 'svelte/reactivity'
import { afterEach, describe, expect, it } from 'vitest'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { SegmentedControl } from '../src/view/UI/GUI/SegmentedControl'
import type { SegmentedControlProps } from '../src/view/UI/GUI/SegmentedControl'
import { SliderInput } from '../src/view/UI/GUI/SliderInput'
import type { SliderInputProps } from '../src/view/UI/GUI/SliderInput'
import { prepareOriginalDb } from './helpers/originalDb'
import { RAW_STYLE, diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000

let mounted: MountedOriginal | null = null
afterEach(() => {
  mounted?.destroy()
  mounted = null
})

function parentState(initial: Record<string, unknown>) {
  const map = new SvelteMap<string, unknown>(Object.entries(initial))
  return {
    map,
    accessors(keys: string[], extra: Record<string, unknown> = {}) {
      // 펼침(...)은 접근자를 값으로 바꿔 버리므로 한 객체에 접근자를 정의하고 나머지 props 를 그 위에 얹는다.
      const out: Record<string, unknown> = { ...extra }
      for (const key of keys) {
        Object.defineProperty(out, key, { enumerable: true, get: () => map.get(key), set: (v: unknown) => { map.set(key, v) } })
      }
      return out
    },
  }
}

interface Pair {
  original: MountedOriginal
  render: () => Promise<string>
  press: ReturnType<typeof createProjectPress>
  log: unknown[]
  diff: () => Promise<string>
}

async function pair(file: string, originalProps: Record<string, unknown>, view: (t: Awaited<ReturnType<typeof createProjectView>>) => Promise<{ html: string }>, beforeDiff?: (host: Element) => void): Promise<Pair> {
  const Original = await loadOriginalComponent(file)
  const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [] })
  mounted = await mountOriginal(Original, originalProps)
  const t = await createProjectView({ db, now: NOW })
  const press = createProjectPress(t)
  registerUiGuiActions(press.registry, { logger: t.logger })
  const log: unknown[] = []
  press.registry.register({ name: 'test/Parent.svelte#log', run: ({ input }) => { log.push(input) } })
  const render = async () => (await view(t)).html
  return {
    original: mounted, render, press, log,
    diff: async () => {
      beforeDiff?.(mounted!.host)
      return formatDiffs(diffMounted(mounted!.host, await render()))
    },
  }
}

async function pressBoth(p: Pair, target: PressTarget, original: { event?: string, value?: unknown, nth?: number } = {}, mine: { event?: string, value?: unknown, nth?: number } = original) {
  pressOriginal(p.original, target, original)
  await p.original.settle()
  await pressProject(p.press, await p.render(), target, mine)
}

// 밝은 칸의 style 은 원본이 getBoundingClientRect(브라우저 레이아웃)로 정한다. happy-dom 의 레이아웃은 전부 0 이고 서버는 낼 수 없는 값이라 원본 쪽에서 지우고 견준다.
// 칸의 class(.no-transition 이 없는 것)와 단추는 그대로 견준다.
// 단추의 class 순서: svelte 는 class:이름 지시문을 처음 그릴 때는 글로, 값이 바뀔 때는 classList 로 더한다(뒤에 붙는다). 같은 class 의 모음이고 CSS 는 순서를 따지지 않으므로
// 이 파일은 class 낱말을 정렬해 견준다(원본과 이쪽 모두).
function sortClasses(root: Element) {
  for (const el of Array.from(root.querySelectorAll('[class]'))) {
    el.setAttribute('class', el.getAttribute('class')!.split(/\s+/).filter((c) => c !== '').sort().join(' '))
  }
}
const sortClassesInHtml = (html: string) => {
  const host = document.createElement('div')
  host.innerHTML = html
  sortClasses(host)
  return host.innerHTML
}
const dropIndicatorStyle = (host: Element) => {
  host.querySelector('.segmented-indicator')?.removeAttribute('style')
  sortClasses(host)
}
// 원본 svelte 는 style: 지시문의 첫 그리기를 el.style.cssText 에 넣고(viewOriginal.ts 가 그 글을 기록해 규칙 9 로 견준다) 값이 바뀔 때는 style.setProperty 로 고친다.
// 기록은 첫 글에 머물러 바뀐 값을 가리지 못하므로, 슬라이더는 기록을 지우고 요소의 지금 style 속성으로 견준다(happy-dom 의 setProperty 는 속성에 바로 반영한다. 확인함).
const dropStaleRawStyle = (host: Element) => {
  for (const el of Array.from(host.querySelectorAll('*'))) {
    delete (el as unknown as Record<symbol, unknown>)[RAW_STYLE]
  }
}

describe('SegmentedControl: 원본과 같다', () => {
  const options = [{ value: 'list', label: 'List' }, { value: 'card', label: 'Card <b>' }, { value: 'grid', label: 'Grid' }]
  const numbers = [{ value: 1, label: 'One' }, { value: 2, label: 'Two' }, { value: 0, label: 'Zero' }]
  const cases: [string, SegmentedControlProps][] = [
    ['기본(md)', { value: 'list', options }],
    ['둘째가 활성, sm', { value: 'card', options, size: 'sm' }],
    ['lg, className', { value: 'grid', options, size: 'lg', className: 'mt-2 w-full' }],
    ['고른 값이 목록에 없다', { value: 'none', options }],
    ['숫자 값(0 이 활성)', { value: 0, options: numbers }],
    ['목록이 비어 있다', { value: 'x', options: [] }],
    ['options 없음', { value: 'x' }],
  ]
  for (const [name, props] of cases) {
    it(name, async () => {
      const p = await pair('lib/UI/GUI/SegmentedControl.svelte', { ...props }, async (t) => ({ html: sortClassesInHtml((await SegmentedControl({ ...props, bind: { name: 'test/Parent.svelte#log' } }, t.ctx)).html) }), dropIndicatorStyle)
      expect(await p.diff()).toBe('')
    })
  }

  it('단추를 누르면 bind 가 그 단추의 value 를 받고 그린 모습이 같다', async () => {
    const orig = parentState({ value: 'list' })
    let parent: string | number = 'list'
    const p = await pair('lib/UI/GUI/SegmentedControl.svelte', orig.accessors(['value'], { options }), async (t) => ({ html: sortClassesInHtml((await SegmentedControl({ value: parent, options, bind: { name: 'test/Parent.svelte#log' } }, t.ctx)).html) }), dropIndicatorStyle)
    for (const label of ['Card <b>', 'Grid', 'List', 'List']) {
      await pressBoth(p, label)
      parent = options.find((o) => o.label === label)!.value
      expect(orig.map.get('value')).toBe(parent)
      expect(await p.diff()).toBe('')
    }
    expect(p.log).toEqual(['card', 'grid', 'list', 'list'])
  })

  it('숫자 value 는 숫자로 받는다', async () => {
    const orig = parentState({ value: 1 })
    const p = await pair('lib/UI/GUI/SegmentedControl.svelte', orig.accessors(['value'], { options: numbers }), (t) => SegmentedControl({ value: 1, options: numbers, bind: { name: 'test/Parent.svelte#log' } }, t.ctx), dropIndicatorStyle)
    await pressBoth(p, 'Zero')
    expect(orig.map.get('value')).toBe(0)
    expect(p.log).toEqual([0])
  })
})

describe('SliderInput: 원본과 같다', () => {
  const cases: [string, SliderInputProps][] = [
    ['기본', { min: 0, max: 10, value: 4 }],
    ['step, fixed, multiple', { min: 0, max: 1, value: 0.25, step: 0.05, fixed: 2, multiple: 100 }],
    ['끈 값(-1000) + disableable', { min: 0, max: 10, value: -1000, disableable: true }],
    ['끈 값인데 disableable 아님', { min: 2, max: 10, value: -1000 }],
    ['켠 값 + disableable', { min: 0, max: 10, value: 3, disableable: true, marginBottom: true }],
    ['customText', { min: 0, max: 10, value: 5, customText: 'Custom <x>' }],
    ['value 없음', { min: 0, max: 10 }],
    ['음수 범위', { min: -5, max: 5, value: -2 }],
    ['끝 값', { min: 0, max: 10, value: 10, fixed: 1 }],
  ]
  for (const [name, props] of cases) {
    it(name, async () => {
      const orig = parentState({ value: props.value })
      const p = await pair('lib/UI/GUI/SliderInput.svelte', orig.accessors(['value'], { ...props, value: undefined }), (t) => SliderInput({ ...props, bind: { name: 'test/Parent.svelte#log' } }, t.ctx), dropStaleRawStyle)
      expect(await p.diff()).toBe('')
    })
  }

  // 이쪽의 keydown: 요소가 단 동작 표시를 읽어 브라우저(client/)처럼 키 조건을 가려 보낸다.
  async function keyProject(p: Pair, key: string): Promise<boolean> {
    const host = document.createElement('div')
    host.innerHTML = await p.render()
    const el = host.querySelector('[role="slider"]')!
    const conditions = (el.getAttribute('data-key-keydown') ?? '').split(',')
    if (!conditions.includes(key)) {
      return false
    }
    expect(el.hasAttribute('data-prevent-keydown')).toBe(true)
    await p.press.run(el.getAttribute('data-act-keydown')!, JSON.parse(el.getAttribute('data-args-keydown')!), { value: null, fields: { key } })
    return true
  }

  it('키를 누르면 값이 바뀐다(방향키, Home, End, 범위 끝에서 멈춤, 다른 키는 무시)', async () => {
    const props = { min: 0, max: 10, step: 2 }
    const orig = parentState({ value: 4 })
    let parent = 4
    const p = await pair('lib/UI/GUI/SliderInput.svelte', orig.accessors(['value'], props), async (t) => SliderInput({ ...props, value: parent, bind: { name: 'test/Parent.svelte#set' } }, t.ctx), dropStaleRawStyle)
    p.press.registry.register({ name: 'test/Parent.svelte#set', run: ({ input }) => { parent = input as number } })
    const slider = () => p.original.host.querySelector('[role="slider"]')!
    for (const key of ['ArrowRight', 'ArrowRight', 'ArrowUp', 'ArrowUp', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'Home', 'ArrowLeft', 'End', 'ArrowRight', 'a', 'Enter', 'PageUp']) {
      slider().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
      await p.original.settle()
      await keyProject(p, key)
      expect(parent, key).toBe(orig.map.get('value'))
      expect(await p.diff(), key).toBe('')
    }
  })

  it('끈 값(-1000)에서 키를 누르면 min 에서 시작한다', async () => {
    const props = { min: 1, max: 9, step: 1, disableable: true }
    const orig = parentState({ value: -1000 })
    let parent = -1000
    const p = await pair('lib/UI/GUI/SliderInput.svelte', orig.accessors(['value'], props), async (t) => SliderInput({ ...props, value: parent, bind: { name: 'test/Parent.svelte#set' } }, t.ctx), dropStaleRawStyle)
    p.press.registry.register({ name: 'test/Parent.svelte#set', run: ({ input }) => { parent = input as number } })
    p.original.host.querySelector('[role="slider"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }))
    await p.original.settle()
    await keyProject(p, 'ArrowRight')
    expect(orig.map.get('value')).toBe(2)
    expect(parent).toBe(2)
    expect(await p.diff()).toBe('')
  })

  it('끌 수 있는 슬라이더의 체크 칸: 켜면 min, 끄면 -1000 이고 onchange 가 먼저 불린다', async () => {
    const props = { min: 3, max: 9, disableable: true }
    const orig = parentState({ value: -1000 })
    let parent = -1000
    const calls: string[] = []
    const p = await pair('lib/UI/GUI/SliderInput.svelte', orig.accessors(['value'], { ...props, onchange: () => { calls.push('onchange') } }), async (t) => SliderInput({ ...props, value: parent, bind: { name: 'test/Parent.svelte#set' }, onchange: { name: 'test/Parent.svelte#log' } }, t.ctx), dropStaleRawStyle)
    p.press.registry.register({ name: 'test/Parent.svelte#set', run: ({ input }) => { parent = input as number } })
    const isBox = (el: Element) => el.tagName === 'INPUT'
    expect(await p.diff()).toBe('')
    pressOriginal(p.original, isBox, { event: 'click' })
    await p.original.settle()
    await pressProject(p.press, await p.render(), isBox, { event: 'change', value: true })
    expect(orig.map.get('value')).toBe(3)
    expect(parent).toBe(3)
    expect(await p.diff()).toBe('')
    pressOriginal(p.original, isBox, { event: 'click' })
    await p.original.settle()
    await pressProject(p.press, await p.render(), isBox, { event: 'change', value: false })
    expect(orig.map.get('value')).toBe(-1000)
    expect(parent).toBe(-1000)
    expect(calls).toEqual(['onchange', 'onchange'])
    expect(p.log).toEqual([null, null])
    expect(await p.diff()).toBe('')
  })

  // 이쪽 브라우저가 data-fields="clientX", data-measure="self" 로 보내는 입력(슬라이더는 왼쪽 끝 0, 폭 200)
  const slideInput = (clientX: number) => ({
    value: null,
    fields: { clientX },
    measures: {
      self: {
        clientWidth: 200, clientHeight: 32, scrollWidth: 200, scrollHeight: 32, scrollTop: 0, scrollLeft: 0, offsetWidth: 200, offsetHeight: 32, offsetTop: 0, offsetLeft: 0,
        left: 0, top: 0, right: 200, bottom: 32, width: 200, height: 32,
      },
    },
  })

  it('끌기: 누르면 값이 바뀌고, 누른 채 움직이면 따라가고, 떼면 멈춘다(원본 changeValue, mouseDown)', async () => {
    const props = { min: 0, max: 10, step: 2 }
    const orig = parentState({ value: 0 })
    let parent = 0
    const p = await pair('lib/UI/GUI/SliderInput.svelte', orig.accessors(['value'], props), async (t) => SliderInput({ ...props, value: parent, bind: { name: 'test/Parent.svelte#set' } }, t.ctx), dropStaleRawStyle)
    p.press.registry.register({ name: 'test/Parent.svelte#set', run: ({ input }) => { parent = input as number } })
    const slider = p.original.host.querySelector('[role="slider"]') as HTMLElement
    // 원본 changeValue 는 slider.getBoundingClientRect() 로 비율을 구한다. 폭 200, 왼쪽 끝 0 인 요소로 만든다.
    slider.getBoundingClientRect = () => ({ left: 0, width: 200, top: 0, right: 200, bottom: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect
    // 이쪽 요소가 단 속성: 누를 때(pointerdown)는 조건 없이, 움직일 때(pointermove)는 왼쪽 단추가 눌려 있을 때만 보낸다
    const mine = await p.render()
    expect(mine).toContain('data-act-pointerdown="lib/UI/GUI/SliderInput.svelte#pointer"')
    expect(mine).toContain('data-act-pointermove="lib/UI/GUI/SliderInput.svelte#pointer"')
    expect(mine).toContain('data-buttons-pointermove="1"')
    expect(mine).not.toContain('data-buttons-pointerdown')
    const rangeArgs = () => ({ bind: { name: 'test/Parent.svelte#set' }, min: 0, max: 10, step: 2, value: parent })
    const down = async (x: number) => {
      slider.dispatchEvent(new PointerEvent('pointerdown', { clientX: x, bubbles: true }))
      await p.original.settle()
      await p.press.run('lib/UI/GUI/SliderInput.svelte#pointer', rangeArgs(), slideInput(x))
    }
    const move = async (x: number, buttons: number) => {
      slider.dispatchEvent(new PointerEvent('pointermove', { clientX: x, buttons, bubbles: true }))
      await p.original.settle()
      // 이쪽 브라우저는 data-buttons=1 이 맞을 때만 보낸다
      if (buttons & 1) {
        await p.press.run('lib/UI/GUI/SliderInput.svelte#pointer', rangeArgs(), slideInput(x))
      }
    }
    for (const x of [0, 30, 100, 101, 160, 199, 200, 260, -40]) {
      await down(x)
      slider.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
      expect(parent, `x=${x}`).toBe(orig.map.get('value'))
    }
    // 눌렀다가 끌고(왼쪽 단추 1), 떼고 나서의 움직임(단추 0)은 값을 바꾸지 않는다
    await down(20)
    await move(120, 1)
    expect(parent).toBe(orig.map.get('value'))
    expect(parent).toBe(6)
    slider.dispatchEvent(new PointerEvent('pointerup', { bubbles: true }))
    await move(10, 0)
    expect(parent).toBe(orig.map.get('value'))
    expect(parent).toBe(6)
  })

})
