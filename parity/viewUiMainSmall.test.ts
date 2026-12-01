// 화면의 원본 교차 확인: reference/src/lib/UI 바로 아래의 작은 컴포넌트
// Accordion, BaseRoundedButton, NewGUI/Button, 3DLoader, PopupList, PopupButton.
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 한 모습과 src/view/UI 가 같은 상태로 만든 HTML 을 견준다.
// 단추를 누른 뒤의 모습은 양쪽에 같은 조작을 하고 다시 견준다(원본은 요소의 핸들러를 일으키고, 이쪽은 요소가 단 동작 표시를 서버에 보낸다).
// 원본 Googli.svelte 는 광고 영역(AGENTS.md 의 제외 기능)이라 옮기지 않았다.
import { createRawSnippet } from 'svelte'
import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { registerUiMainActions } from '../src/app/actions/UI'
import { POPUP_BUTTON_ACTION, registerPopupButtonActions } from '../src/app/actions/UI/PopupButtonActions'
import { Accordion } from '../src/view/UI/Accordion'
import type { AccordionProps } from '../src/view/UI/Accordion'
import { ThreeDLoader } from '../src/view/UI/3DLoader'
import { BaseRoundedButton } from '../src/view/UI/BaseRoundedButton'
import { NewGuiButton } from '../src/view/UI/NewGUI/Button'
import type { NewGuiButtonProps } from '../src/view/UI/NewGUI/Button'
import { PopupButton } from '../src/view/UI/PopupButton'
import { PopupList, hasPopupContent } from '../src/view/UI/PopupList'
import type { PopupContentTable } from '../src/view/UI/PopupList'
import { html } from '../src/view/core'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import type { CanonicalizeOptions } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000

let mounted: MountedOriginal | null = null
// 원본과 그 import 를 먼저 불러 둔다(첫 시험이 불러오기 시간으로 시험 제한을 넘기지 않게. 준비 단계의 제한은 더 길다).
beforeAll(async () => {
  await loadOriginalComponent('lib/UI/Accordion.svelte')
  await loadOriginalComponent('lib/UI/PopupList.svelte')
})
afterEach(async () => {
  mounted?.destroy()
  mounted = null
  const s = await import('src/ts/stores.svelte')
  s.popupStore.children = null as never
  s.popupStore.openId = 0
})

const snippet = (text: string) => createRawSnippet(() => ({ render: () => text }))

// 이쪽의 창 내용: 이름으로 찾은 그리기 함수가 원본 snippet 과 같은 글을 그린다.
const kidContents: PopupContentTable = { kid: { deps: [], render: async () => html`<i>kid</i>` } }
const menuContents: PopupContentTable = { menu: { deps: [], render: async () => html`<b>menu</b>` } }
const popupKid = JSON.stringify({ name: 'kid', args: {} })

async function pair(file: string, originalProps: Record<string, unknown>, view: (t: Awaited<ReturnType<typeof createProjectView>>) => Promise<{ html: string }>) {
  const Original = await loadOriginalComponent(file)
  const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [] })
  mounted = await mountOriginal(Original, originalProps)
  const t = await createProjectView({ db, now: NOW, client: { screenWidth: window.innerWidth, screenHeight: window.innerHeight, language: 'en', timeZone: 'UTC' } })
  const press = createProjectPress(t)
  // registerUiMainActions 는 PopupButton 의 toggle 을 아는 이름 없이 등록한다. 이 시험은 창 내용 이름을 아는 toggle 로 바꿔 등록한다.
  const registry = press.registry
  registerUiMainActions({
    register: (def) => { if (def.name !== POPUP_BUTTON_ACTION.toggle) registry.register(def) },
    has: (name) => registry.has(name),
    names: () => registry.names(),
    start: (...args) => registry.start(...args),
  }, { logger: t.logger, getDatabase: () => t.db as never, random: { random: () => 0.5 }, sleep: () => new Promise<void>(() => {}) })
  registerPopupButtonActions(registry, { hasContent: (name) => hasPopupContent(name, menuContents) })
  const original = mounted
  return {
    t,
    press,
    diff: async (options: CanonicalizeOptions = {}) => formatDiffs(diffMounted(original.host, (await view(t)).html, options)),
    async pressBoth(target: PressTarget, opts: { event?: string, nth?: number } = {}) {
      pressOriginal(original, target, opts)
      await original.settle()
      await pressProject(press, (await view(t)).html, target, opts)
    },
  }
}

describe('Accordion: 원본과 같다', () => {
  const cases: [string, AccordionProps, Record<string, unknown>][] = [
    ['닫힘, 이름만', { name: 'Adv' }, { name: 'Adv' }],
    ['styled 닫힘', { name: 'Adv', styled: true }, { name: 'Adv', styled: true }],
    ['styled 닫힘 + help', { name: 'Adv', styled: true, help: 'experimental' }, { name: 'Adv', styled: true, help: 'experimental' }],
    ['이름 없음', {}, {}],
  ]
  for (const [name, props, originalProps] of cases) {
    it(name, async () => {
      const p = await pair('lib/UI/Accordion.svelte', { ...originalProps, children: snippet('<b>kid</b>') }, (t) => Accordion({ ...props, children: html`<b>kid</b>` }, t.ctx))
      // 도움말 단추(Help)는 원본에서 머리 단추 안에 있다. 이쪽은 머리 단추를 중첩 요소(risu-el data-tag="button")로 내고 브라우저 JS 가 진짜 button 으로 바꾼다.
      // 견주는 쪽(viewCompare)은 risu-el 을 그 태그의 요소로 본다.
      expect(await p.diff()).toBe('')
    })
  }

  it('disabled 이면 children 만 그린다', async () => {
    const p = await pair('lib/UI/Accordion.svelte', { name: 'x', disabled: true, children: snippet('<b>kid</b>') }, (t) => Accordion({ name: 'x', disabled: true, children: html`<b>kid</b>` }, t.ctx))
    expect(await p.diff()).toBe('')
  })

  for (const styled of [false, true]) {
    it(`머리 단추를 누르면 열리고 다시 누르면 닫힌다(styled=${styled})`, async () => {
      const originalProps = { name: 'Adv', styled, className: 'extra-a', help: '', children: snippet('<b>kid</b>') }
      const p = await pair('lib/UI/Accordion.svelte', originalProps, (t) => Accordion({ name: 'Adv', styled, className: 'extra-a', help: '', children: html`<b>kid</b>` }, t.ctx))
      const head = (el: Element) => el.tagName === 'BUTTON' && el.parentElement?.children[0] === el
      expect(await p.diff()).toBe('')
      await p.pressBoth(head)
      expect(await p.diff()).toBe('')
      expect(mounted!.html()).toContain('kid')
      await p.pressBoth(head)
      expect(await p.diff()).toBe('')
      expect(mounted!.html()).not.toContain('kid')
    })
  }

  it('칸마다 따로 열린다(instance 로 구분)', async () => {
    const a = await pair('lib/UI/Accordion.svelte', { name: 'A', children: snippet('<b>kidA</b>') }, (t) => Accordion({ name: 'A', children: html`<b>kidA</b>` }, t.ctx))
    await a.pressBoth('A')
    expect(await a.diff()).toBe('')
    // 같은 세션의 다른 칸은 닫힌 채이다
    const other = (await Accordion({ name: 'B', children: html`<b>kidB</b>` }, a.t.ctx)).html
    expect(other).not.toContain('kidB')
  })
})

describe('BaseRoundedButton: 원본과 같다', () => {
  for (const isDisabled of [false, true]) {
    it(`isDisabled=${isDisabled}`, async () => {
      const p = await pair('lib/UI/BaseRoundedButton.svelte', { isDisabled, onClick: () => {}, children: snippet('<i>x</i>') }, (t) => BaseRoundedButton({ isDisabled, onClick: { name: 'test/Parent.svelte#log' }, children: html`<i>x</i>` }, t.ctx))
      expect(await p.diff()).toBe('')
    })
  }

  it('누르면 부모의 콜백이 불린다', async () => {
    let originalClicks = 0
    const p = await pair('lib/UI/BaseRoundedButton.svelte', { onClick: () => { originalClicks++ }, children: snippet('<i>x</i>') }, (t) => BaseRoundedButton({ onClick: { name: 'test/Parent.svelte#log' }, children: html`<i>x</i>` }, t.ctx))
    let projectClicks = 0
    p.press.registry.register({ name: 'test/Parent.svelte#log', run: () => { projectClicks++ } })
    await p.pressBoth((el) => el.tagName === 'BUTTON')
    expect([originalClicks, projectClicks]).toEqual([1, 1])
  })
})

describe('NewGUI/Button: 원본과 같다', () => {
  const sizes: NewGuiButtonProps['size'][] = ['xs', 'sm', 'md', 'lg', 'xl', undefined]
  for (const color of ['primary', 'danger', 'secondary', undefined] as NewGuiButtonProps['color'][]) {
    for (const size of sizes) {
      it(`color=${color} size=${size}`, async () => {
        const props = { ...(color ? { color } : {}), ...(size ? { size } : {}) }
        const p = await pair('lib/UI/NewGUI/Button.svelte', { ...props, children: snippet('<i>x</i>') }, (t) => NewGuiButton({ ...props, children: html`<i>x</i>` }, t.ctx))
        expect(await p.diff()).toBe('')
      })
    }
  }
})

describe('3DLoader: 원본과 같다(서버가 그리는 껍데기)', () => {
  // 원본 onMount 는 three.js 를 불러와 WebGL 로 그린다. 설치되지 않은 패키지는 parity 의 플러그인이 가짜로 바꾸고, 그 뒤 오류는 비동기 onMount 안에서 난다.
  // 비교하는 것은 mount 직후의 요소(div 와 canvas)이다.
  for (const props of [{}, { width: 320, height: 200 }]) {
    it(JSON.stringify(props), async () => {
      const errors: unknown[] = []
      const onRejection = (e: unknown) => { errors.push(e) }
      process.on('unhandledRejection', onRejection)
      try {
        const p = await pair('lib/UI/3DLoader.svelte', props, (t) => ThreeDLoader(props, t.ctx))
        expect(await p.diff()).toBe('')
      } finally {
        process.off('unhandledRejection', onRejection)
      }
    })
  }
})

describe('PopupList: 원본과 같다', () => {
  async function open(mouseX: number, mouseY: number) {
    const s = await import('src/ts/stores.svelte')
    s.popupStore.mouseX = mouseX
    s.popupStore.mouseY = mouseY
    s.popupStore.children = snippet('<i>kid</i>') as never
  }
  // happy-dom 의 창은 1024x768 이다(이쪽 ClientInfo 도 같은 값으로 둔다).
  const cases: [string, number, number][] = [['왼쪽 위', 100, 100], ['오른쪽 위', 900, 100], ['왼쪽 아래', 100, 700], ['오른쪽 아래', 900, 700], ['가운데(경계)', 512, 384]]
  for (const [name, x, y] of cases) {
    it(name, async () => {
      await open(x, y)
      const p = await pair('lib/UI/PopupList.svelte', {}, async (t) => {
        t.session.stores.popupStore.mouseX = x
        t.session.stores.popupStore.mouseY = y
        t.session.stores.popupStore.children = () => popupKid
        return PopupList({ contents: kidContents }, t.ctx)
      })
      expect(await p.diff()).toBe('')
    })
  }

  it('children 이 없으면 아무것도 그리지 않는다', async () => {
    const p = await pair('lib/UI/PopupList.svelte', {}, (t) => PopupList({}, t.ctx))
    expect(await p.diff()).toBe('')
  })

  it('창 안쪽을 누르면 닫힌다(문서의 click 이므로 이쪽은 창 요소의 docclick 이다)', async () => {
    await open(100, 100)
    const p = await pair('lib/UI/PopupList.svelte', {}, async (t) => {
      t.session.stores.popupStore.mouseX = 100
      t.session.stores.popupStore.mouseY = 100
      return PopupList({ contents: kidContents }, t.ctx)
    })
    p.t.session.stores.popupStore.children = () => popupKid
    expect(await p.diff()).toBe('')
    const box = (el: Element) => el.tagName === 'DIV'
    pressOriginal(mounted!, box)
    await mounted!.settle()
    await pressProject(p.press, (await PopupList({ contents: kidContents }, p.t.ctx)).html, box, { event: 'docclick' })
    expect(await p.diff()).toBe('')
    expect(p.t.session.stores.popupStore.children).toBeNull()
    expect(mounted!.html().replace(/<!--.*?-->/g, '')).toBe('')
  })

  it('창 바깥(문서 어디든)을 눌러도 닫히고, openId 는 그대로이다', async () => {
    const s = await import('src/ts/stores.svelte')
    await open(100, 100)
    s.popupStore.openId = 5
    const p = await pair('lib/UI/PopupList.svelte', {}, async (t) => {
      t.session.stores.popupStore.mouseX = 100
      t.session.stores.popupStore.mouseY = 100
      return PopupList({ contents: kidContents }, t.ctx)
    })
    p.t.session.stores.popupStore.children = () => popupKid
    p.t.session.stores.popupStore.openId = 5
    // 원본: 문서에 단 click 듣는이가 닫는다. 이쪽: 창 요소가 문서 어디의 click 이든(docclick) 같은 동작을 보낸다.
    document.body.dispatchEvent(new window.MouseEvent('click', { bubbles: true }))
    await mounted!.settle()
    const html = (await PopupList({ contents: kidContents }, p.t.ctx)).html
    expect(html).toContain(' data-act-docclick="lib/UI/PopupList.svelte#close"')
    await pressProject(p.press, html, (el) => el.tagName === 'DIV', { event: 'docclick' })
    expect([s.popupStore.children, s.popupStore.openId]).toEqual([null, 5])
    expect([p.t.session.stores.popupStore.children, p.t.session.stores.popupStore.openId]).toEqual([null, 5])
    expect(await p.diff()).toBe('')
  })
})

describe('PopupButton: 원본과 같다', () => {
  it('그린 모습', async () => {
    const p = await pair('lib/UI/PopupButton.svelte', { children: snippet('<b>menu</b>') }, (t) => PopupButton({ content: { name: 'menu', args: {} }, instance: 1 }, t.ctx))
    expect(await p.diff()).toBe('')
  })

  it('누르면 창이 열리고 같은 단추를 다시 누르면 닫힌다', async () => {
    const s = await import('src/ts/stores.svelte')
    const p = await pair('lib/UI/PopupButton.svelte', { children: snippet('<b>menu</b>') }, (t) => PopupButton({ content: { name: 'menu', args: {} }, instance: 7 }, t.ctx))
    const button = (el: Element) => el.tagName === 'BUTTON'
    // 원본 핸들러는 await sleep(0) 뒤에 스토어를 고친다
    pressOriginal(mounted!, button)
    await mounted!.settle()
    await pressProject(p.press, (await PopupButton({ content: { name: 'menu', args: {} }, instance: 7 }, p.t.ctx)).html, button, { fields: { clientX: 0, clientY: 0 } })
    const mine = p.t.session.stores.popupStore
    expect([s.popupStore.mouseX, s.popupStore.mouseY, !!s.popupStore.children, s.popupStore.openId !== 0]).toEqual([mine.mouseX, mine.mouseY, !!mine.children, mine.openId !== 0])
    expect(mine.children).not.toBeNull()
    // 열린 창의 내용도 같다(원본 PopupList 를 따로 mount 해 견준다)
    const OriginalList = await loadOriginalComponent('lib/UI/PopupList.svelte')
    const listMounted = await mountOriginal(OriginalList, {})
    try {
      expect(formatDiffs(diffMounted(listMounted.host, (await PopupList({ contents: menuContents }, p.t.ctx)).html))).toBe('')
    } finally {
      listMounted.destroy()
    }
    // 다시 누르면 닫힌다
    pressOriginal(mounted!, button)
    await mounted!.settle()
    await pressProject(p.press, (await PopupButton({ content: { name: 'menu', args: {} }, instance: 7 }, p.t.ctx)).html, button, { fields: { clientX: 0, clientY: 0 } })
    expect([!!s.popupStore.children, s.popupStore.openId]).toEqual([false, 0])
    expect([!!mine.children, mine.openId]).toEqual([false, 0])
  })

  it('창이 떠 있을 때 다른 단추를 누르면 창이 그 단추의 것으로 바뀐다(원본은 문서 click 이 먼저 닫고 단추가 뒤에 연다)', async () => {
    const s = await import('src/ts/stores.svelte')
    const OriginalButton = await loadOriginalComponent('lib/UI/PopupButton.svelte')
    const OriginalList = await loadOriginalComponent('lib/UI/PopupList.svelte')
    const button = (el: Element) => el.tagName === 'BUTTON'
    const viewA = (t: Awaited<ReturnType<typeof createProjectView>>) => PopupButton({ content: { name: 'menu', args: {} }, instance: 1 }, t.ctx)
    const pa = await pair('lib/UI/PopupButton.svelte', { children: snippet('<b>menu</b>') }, viewA)
    const originalA = mounted!
    const originalB = await mountOriginal(OriginalButton, { children: snippet('<b>menu</b>') })
    const list = await mountOriginal(OriginalList, {})
    try {
      const htmlA = (await viewA(pa.t)).html
      const htmlB = (await PopupButton({ content: { name: 'menu', args: {} }, instance: 2 }, pa.t.ctx)).html
      // 이쪽 단추의 click 은 data-stop 으로 멈춘다(창의 docclick 이 방금 연 창을 닫지 않게)
      expect(htmlA).toContain(' data-stop')
      pressOriginal(originalA, button)
      await originalA.settle()
      await pressProject(pa.press, htmlA, button, { fields: { clientX: 0, clientY: 0 } })
      const mine = pa.t.session.stores.popupStore
      const openedA = s.popupStore.openId
      expect([!!s.popupStore.children, openedA !== 0]).toEqual([true, true])
      expect([!!mine.children, mine.openId]).toEqual([true, 1])
      // 다른 단추를 누른다
      pressOriginal(originalB, button)
      await originalB.settle()
      await pressProject(pa.press, htmlB, button, { fields: { clientX: 0, clientY: 0 } })
      expect([!!s.popupStore.children, s.popupStore.openId !== openedA, s.popupStore.openId !== 0]).toEqual([true, true, true])
      expect([s.popupStore.mouseX, s.popupStore.mouseY]).toEqual([mine.mouseX, mine.mouseY])
      expect([!!mine.children, mine.openId]).toEqual([true, 2])
      // 열려 있는 같은 단추를 누르면 닫히고 openId 가 0 이 된다
      pressOriginal(originalB, button)
      await originalB.settle()
      await pressProject(pa.press, htmlB, button, { fields: { clientX: 0, clientY: 0 } })
      expect([!!s.popupStore.children, s.popupStore.openId]).toEqual([false, 0])
      expect([!!mine.children, mine.openId]).toEqual([false, 0])
    } finally {
      originalB.destroy()
      list.destroy()
    }
  })
})
