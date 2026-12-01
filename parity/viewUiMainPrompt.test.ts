// 화면의 원본 교차 확인: PromptDataItem(프롬프트 템플릿 항목 하나).
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 한 모습과 src/view/UI/PromptDataItem 이 같은 상태로 만든 HTML 을 견준다.
// 원본의 promptItem 은 DBState.db.promptTemplate[0] 을 묶은 값이다(부모 PromptSettings 가 하는 일). 입력을 조작하면 원본 DB 의 항목이 고쳐지고,
// 이쪽은 같은 항목의 복사본을 가진 별도의 DB 를 동작이 고친다. 조작마다 두 DB 의 항목이 같은지와 그린 모습이 같은지를 견준다.
// 부모가 들고 있는 draggedIndex, dragOverIndex, openedItemIndices 는 원본에서는 svelte/reactivity 의 SvelteMap 접근자, 이쪽에서는 부모 동작이 적는 값이다.
// 끌기 이벤트: happy-dom 에는 dataTransfer 가 없어 원본 쪽에는 그 필드만 가진 가짜 끌기 이벤트(바깥 세계의 브라우저 이벤트)를 보낸다.
// 끌기 중 요소의 위치와 높이는 이쪽 브라우저가 data-measure="self" 로 재어 보낸다. 시험은 그 입력을 만들어 동작을 직접 부른다(happy-dom 은 모두 0).
import { SvelteMap } from 'svelte/reactivity'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { registerUiMainActions } from '../src/app/actions/UI'
import { PROMPT_DATA_ITEM_ACTION } from '../src/app/actions/UI/PromptDataItemActions'
import { RISU_PROMPT_DRAG_TYPE } from '../src/app/actions/UI/promptDataItemModel'
import { PromptDataItem } from '../src/view/UI/PromptDataItem'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000

// happy-dom 의 <select> 는 querySelector(':checked') 가 고른 option 을 찾지 못한다(option.selected 와 selectedIndex 는 맞다). svelte 의 select 바인딩은 change 때 이 질의로 값을 읽으므로
// 원본 select 를 조작해도 값이 부모에 닿지 않는다. 실제 브라우저처럼 고른 option 을 돌려주게 happy-dom 의 <select> 만 고친다(브라우저 환경의 결함 보정이고 원본 코드는 그대로이다).
const selectProto = (window as unknown as { HTMLSelectElement: { prototype: { querySelector: (selector: string) => Element | null, options: ArrayLike<Element>, selectedIndex: number } } }).HTMLSelectElement.prototype
const realQuerySelector = selectProto.querySelector
beforeAll(async () => {
  // 원본 컴포넌트와 그 import 를 먼저 불러 둔다(첫 시험이 불러오기 시간으로 시험 제한을 넘기지 않게. 준비 단계의 제한은 더 길다).
  await loadOriginalComponent('lib/UI/PromptDataItem.svelte')
  selectProto.querySelector = function (this: typeof selectProto, selector: string) {
    if (selector === ':checked') {
      return this.options[this.selectedIndex] ?? null
    }
    return realQuerySelector.call(this, selector)
  }
})
afterAll(() => {
  selectProto.querySelector = realQuerySelector
})

let mounted: MountedOriginal | null = null
afterEach(() => {
  mounted?.destroy()
  mounted = null
})

type Item = Record<string, unknown>
const plain = (v: unknown) => JSON.parse(JSON.stringify(v ?? null))
// 원본은 CheckInput 의 bind:check 가 부모의 값이 없을 때 자식의 기본값 false 를 부모에 되써 넣는다(mount 때 DB 에 chatAsOriginalOnSystem: false 가 생긴다).
// 서버판은 그리는 중에 DB 를 쓰지 않는다(PromptDataItem.ts 머리 주석). 값이 없는 것과 false 는 쓰는 쪽에서 같으므로 견줄 때 false 를 없는 것으로 본다.
const comparable = (v: unknown) => {
  const out = plain(v)
  if (out && out.chatAsOriginalOnSystem === false) {
    delete out.chatAsOriginalOnSystem
  }
  // 같은 이유로 값이 없는 select(특별 종류)도 원본은 mount 때 첫 option('normal')을 되써 넣는다. 값이 없는 것은 쓰는 쪽에서 normal 과 같다.
  if (out && out.type2 === 'normal') {
    delete out.type2
  }
  return out
}

const ITEMS: Record<string, Item> = {
  plain: { type: 'plain', type2: 'normal', text: 'T1 <b>&', role: 'user' },
  plainNamed: { type: 'plain', type2: 'main', text: '', role: 'system', name: 'Named <x>' },
  jailbreak: { type: 'jailbreak', type2: 'globalNote', text: 'J', role: 'bot' },
  cot: { type: 'cot', type2: 'normal', text: 'C', role: 'system' },
  chatML: { type: 'chatML', text: 'ML text' },
  cache: { type: 'cache', name: 'Cache', depth: 3, role: 'assistant' },
  cacheAll: { type: 'cache', name: '', depth: 0, role: 'all' },
  chatDefault: { type: 'chat', rangeStart: 0, rangeEnd: 'end' },
  chatRange: { type: 'chat', rangeStart: 2, rangeEnd: 7, chatAsOriginalOnSystem: true },
  chatAdvancedOff: { type: 'chat', rangeStart: -1000, rangeEnd: 'end' },
  persona: { type: 'persona' },
  personaInner: { type: 'persona', innerFormat: '{{slot}} x', role2: 'user' },
  description: { type: 'description', role2: 'bot' },
  memory: { type: 'memory', innerFormat: '', role2: 'system' },
  authornote: { type: 'authornote', defaultText: 'dflt', role2: 'bot' },
  authornoteInner: { type: 'authornote', defaultText: '', innerFormat: 'in', name: 'AN' },
  lorebook: { type: 'lorebook' },
  postEverything: { type: 'postEverything', name: 'PE' },
}

const SETTINGS = { assistantPrefill: '', postEndInnerFormat: '', sendChatAsSystem: false, sendName: false, utilOverride: false }

interface Setup {
  item: Item
  isOpened?: boolean
  isDragging?: boolean
  settings?: Record<string, unknown>
  dragged?: number
}

const PARENT = {
  remove: 'test/Parent.svelte#remove',
  up: 'test/Parent.svelte#up',
  down: 'test/Parent.svelte#down',
  drop: 'test/Parent.svelte#drop',
  dragged: 'test/Parent.svelte#dragged',
  dragOver: 'test/Parent.svelte#dragOver',
  opened: 'test/Parent.svelte#opened',
} as const

async function setup(s: Setup) {
  const Original = await loadOriginalComponent('lib/UI/PromptDataItem.svelte')
  const settings = { ...SETTINGS, ...s.settings }
  const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [], promptTemplate: [plain(s.item)], promptSettings: settings })
  // 부모가 들고 있는 값(원본)
  const state = new SvelteMap<string, unknown>([['draggedIndex', s.dragged ?? -1], ['dragOverIndex', -1], ['openedItemIndices', new Set<number>(s.isOpened ? [0] : [])]])
  const calls = { remove: 0, up: 0, down: 0, drop: 0 }
  const props: Record<string, unknown> = {
    currentIndex: 0,
    displayIndex: 0,
    isDragging: s.isDragging ?? false,
    onRemove: () => { calls.remove++ },
    moveUp: () => { calls.up++ },
    moveDown: () => { calls.down++ },
    onDrop: () => { calls.drop++ },
  }
  Object.defineProperty(props, 'isOpened', { enumerable: true, get: () => (state.get('openedItemIndices') as Set<number>).has(0) })
  Object.defineProperty(props, 'promptItem', { enumerable: true, get: () => db.promptTemplate[0], set: (v: unknown) => { db.promptTemplate[0] = v } })
  for (const key of ['draggedIndex', 'dragOverIndex', 'openedItemIndices']) {
    Object.defineProperty(props, key, { enumerable: true, get: () => state.get(key), set: (v: unknown) => { state.set(key, v) } })
  }
  mounted = await mountOriginal(Original, props)

  // 이쪽: 같은 항목의 복사본을 가진 별도의 DB
  const mineDb = { language: 'en', zoomsize: 100, hotkeys: [], promptTemplate: [plain(s.item)], promptSettings: settings }
  const t = await createProjectView({ db: mineDb as never, now: NOW })
  const press = createProjectPress(t)
  registerUiGuiActions(press.registry, { logger: t.logger })
  registerUiMainActions(press.registry, { logger: t.logger, getDatabase: () => mineDb as never, random: { random: () => 0.5 }, sleep: () => new Promise<void>(() => {}) })
  const mine = { dragged: s.dragged ?? -1, dragOver: -1, opened: s.isOpened ? [0] : [], calls: { remove: 0, up: 0, down: 0, drop: 0 } }
  press.registry.register({ name: PARENT.remove, run: () => { mine.calls.remove++ } })
  press.registry.register({ name: PARENT.up, run: () => { mine.calls.up++ } })
  press.registry.register({ name: PARENT.down, run: () => { mine.calls.down++ } })
  press.registry.register({ name: PARENT.drop, run: () => { mine.calls.drop++ } })
  press.registry.register({ name: PARENT.dragged, run: ({ input }) => { mine.dragged = input as number } })
  press.registry.register({ name: PARENT.dragOver, run: ({ input }) => { mine.dragOver = input as number } })
  press.registry.register({ name: PARENT.opened, run: ({ input }) => { mine.opened = input as number[] } })
  const render = async () => (await PromptDataItem({
    promptItem: mineDb.promptTemplate[0] as never,
    isOpened: mine.opened.includes(0),
    isDragging: s.isDragging ?? false,
    currentIndex: 0,
    displayIndex: 0,
    draggedIndex: mine.dragged,
    dragOverIndex: mine.dragOver,
    openedItemIndices: new Set(mine.opened),
    onRemove: { name: PARENT.remove },
    moveUp: { name: PARENT.up },
    moveDown: { name: PARENT.down },
    onDrop: { name: PARENT.drop },
    bindDraggedIndex: { name: PARENT.dragged },
    bindDragOverIndex: { name: PARENT.dragOver },
    bindOpenedItemIndices: { name: PARENT.opened },
  }, t.ctx)).html
  const original = mounted
  const api = {
    t, press, mineDb, mine, state, calls, db, render,
    // 그린 모습과 DB 항목이 같은지
    check: async () => {
      expect(formatDiffs(diffMounted(original.host, await render()))).toBe('')
      expect(comparable(mineDb.promptTemplate[0])).toEqual(comparable(db.promptTemplate[0]))
      expect([mine.dragged, mine.dragOver, mine.opened.filter((n) => n >= 0)]).toEqual([state.get('draggedIndex'), state.get('dragOverIndex'), [...(state.get('openedItemIndices') as Set<number>)]])
      expect(mine.calls).toEqual(calls)
    },
    async pressBoth(target: PressTarget, o: { event?: string, nth?: number, value?: unknown, mineValue?: unknown, mineEvent?: string } = {}) {
      pressOriginal(original, target, { event: o.event, nth: o.nth, value: o.value })
      await original.settle()
      await pressProject(press, await render(), target, { event: o.mineEvent ?? o.event, nth: o.nth, value: o.mineValue !== undefined ? o.mineValue : o.value })
    },
  }
  return api
}

type Api = Awaited<ReturnType<typeof setup>>

const isTag = (tag: string, type?: string) => (el: Element) => el.tagName === tag.toUpperCase() && (type === undefined || (el.getAttribute('type') ?? 'text') === type)
const textInput = isTag('input', 'text')
const numberInput = isTag('input', 'number')
const checkbox = isTag('input', 'checkbox')
const select = isTag('select')
const textarea = isTag('textarea')
const header = (el: Element) => el.tagName === 'DIV' && el.getAttribute('draggable') === 'true' && el.hasAttribute('style')
const mainBox = (el: Element) => el.tagName === 'DIV' && el.classList.contains('border-selected')
const pageBreak = (el: Element) => el.getAttribute('role') === 'doc-pagebreak'

// 체크 칸 하나를 누른다(원본은 click, 이쪽은 바뀐 값을 실은 change)
async function toggle(p: Api, nth: number) {
  const boxes = Array.from(mounted!.host.querySelectorAll('input[type="checkbox"]')) as HTMLInputElement[]
  const next = !boxes[nth].checked
  await p.pressBoth(checkbox, { nth, event: 'click', mineEvent: 'change', mineValue: next })
}

// 글칸에 글을 쓴다. 브라우저는 글을 쓰는 동안 input 을, 칸을 떠날 때 change 를 보낸다. 원본은 input 마다 부모 값을 바로 고치고, 서버판 TextAreaInput 은
// optimaizedInput 일 때 열두 번째 input 이나 change 에서 부모의 bind 동작을 부른다(src/app/session/textAreaInputActions.ts). 그래서 input 뒤에 change 까지 보낸 다음 견준다.
async function typeInto(p: Api, nth: number, value: string) {
  await p.pressBoth(textarea, { nth, event: 'input', value })
  await p.pressBoth(textarea, { nth, event: 'change', value })
}

// 가짜 끌기 이벤트를 원본 요소에 보낸다
function dragOriginal(target: PressTarget, type: string, init: { types: string[], clientY?: number }) {
  const el = Array.from(mounted!.host.querySelectorAll('*')).find((e) => (typeof target === 'string' ? false : target(e)))
  if (!el) {
    throw new Error('끌기 이벤트를 보낼 원본 요소를 찾지 못했다')
  }
  const event = new window.MouseEvent(type, { bubbles: true, cancelable: true, clientY: init.clientY ?? 0 })
  const data: Record<string, string> = {}
  const dataTransfer = { types: init.types, effectAllowed: '', dropEffect: '', data, setData: (k: string, v: string) => { data[k] = v }, setDragImage: () => {}, getData: () => '' }
  Object.defineProperty(event, 'dataTransfer', { value: dataTransfer })
  el.dispatchEvent(event)
  return { event, dataTransfer }
}

// 이쪽 브라우저가 dragover 에서 data-measure="self" 로 보내는 입력(요소의 위치와 높이만 의미가 있다)
function overInput(types: string[], clientY: number, rect: { top: number, height: number }) {
  return {
    value: null,
    fields: { dataTransferTypes: types, clientY },
    measures: {
      self: {
        clientWidth: 100, clientHeight: rect.height, scrollWidth: 100, scrollHeight: rect.height, scrollTop: 0, scrollLeft: 0,
        offsetWidth: 100, offsetHeight: rect.height, offsetTop: rect.top, offsetLeft: 0,
        left: 0, top: rect.top, right: 100, bottom: rect.top + rect.height, width: 100, height: rect.height,
      },
    },
  }
}

// 이쪽 브라우저의 data-dragtype 조건: 끌기의 종류 목록에 그 값이 있을 때만 그 이벤트를 처리한다
function dragtypeOk(host: Element, selector: string, event: string, types: string[]): boolean {
  const el = host.querySelector(selector)
  const need = el?.getAttribute('data-dragtype' + (event === 'click' ? '' : '-' + event)) ?? null
  return need === null || types.includes(need)
}

describe('PromptDataItem: 닫힌 모습이 원본과 같다', () => {
  for (const [name, item] of Object.entries(ITEMS)) {
    it(name, async () => {
      const p = await setup({ item })
      await p.check()
    })
  }
  it('끌리는 중(isDragging)', async () => {
    const p = await setup({ item: ITEMS.plain, isDragging: true })
    await p.check()
  })
})

describe('PromptDataItem: 열린 모습이 원본과 같다(종류마다)', () => {
  for (const [name, item] of Object.entries(ITEMS)) {
    it(name, async () => {
      const p = await setup({ item, isOpened: true })
      await p.check()
    })
  }
  it('cot 가 목록에 나온다(customChainOfThought)', async () => {
    const p = await setup({ item: ITEMS.cot, isOpened: true, settings: { customChainOfThought: true } })
    await p.check()
    expect(mounted!.html()).toContain('value="cot"')
  })
  it('목록에 cot 가 없다(customChainOfThought 꺼짐)', async () => {
    const p = await setup({ item: ITEMS.plain, isOpened: true })
    await p.check()
    expect(mounted!.html()).not.toContain('value="cot"')
  })
  for (const sendChatAsSystem of [false, true]) {
    for (const key of ['chatDefault', 'chatRange', 'chatAdvancedOff']) {
      it(`${key}, sendChatAsSystem=${sendChatAsSystem}`, async () => {
        const p = await setup({ item: ITEMS[key], isOpened: true, settings: { sendChatAsSystem } })
        await p.check()
      })
    }
  }
})

describe('PromptDataItem: 헤더와 단추', () => {
  it('헤더를 누르면 열리고 다시 누르면 닫힌다', async () => {
    const p = await setup({ item: ITEMS.plain })
    await p.check()
    await p.pressBoth(header)
    await p.check()
    expect(mounted!.html()).toContain('Name')
    await p.pressBoth(header)
    await p.check()
    expect(p.state.get('openedItemIndices')).toEqual(new Set())
  })

  it('삭제, 아래로, 위로 단추는 부모의 콜백만 부르고 헤더를 누른 것이 되지 않는다', async () => {
    const p = await setup({ item: ITEMS.plain })
    for (const nth of [0, 1, 2]) {
      await p.pressBoth(isTag('button'), { nth })
    }
    await p.check()
    expect(p.calls).toEqual({ remove: 1, up: 1, down: 1, drop: 0 })
    expect(p.state.get('openedItemIndices')).toEqual(new Set())
  })

  it('이미 열린 항목의 단추도 헤더를 닫지 않는다', async () => {
    const p = await setup({ item: ITEMS.plain, isOpened: true })
    await p.pressBoth(isTag('button'), { nth: 0 })
    await p.check()
    expect(p.calls.remove).toBe(1)
  })
})

describe('PromptDataItem: plain 항목을 고친다', () => {
  it('이름, 특별 종류, 글, 역할', async () => {
    const p = await setup({ item: ITEMS.plain, isOpened: true })
    await p.pressBoth(textInput, { nth: 0, event: 'input', value: 'My <Name>' })
    await p.check()
    await p.pressBoth(select, { nth: 1, event: 'change', value: 'main' })
    await p.check()
    await typeInto(p, 0, 'new\nprompt')
    await p.check()
    await p.pressBoth(select, { nth: 2, event: 'change', value: 'bot' })
    await p.check()
    expect(plain(p.db.promptTemplate[0])).toMatchObject({ name: 'My <Name>', type2: 'main', text: 'new\nprompt', role: 'bot' })
  })

  it('이름을 비워도 이름 칸은 빈 글로 남는다', async () => {
    const p = await setup({ item: ITEMS.plainNamed, isOpened: true })
    await p.pressBoth(textInput, { nth: 0, event: 'input', value: '' })
    await p.check()
  })

  const others = ['jailbreak', 'chat', 'persona', 'description', 'authornote', 'lorebook', 'memory', 'postEverything', 'chatML', 'cache']
  for (const target of others) {
    it(`종류를 ${target} 로 바꾼다`, async () => {
      const p = await setup({ item: ITEMS.plain, isOpened: true })
      await p.pressBoth(select, { nth: 0, event: 'change', value: target })
      await p.check()
      expect(plain(p.db.promptTemplate[0]).type).toBe(target)
    })
  }

  for (const [from, to] of [['plain', 'cot'], ['cache', 'plain'], ['chatDefault', 'cache'], ['persona', 'chat'], ['authornote', 'memory'], ['chatML', 'persona'], ['personaInner', 'description']] as const) {
    it(`${from} 에서 ${to} 로(옛 값이 남는다)`, async () => {
      const p = await setup({ item: ITEMS[from], isOpened: true, settings: { customChainOfThought: true } })
      await p.pressBoth(select, { nth: 0, event: 'change', value: to })
      await p.check()
    })
  }
})

describe('PromptDataItem: 그 밖의 종류를 고친다', () => {
  it('chatML 의 글', async () => {
    const p = await setup({ item: ITEMS.chatML, isOpened: true })
    await typeInto(p, 0, 'chatml!')
    await p.check()
  })

  it('cache 의 깊이와 역할', async () => {
    const p = await setup({ item: ITEMS.cache, isOpened: true })
    await p.pressBoth(numberInput, { nth: 0, event: 'input', value: '9' })
    await p.check()
    await p.pressBoth(select, { nth: 1, event: 'change', value: 'system' })
    await p.check()
    await p.pressBoth(numberInput, { nth: 0, event: 'input', value: '' })
    await p.check()
  })

  it('chat 의 범위 시작과 끝, 채팅 끝까지, 고급', async () => {
    const p = await setup({ item: ITEMS.chatRange, isOpened: true, settings: { sendChatAsSystem: true } })
    await p.pressBoth(numberInput, { nth: 0, event: 'input', value: '4' })
    await p.check()
    await p.pressBoth(numberInput, { nth: 1, event: 'input', value: '8' })
    await p.check()
    // 채팅 끝까지 켜기(rangeEnd 가 'end' 가 된다)
    await toggle(p, 0)
    await p.check()
    expect(plain(p.db.promptTemplate[0]).rangeEnd).toBe('end')
    // 끄기(rangeEnd 가 0 이 된다)
    await toggle(p, 0)
    await p.check()
    expect(plain(p.db.promptTemplate[0]).rangeEnd).toBe(0)
    // chatAsOriginalOnSystem
    await toggle(p, 1)
    await p.check()
    // 고급을 끄면 범위 칸이 사라진다
    await toggle(p, 2)
    await p.check()
    expect(plain(p.db.promptTemplate[0]).rangeStart).toBe(-1000)
    // 다시 켜면 0 부터 끝까지
    await toggle(p, 0)
    await p.check()
    expect(plain(p.db.promptTemplate[0])).toMatchObject({ rangeStart: 0, rangeEnd: 'end' })
  })

  it('authornote 의 기본 글, 안쪽 형식, 역할', async () => {
    const p = await setup({ item: ITEMS.authornote, isOpened: true })
    await p.pressBoth(textInput, { nth: 1, event: 'input', value: 'default <text>' })
    await p.check()
    await toggle(p, 0)
    await p.check()
    expect(plain(p.db.promptTemplate[0]).innerFormat).toBe('{{slot}}')
    await typeInto(p, 0, '<<{{slot}}>>')
    await p.check()
    await p.pressBoth(select, { nth: 1, event: 'change', value: 'user' })
    await p.check()
    await toggle(p, 0)
    await p.check()
    expect(plain(p.db.promptTemplate[0]).innerFormat).toBeNull()
  })

  it('persona 의 블록 역할(값이 없으면 system 이 골라져 있다)', async () => {
    const p = await setup({ item: ITEMS.persona, isOpened: true })
    await p.check()
    await p.pressBoth(select, { nth: 1, event: 'change', value: 'bot' })
    await p.check()
    expect(plain(p.db.promptTemplate[0]).role2).toBe('bot')
  })
})

describe('PromptDataItem: 끌기', () => {
  const types = [RISU_PROMPT_DRAG_TYPE]

  it('헤더를 끌기 시작하고 끝낸다(draggedIndex, dragOverIndex)', async () => {
    const p = await setup({ item: ITEMS.plain })
    dragOriginal(header, 'dragstart', { types })
    await mounted!.settle()
    await pressProject(p.press, await p.render(), header, { event: 'dragstart' })
    await p.check()
    expect(p.mine.dragged).toBe(0)
    dragOriginal(header, 'dragend', { types })
    await mounted!.settle()
    await pressProject(p.press, await p.render(), header, { event: 'dragend' })
    await p.check()
    expect([p.mine.dragged, p.mine.dragOver]).toEqual([-1, -1])
  })

  it('다른 항목을 끄는 중에 바깥 칸 위에서 위쪽이면 이 순번, 아래쪽이면 다음 순번이 된다', async () => {
    const p = await setup({ item: ITEMS.plain, dragged: 3 })
    for (const clientY of [-5, 5]) {
      dragOriginal(mainBox, 'dragover', { types, clientY })
      await mounted!.settle()
      // happy-dom 의 getBoundingClientRect 는 모두 0 이다(top 0, height 0)
      const host = document.createElement('div')
      host.innerHTML = await p.render()
      const el = host.querySelector('[data-act-dragover]') as Element
      await p.press.run(PROMPT_DATA_ITEM_ACTION.dragOver, JSON.parse(el.getAttribute('data-args-dragover') as string), overInput(types, clientY, { top: 0, height: 0 }))
      await p.check()
    }
    expect(p.mine.dragOver).toBe(1)
  })

  it('자기 자신이나 끄는 항목이 없으면 순번을 바꾸지 않는다', async () => {
    for (const dragged of [-1, 0]) {
      const p = await setup({ item: ITEMS.plain, dragged })
      dragOriginal(mainBox, 'dragover', { types, clientY: 5 })
      await mounted!.settle()
      const host = document.createElement('div')
      host.innerHTML = await p.render()
      const el = host.querySelector('[data-act-dragover]') as Element
      await p.press.run(PROMPT_DATA_ITEM_ACTION.dragOver, JSON.parse(el.getAttribute('data-args-dragover') as string), overInput(types, 5, { top: 0, height: 0 }))
      await p.check()
      expect(p.mine.dragOver).toBe(-1)
      mounted!.destroy()
      mounted = null
    }
  })

  it('항목 끌기를 놓으면 onDrop 이 불린다(맨 위 줄과 바깥 칸). 다른 끌기는 무시한다', async () => {
    const p = await setup({ item: ITEMS.plain })
    for (const target of [pageBreak, mainBox]) {
      dragOriginal(target, 'drop', { types })
      await mounted!.settle()
      await pressProject(p.press, await p.render(), target, { event: 'drop', fields: { dataTransferTypes: types } })
    }
    await p.check()
    expect(p.calls.drop).toBe(2)
    for (const target of [pageBreak, mainBox]) {
      dragOriginal(target, 'drop', { types: ['Files'] })
      await mounted!.settle()
      await pressProject(p.press, await p.render(), target, { event: 'drop', fields: { dataTransferTypes: ['Files'] } })
    }
    await p.check()
    expect(p.calls.drop).toBe(2)
  })

  it('끌기 중이 아닌 끌기를 바깥 칸에서 놓아도 순번은 바뀌지 않는다', async () => {
    const p = await setup({ item: ITEMS.plain, dragged: 2 })
    dragOriginal(mainBox, 'dragover', { types: ['Files'], clientY: 5 })
    await mounted!.settle()
    const host = document.createElement('div')
    host.innerHTML = await p.render()
    const el = host.querySelector('[data-act-dragover]') as Element
    await p.press.run(PROMPT_DATA_ITEM_ACTION.dragOver, JSON.parse(el.getAttribute('data-args-dragover') as string), overInput(['Files'], 5, { top: 0, height: 0 }))
    await p.check()
    expect(p.mine.dragOver).toBe(-1)
  })

  it('항목 끌기만 막고 멈춘다: 파일 끌기는 원본처럼 막지도 멈추지도 않아 App 의 파일 가져오기에 닿는다', async () => {
    const p = await setup({ item: ITEMS.plain })
    const host = document.createElement('div')
    host.innerHTML = await p.render()
    for (const [selector, events] of [['[role="doc-pagebreak"]', ['drop', 'dragover']], ['.border-selected', ['drop', 'dragover']]] as const) {
      const target = selector === '[role="doc-pagebreak"]' ? pageBreak : mainBox
      for (const type of events) {
        const prompt = dragOriginal(target, type, { types })
        const files = dragOriginal(target, type, { types: ['Files'] })
        // 원본: 항목 끌기는 막고(preventDefault) 파일 끌기는 막지 않는다
        expect([prompt.event.defaultPrevented, files.event.defaultPrevented], `${selector} ${type}`).toEqual([true, false])
        // 이쪽: 같은 조건이 data-dragtype 으로 달려 있고 막기·멈추기는 그 조건이 맞을 때만 한다
        const el = host.querySelector(selector)!
        expect(el.getAttribute('data-dragtype-' + type), `${selector} ${type}`).toBe(RISU_PROMPT_DRAG_TYPE)
        expect(el.hasAttribute('data-prevent-' + type) && el.hasAttribute('data-stop-' + type)).toBe(true)
        expect(dragtypeOk(host, selector, type, types)).toBe(true)
        expect(dragtypeOk(host, selector, type, ['Files'])).toBe(false)
      }
    }
  })

  it('끌기를 시작하면 원본이 dataTransfer 에 넣는 것과 같은 값을 data-client drag-set-data 가 넣는다(맨 위 줄과 헤더)', async () => {
    const p = await setup({ item: ITEMS.plain })
    const host = document.createElement('div')
    host.innerHTML = await p.render()
    for (const [target, selector] of [[pageBreak, '[role="doc-pagebreak"]'], [header, 'div[draggable="true"][style]']] as const) {
      const { dataTransfer } = dragOriginal(target, 'dragstart', { types: [] })
      const el = host.querySelector(selector)!
      expect(el.getAttribute('data-client-dragstart')).toBe('drag-set-data')
      const arg = JSON.parse(el.getAttribute('data-client-arg-dragstart')!) as { data: Record<string, string>, effectAllowed: string }
      expect(arg.data, selector).toEqual(dataTransfer.data)
      expect(Object.keys(arg.data), selector).toEqual(Object.keys(dataTransfer.data))
      expect(arg.effectAllowed, selector).toBe(dataTransfer.effectAllowed)
    }
  })

  it('항목 끌기 위에서 dropEffect 는 move 이다(바깥 칸과 맨 위 줄의 dragover)', async () => {
    const p = await setup({ item: ITEMS.plain })
    const host = document.createElement('div')
    host.innerHTML = await p.render()
    for (const [target, selector] of [[pageBreak, '[role="doc-pagebreak"]'], [mainBox, '.border-selected']] as const) {
      const { dataTransfer } = dragOriginal(target, 'dragover', { types, clientY: 0 })
      const el = host.querySelector(selector)!
      expect(el.getAttribute('data-client-dragover')).toBe('drop-effect')
      expect(el.getAttribute('data-client-arg-dragover')).toBe(dataTransfer.dropEffect)
    }
  })
})