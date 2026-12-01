// 화면의 원본 교차 확인: 공용 위젯(UI/GUI) 가운데 CheckInput, NumberInput, IconButton, OptionalInput, SideBarArrow, TextAreaResizable.
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 해 그린 HTML(mount 뒤의 모습)과, src/view/UI/GUI 가 같은 상태로 만든 HTML 을 견준다.
// 원본의 bind: 자리는 svelte/reactivity 의 SvelteMap 을 읽고 쓰는 접근자 props 로 만든다(부모가 값을 들고 있는 것과 같다). 이쪽은 부모의 bind 동작이 값을 적는다.
// 단추·입력을 조작한 뒤의 모습은 양쪽에 같은 조작을 하고 다시 견준다(원본은 요소의 핸들러를 일으키고, 이쪽은 요소가 단 동작 표시를 서버에 보낸다).
import { createRawSnippet } from 'svelte'
import { SvelteMap } from 'svelte/reactivity'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { CheckInput } from '../src/view/UI/GUI/CheckInput'
import type { CheckInputProps } from '../src/view/UI/GUI/CheckInput'
import { IconButton } from '../src/view/UI/GUI/IconButton'
import { NumberInput } from '../src/view/UI/GUI/NumberInput'
import type { NumberInputProps } from '../src/view/UI/GUI/NumberInput'
import { OptionalInput } from '../src/view/UI/GUI/OptionalInput'
import { SideBarArrow } from '../src/view/UI/GUI/SideBarArrow'
import { TextAreaResizable } from '../src/view/UI/GUI/TextAreaResizable'
import { html } from '../src/view/core'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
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

const snippet = (text: string) => createRawSnippet(() => ({ render: () => text }))

// 부모가 들고 있는 값(bind: 자리). 원본은 접근자 props 로, 이쪽은 부모 동작이 같은 상자에 적는다.
function parentState(initial: Record<string, unknown>) {
  const map = new SvelteMap<string, unknown>(Object.entries(initial))
  return {
    map,
    // 원본에 줄 접근자. keys 는 부모가 bind 로 묶는 prop 이름이다.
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
  // 부모 동작이 받은 입력 기록(이쪽)
  log: unknown[]
  diff: () => Promise<string>
}

// 원본을 mount 하고 같은 상태의 이쪽 화면을 준비한다. view 는 지금 부모 상태를 읽어 그리는 함수이다.
async function pair(file: string, originalProps: Record<string, unknown>, view: (t: Awaited<ReturnType<typeof createProjectView>>) => Promise<{ html: string }>, dbOverrides: Record<string, unknown> = {}): Promise<Pair> {
  const Original = await loadOriginalComponent(file)
  const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [], ...dbOverrides })
  mounted = await mountOriginal(Original, originalProps)
  const t = await createProjectView({ db, now: NOW })
  const press = createProjectPress(t)
  registerUiGuiActions(press.registry, { logger: t.logger })
  const log: unknown[] = []
  press.registry.register({ name: 'test/Parent.svelte#log', run: ({ input }) => { log.push(input) } })
  const render = async () => (await view(t)).html
  return {
    original: mounted, render, press, log,
    diff: async () => formatDiffs(diffMounted(mounted!.host, await render())),
  }
}

// 이쪽: 요소를 골라 서버에 보낸다. 원본: 같은 요소를 누른다.
async function pressBoth(p: Pair, target: PressTarget, original: { event?: string, value?: unknown, nth?: number } = {}, mine: { event?: string, value?: unknown, nth?: number } = original) {
  pressOriginal(p.original, target, original)
  await p.original.settle()
  await pressProject(p.press, await p.render(), target, mine)
}

describe('CheckInput: 원본과 같다', () => {
  const cases: [string, CheckInputProps, string][] = [
    ['기본(체크 안 됨)', { check: false }, 'check={false}'],
    ['체크 됨 + 이름', { check: true, name: 'Use <it>' }, 'check={true} name="Use <it>"'],
    ['이름과 children', { check: false, name: 'N' }, 'check={false} name="N"'],
    ['hiddenName', { check: true, name: 'N', hiddenName: true }, 'check={true} name="N" hiddenName'],
    ['reverse', { check: true, name: 'N', reverse: true }, 'check={true} name="N" reverse'],
    ['margin 없음, className, grayText', { check: false, margin: false, className: 'a b', grayText: true }, 'check={false} margin={false} className="a b" grayText'],
    ['check 없음(undefined)', {}, ''],
  ]
  for (const [name, props, attrs] of cases) {
    it(name, async () => {
      const withChildren = name === '이름과 children' || name === 'reverse'
      const original = { ...(props as Record<string, unknown>), ...(withChildren ? { children: snippet('<i>kid</i>') } : {}) }
      const p = await pair('lib/UI/GUI/CheckInput.svelte', original, (t) => CheckInput({ ...props, ...(withChildren ? { children: html`<i>kid</i>` } : {}) }, t.ctx))
      expect(attrs).toBeTypeOf('string')
      expect(await p.diff()).toBe('')
    })
  }

  it('누르면 bind 와 onChange 가 같은 값으로 불리고 그린 모습이 같다', async () => {
    const orig = parentState({ check: false })
    const calls: boolean[] = []
    const props = orig.accessors(['check'], { name: 'Toggle', onChange: (c: boolean) => { calls.push(c) } })
    let parent = false
    const p = await pair('lib/UI/GUI/CheckInput.svelte', props, (t) => CheckInput({ check: parent, name: 'Toggle', bind: { name: 'test/Parent.svelte#log' }, onChange: { name: 'test/Parent.svelte#log' } }, t.ctx))
    const isBox = (el: Element) => el.tagName === 'INPUT'
    expect(await p.diff()).toBe('')
    pressOriginal(p.original, isBox, { event: 'click' })
    await p.original.settle()
    await pressProject(p.press, await p.render(), isBox, { event: 'change', value: true })
    parent = true
    expect(calls).toEqual([true])
    expect(orig.map.get('check')).toBe(true)
    expect(p.log).toEqual([true, true])
    expect(await p.diff()).toBe('')
    pressOriginal(p.original, isBox, { event: 'click' })
    await p.original.settle()
    await pressProject(p.press, await p.render(), isBox, { event: 'change', value: false })
    parent = false
    expect(calls).toEqual([true, false])
    expect(p.log).toEqual([true, true, false, false])
    expect(await p.diff()).toBe('')
  })
})

describe('NumberInput: 원본과 같다', () => {
  const cases: [string, NumberInputProps][] = [
    ['기본(값 3)', { value: 3 }],
    ['min, max, id, placeholder', { value: 7, min: 1, max: 10, id: 'n1', placeholder: 'Amount' }],
    ['값 없음', {}],
    ['md', { value: 1, size: 'md' }],
    ['lg, padding 없음', { value: 1, size: 'lg', padding: false }],
    ['sm, padding 없음, fullwidth, fullh, marginBottom', { value: 2, size: 'sm', padding: false, fullwidth: true, fullh: true, marginBottom: true }],
    ['disabled + className', { value: 4, disabled: true, className: 'flex-1 x' }],
  ]
  for (const [name, props] of cases) {
    it(name, async () => {
      const p = await pair('lib/UI/GUI/NumberInput.svelte', { ...props }, (t) => NumberInput(props, t.ctx))
      expect(await p.diff()).toBe('')
    })
  }

  it('입력하면 bind 가 숫자를(칸이 비면 null 을) 받고, change 때 onChange 가 칸의 글을 받는다', async () => {
    const orig = parentState({ value: 3 })
    const changes: string[] = []
    const props = orig.accessors(['value'], { onChange: (e: { currentTarget: HTMLInputElement }) => { changes.push(e.currentTarget.value) } })
    let parent: number | null = 3
    const p = await pair('lib/UI/GUI/NumberInput.svelte', props, (t) => NumberInput({ value: parent, bind: { name: 'test/Parent.svelte#log' }, onChange: { name: 'test/Parent.svelte#log' } }, t.ctx))
    const box = () => true
    expect(await p.diff()).toBe('')
    for (const text of ['7', '12.5', '', '0']) {
      pressOriginal(p.original, box, { event: 'input', value: text })
      pressOriginal(p.original, box, { event: 'change', value: text })
      await p.original.settle()
      await pressProject(p.press, await p.render(), box, { event: 'input', value: text })
      await pressProject(p.press, await p.render(), box, { event: 'change', value: text })
      parent = text === '' ? null : +text
      expect(orig.map.get('value')).toBe(parent)
    }
    expect(changes).toEqual(['7', '12.5', '', '0'])
    // 이쪽 기록: [bind 숫자, onChange 글] 쌍이 네 번
    expect(p.log).toEqual([7, '7', 12.5, '12.5', null, '', 0, '0'])
    expect(await p.diff()).toBe('')
  })
})

describe('IconButton: 원본과 같다', () => {
  const cases: [string, { name?: string, className?: string, id?: string, kids?: boolean }][] = [
    ['기본', {}],
    ['name 과 id', { name: 'Details', id: 'ib1' }],
    ['className 과 children', { className: 'text-red-500 mt-2', kids: true }],
    ['전부', { name: 'N', className: 'a', id: 'x', kids: true }],
  ]
  for (const [name, c] of cases) {
    it(name, async () => {
      const original: Record<string, unknown> = { onclick: () => {}, name: c.name, className: c.className, id: c.id }
      if (c.kids) {
        original.children = snippet('<span aria-hidden="true">i</span>')
      }
      const p = await pair('lib/UI/GUI/IconButton.svelte', original, (t) => IconButton({ onclick: { name: 'test/Parent.svelte#log' }, name: c.name, className: c.className, id: c.id, children: c.kids ? html`<span aria-hidden="true">i</span>` : undefined }, t.ctx))
      expect(await p.diff()).toBe('')
    })
  }

  it('누르면 onclick 이 한 번 불린다', async () => {
    let n = 0
    const p = await pair('lib/UI/GUI/IconButton.svelte', { onclick: () => { n++ }, name: 'Go' }, (t) => IconButton({ onclick: { name: 'test/Parent.svelte#log', args: 1 }, name: 'Go' }, t.ctx))
    await pressBoth(p, 'Go', { event: 'click' })
    expect(n).toBe(1)
    expect(p.log).toEqual([null])
  })
})

describe('OptionalInput: 원본과 같다', () => {
  const states: [string, string | number | boolean | null | undefined, { numberMode?: boolean, boolMode?: boolean, marginBottom?: boolean }][] = [
    ['null', null, {}],
    ['undefined', undefined, { marginBottom: true }],
    ['글', 'abc', {}],
    ['빈 글', '', { marginBottom: true }],
    ['숫자', 12, { numberMode: true }],
    ['0', 0, { numberMode: true }],
    ['true', true, { boolMode: true }],
    ['false', false, { boolMode: true, marginBottom: true }],
  ]
  for (const [name, value, extra] of states) {
    it(name, async () => {
      const orig = parentState({ value })
      const p = await pair('lib/UI/GUI/OptionalInput.svelte', orig.accessors(['value'], extra), (t) => OptionalInput({ value, bind: { name: 'test/Parent.svelte#log' }, ...extra }, t.ctx))
      expect(await p.diff()).toBe('')
    })
  }

  for (const [label, start, extra, expected] of [
    ['null → 글 모드는 빈 글', null, {}, ''],
    ['null → numberMode 는 0', null, { numberMode: true }, 0],
    ['null → boolMode 는 false', null, { boolMode: true }, false],
    ['글 → null', 'abc', {}, null],
    ['숫자 → null', 5, { numberMode: true }, null],
    ['true → null', true, { boolMode: true }, null],
  ] as [string, string | number | boolean | null, { numberMode?: boolean, boolMode?: boolean }, unknown][]) {
    it(`체크 칸: ${label}`, async () => {
      const orig = parentState({ value: start })
      const p = await pair('lib/UI/GUI/OptionalInput.svelte', orig.accessors(['value'], extra), (t) => OptionalInput({ value: start, bind: { name: 'test/Parent.svelte#log' }, ...extra }, t.ctx))
      const isBox = (el: Element) => el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'checkbox'
      pressOriginal(p.original, isBox, { event: 'click' })
      await p.original.settle()
      await pressProject(p.press, await p.render(), isBox, { event: 'change', value: start === null })
      expect(orig.map.get('value')).toBe(expected)
      expect(p.log).toEqual([expected])
    })
  }

  for (const start of [true, false]) {
    it(`True·False 단추(${start})`, async () => {
      const orig = parentState({ value: start })
      let parent = start
      const p = await pair('lib/UI/GUI/OptionalInput.svelte', orig.accessors(['value'], { boolMode: true }), (t) => OptionalInput({ value: parent, bind: { name: 'test/Parent.svelte#log' }, boolMode: true }, t.ctx))
      for (const label of ['True', 'False', 'True']) {
        await pressBoth(p, label)
        parent = !parent
        expect(orig.map.get('value')).toBe(parent)
        expect(await p.diff()).toBe('')
      }
    })
  }

  it('글 칸에 입력하면 bind 가 글을 받는다', async () => {
    const orig = parentState({ value: 'abc' })
    const p = await pair('lib/UI/GUI/OptionalInput.svelte', orig.accessors(['value']), (t) => OptionalInput({ value: 'abc', bind: { name: 'test/Parent.svelte#log' } }, t.ctx))
    const isText = (el: Element) => el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'text'
    pressOriginal(p.original, isText, { event: 'input', value: 'xyz' })
    await p.original.settle()
    await pressProject(p.press, await p.render(), isText, { event: 'input', value: 'xyz' })
    expect(orig.map.get('value')).toBe('xyz')
    expect(p.log).toEqual(['xyz'])
  })
})

describe('SideBarArrow: 원본과 같다', () => {
  const states: [string, { mobile: boolean, sideBar: boolean, dynamic: boolean }][] = [
    ['모바일이면 그리지 않는다', { mobile: true, sideBar: true, dynamic: false }],
    ['사이드바가 열려 있고 DynamicGUI 가 아니면 닫기 화살표', { mobile: false, sideBar: true, dynamic: false }],
    ['사이드바가 열려 있어도 DynamicGUI 이면 열기 화살표', { mobile: false, sideBar: true, dynamic: true }],
    ['사이드바가 닫혀 있으면 열기 화살표', { mobile: false, sideBar: false, dynamic: false }],
  ]
  async function setup(s: { mobile: boolean, sideBar: boolean, dynamic: boolean }) {
    const stores = await import('src/ts/stores.svelte')
    stores.MobileGUI.set(s.mobile)
    stores.sideBarStore.set(s.sideBar)
    stores.DynamicGUI.set(s.dynamic)
    stores.sideBarClosing.set(false)
    const p = await pair('lib/UI/GUI/SideBarArrow.svelte', {}, async (t) => {
      t.session.stores.MobileGUI.set(s.mobile)
      t.session.stores.sideBarStore.set(s.sideBar)
      t.session.stores.DynamicGUI.set(s.dynamic)
      return SideBarArrow({}, t.ctx)
    })
    return { p, stores }
  }
  for (const [name, s] of states) {
    it(name, async () => {
      const { p } = await setup(s)
      expect(await p.diff()).toBe('')
    })
  }

  it('닫기 화살표를 누르면 sideBarClosing 이 참이 된다', async () => {
    const { p, stores } = await setup({ mobile: false, sideBar: true, dynamic: false })
    const { get } = await import('svelte/store')
    await pressBoth(p, (el) => el.tagName === 'BUTTON', { event: 'click' })
    expect(get(stores.sideBarClosing)).toBe(true)
    expect(p.press.session.stores.sideBarClosing.get()).toBe(true)
  })

  it('열기 화살표를 누르면 sideBarClosing 이 거짓, sideBarStore 가 참이 된다', async () => {
    const { p, stores } = await setup({ mobile: false, sideBar: false, dynamic: false })
    const { get } = await import('svelte/store')
    stores.sideBarClosing.set(true)
    p.press.session.stores.sideBarClosing.set(true)
    await pressBoth(p, (el) => el.tagName === 'BUTTON', { event: 'click' })
    expect(get(stores.sideBarClosing)).toBe(false)
    expect(get(stores.sideBarStore)).toBe(true)
    expect(p.press.session.stores.sideBarClosing.get()).toBe(false)
    expect(p.press.session.stores.sideBarStore.get()).toBe(true)
  })
})

describe('TextAreaResizable: 원본과 같다(높이 맞춤과 길게 누르기는 브라우저의 일이라 제외)', () => {
  const cases: [string, string, Record<string, unknown>][] = [
    ['기본', 'hello <b> & "q"', { zoomsize: 100 }],
    ['빈 글', '', { zoomsize: 100 }],
    ['zoom 과 lineHeight', 'x', { zoomsize: 150, lineHeight: 2 }],
    ['lineHeight 없음', 'x', { zoomsize: 80 }],
  ]
  for (const [name, value, db] of cases) {
    it(name, async () => {
      const orig = parentState({ value })
      const p = await pair('lib/UI/GUI/TextAreaResizable.svelte', orig.accessors(['value']), (t) => TextAreaResizable({ value, bind: { name: 'test/Parent.svelte#log' } }, t.ctx), db)
      // 원본은 mount 뒤 resize() 가 style.height 를 calc(scrollHeight + 1rem) 으로 맞춘다. 높이는 브라우저 레이아웃 값이라 happy-dom 에는 의미가 없고 서버가 낼 수 없다(브라우저 일).
      const area = p.original.host.querySelector('textarea')!
      area.style.removeProperty('height')
      expect(await p.diff()).toBe('')
    })
  }

  it('입력하면 bind 가 글을 받는다', async () => {
    const orig = parentState({ value: 'a' })
    const p = await pair('lib/UI/GUI/TextAreaResizable.svelte', orig.accessors(['value']), (t) => TextAreaResizable({ value: 'a', bind: { name: 'test/Parent.svelte#log' } }, t.ctx), { zoomsize: 100 })
    pressOriginal(p.original, (el) => el.tagName === 'TEXTAREA', { event: 'input', value: 'new\ntext' })
    await p.original.settle()
    await pressProject(p.press, await p.render(), (el) => el.tagName === 'TEXTAREA', { event: 'input', value: 'new\ntext' })
    expect(orig.map.get('value')).toBe('new\ntext')
    expect(p.log).toEqual(['new\ntext'])
  })
})

beforeAll(async () => {
  await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [] })
})
