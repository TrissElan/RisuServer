// 화면의 원본 교차 확인: 설정의 프롬프트 쪽(PromptSettings).
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 한 모습과 src/view/Setting/Pages/PromptSettings 가 같은 상태로 만든 HTML 을 견준다.
// 원본은 전역 DB(DBState.db)를 고치고, 이쪽은 같은 값으로 복사한 별도의 DB 를 동작이 고친다. 조작마다 두 DB 의 해당 값과 그린 모습을 견준다.
// 원본의 자식은 모두 원본 그대로 그린다(AuxModelSelectors 도 src/view 로 옮겨졌다).
// 원본 tokenizeAccurate(CBS 를 풀어 센다)는 ViewServices 에 없고 tokenize 로 센다(PromptSettings.ts 머리 주석). 그래서 글에 CBS 가 없는 항목만 견준다.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { registerPromptSettingsActions } from '../src/app/actions/Setting/Pages/Prompt'
import { registerUiMainActions } from '../src/app/actions/UI'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { registerUiModelActions } from '../src/app/actions/UI/model'
import { PromptSettings } from '../src/view/Setting/Pages/PromptSettings'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalWithStubChildren, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000

// happy-dom 의 <select> 는 querySelector(':checked') 가 고른 option 을 찾지 못한다. svelte 의 select 바인딩은 change 때 이 질의로 값을 읽으므로
// 원본 select 를 조작해도 값이 부모에 닿지 않는다. 실제 브라우저처럼 고른 option 을 돌려주게 happy-dom 의 <select> 만 고친다(브라우저 환경의 결함 보정이고 원본 코드는 그대로이다).
const selectProto = (window as unknown as { HTMLSelectElement: { prototype: { querySelector: (selector: string) => Element | null, options: ArrayLike<Element>, selectedIndex: number } } }).HTMLSelectElement.prototype
const realQuerySelector = selectProto.querySelector
beforeAll(async () => {
  await loadOriginalWithStubChildren('lib/Setting/Pages/PromptSettings.svelte', ['AuxModelSelectors'])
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
const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null))

// class 속성 안의 순서는 화면에 영향이 없다(원본은 class:이름 지시문이 나중에 켜지면 끝에 붙인다). 견주기 전에 양쪽의 class 를 정렬한다.
function sortOriginalClasses(host: Element): void {
  for (const el of Array.from(host.querySelectorAll('[class]'))) {
    const value = el.getAttribute('class') ?? ''
    el.setAttribute('class', value.split(/\s+/).filter((c) => c !== '').sort().join(' '))
  }
}
const sortMineClasses = (htmlText: string) => htmlText.replace(/ class="([^"]*)"/g, (_m, c: string) => ` class="${c.split(/\s+/).filter((x) => x !== '').sort().join(' ')}"`)

// 원본은 CheckInput 의 bind:check 가 부모의 값이 없을 때 자식의 기본값 false 를 부모에 되써 넣는다. 서버판은 그리는 중에 DB 를 쓰지 않는다. 값이 없는 것과 false 는 쓰는 쪽에서 같으므로 false 를 없는 것으로 본다.
const comparable = (v: unknown): unknown => JSON.parse(JSON.stringify(v ?? null, (_k, value) => (value === false ? undefined : value)))

const ITEMS: Record<string, Item> = {
  main: { type: 'plain', type2: 'main', text: 'Main prompt text', role: 'system' },
  note: { type: 'jailbreak', type2: 'globalNote', text: 'Note text', role: 'system' },
  description: { type: 'description' },
  lorebook: { type: 'lorebook' },
  chat: { type: 'chat', rangeStart: 0, rangeEnd: 'end' },
  persona: { type: 'persona', innerFormat: 'inner persona <x>' },
}

const SETTINGS = {
  assistantPrefill: '', postEndInnerFormat: 'END', sendChatAsSystem: false, sendName: false, utilOverride: false, trimStartNewChat: false, customChainOfThought: false, maxThoughtTagDepth: 3,
}

interface Setup {
  template?: Item[]
  settings?: Record<string, unknown>
  db?: Record<string, unknown>
  props?: { mode?: 'independent' | 'inline', subMenu?: number }
}

async function setup(s: Setup = {}) {
  const { component } = await loadOriginalWithStubChildren('lib/Setting/Pages/PromptSettings.svelte', ['AuxModelSelectors'])
  const template = s.template ?? Object.values(ITEMS)
  const db = await prepareOriginalDb({
    language: 'en', zoomsize: 100, hotkeys: [], aiModel: 'gpt4_1', subModel: 'gpt4_1',
    promptTemplate: plain(template), promptSettings: { ...SETTINGS, ...s.settings },
    auxModelUnderModelSettings: true,
    fallbackModels: { model: [], memory: [], translate: [], emotion: [], otherAx: [] },
    ...s.db,
  })
  // 원본 tokenizeAccurate 가 쓰는 토크나이저(wasm)를 미리 불러 둔다(mount 가 기다리는 시간 안에 숫자가 나오게).
  await (await import('src/ts/tokenizer')).tokenize('warm up')
  const calls = { goBack: 0 }
  const originalProps: Record<string, unknown> = { onGoBack: () => { calls.goBack++ }, ...s.props }
  mounted = await mountOriginal(component, originalProps)

  const t = await createProjectView({ db: plain(db), now: NOW })
  const mineDb = t.db as any
  const press = createProjectPress(t)
  const registry = press.registry
  registerUiGuiActions(registry, { logger: t.logger })
  registerUiMainActions(registry, { logger: t.logger, getDatabase: () => mineDb, random: { random: () => 0.5 }, sleep: () => new Promise<void>(() => {}) })
  const unavailable = async () => { throw new Error('시험에서 쓰지 않는다') }
  registerUiModelActions(registry, {
    logger: t.logger,
    getDatabase: () => mineDb,
    remote: { horde: { getHordeModels: async () => [] }, nanoGPT: { getNanoGPTBalance: unavailable, getNanoGPTSubscription: unavailable, getNanoGPTModelProviders: unavailable } } as never,
  })
  registerPromptSettingsActions(registry, { logger: t.logger, getDatabase: () => mineDb })
  const mine = { goBack: 0 }
  registry.register({ name: 'test/Parent.svelte#goBack', run: () => { mine.goBack++ } })
  const render = async () => (await PromptSettings({ onGoBack: { name: 'test/Parent.svelte#goBack' }, ...s.props }, t.ctx)).html
  const original = mounted
  const pick = (d: any) => comparable({ template: d.promptTemplate, settings: d.promptSettings, top: {
    jsonSchemaEnabled: d.jsonSchemaEnabled, outputImageModal: d.outputImageModal, strictJsonSchema: d.strictJsonSchema, groupOtherBotRole: d.groupOtherBotRole,
    customPromptTemplateToggle: d.customPromptTemplateToggle, templateDefaultVariables: d.templateDefaultVariables, OAIPrediction: d.OAIPrediction,
    autoSuggestPrompt: d.autoSuggestPrompt, groupTemplate: d.groupTemplate, systemContentReplacement: d.systemContentReplacement, systemRoleReplacement: d.systemRoleReplacement,
    jsonSchema: d.jsonSchema, extractJson: d.extractJson, fallbackWhenBlankResponse: d.fallbackWhenBlankResponse, doNotChangeFallbackModels: d.doNotChangeFallbackModels,
    fallbackModels: d.fallbackModels,
  } })
  const api = {
    t, press, mineDb, db, render, mine, calls,
    check: async () => {
      sortOriginalClasses(original.host)
      expect(formatDiffs(diffMounted(original.host, sortMineClasses(await render())))).toBe('')
      expect(pick(plain(mineDb))).toEqual(pick(plain(db)))
      expect(mine.goBack).toBe(calls.goBack)
    },
    async pressBoth(target: PressTarget, o: { event?: string, mineEvent?: string, nth?: number, value?: unknown, mineValue?: unknown } = {}) {
      pressOriginal(original, target, { event: o.event, nth: o.nth, value: o.value })
      await original.settle()
      await pressProject(press, await render(), target, { event: o.mineEvent ?? o.event, nth: o.nth, value: o.mineValue !== undefined ? o.mineValue : o.value })
    },
  }
  return api
}

type Api = Awaited<ReturnType<typeof setup>>

const isTag = (tag: string, type?: string) => (el: Element) => el.tagName === tag.toUpperCase() && (type === undefined || (el.getAttribute('type') ?? 'text') === type)
const checkbox = isTag('input', 'checkbox')
const numberInput = isTag('input', 'number')
const textInput = isTag('input', 'text')
const select = isTag('select')
const textarea = isTag('textarea')
const iconButton = (name: string) => (el: Element) => el.tagName === 'BUTTON' && el.querySelector(`svg.lucide-${name}`) !== null
const header = (el: Element) => el.tagName === 'DIV' && el.getAttribute('draggable') === 'true' && el.hasAttribute('style')
const textButton = (text: string) => (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === text

async function toggle(p: Api, nth: number) {
  const boxes = Array.from(mounted!.host.querySelectorAll('input[type="checkbox"]')) as HTMLInputElement[]
  const next = !boxes[nth].checked
  await p.pressBoth(checkbox, { nth, event: 'click', mineEvent: 'change', mineValue: next })
}

// 글칸에 글을 쓴다. 브라우저는 글을 쓰는 동안 input 을, 칸을 떠날 때 change 를 보낸다(PromptDataItem 시험과 같다).
async function typeInto(p: Api, nth: number, value: string) {
  await p.pressBoth(textarea, { nth, event: 'input', value })
  await p.pressBoth(textarea, { nth, event: 'change', value })
}

describe('PromptSettings: 템플릿 쪽이 원본과 같다', () => {
  it('항목 여섯 가지(독립 모드)', async () => {
    const p = await setup()
    await p.check()
  })
  it('항목이 없다(No Format)', async () => {
    const p = await setup({ template: [] })
    await p.check()
    expect(mounted!.html()).toContain('No Format')
  })
  it('안쪽(inline) 모드: 쪽 머리가 없다', async () => {
    const p = await setup({ props: { mode: 'inline' } })
    await p.check()
  })
  it('경고가 나온다(주 프롬프트 없음 등)', async () => {
    const p = await setup({ template: [ITEMS.chat] })
    await p.check()
    expect(mounted!.html()).toContain('Warning')
  })
  it('경고가 없다', async () => {
    const full = [
      { type: 'plain', type2: 'main', text: 'a', role: 'system' },
      { type: 'jailbreak', type2: 'globalNote', text: 'b', role: 'system' },
      { type: 'description' },
      { type: 'lorebook' },
      { type: 'chat', rangeStart: 0, rangeEnd: 'end' },
    ]
    const p = await setup({ template: full })
    await p.check()
    expect(mounted!.html()).not.toContain('Warning')
  })
  it('뒤로 단추', async () => {
    const p = await setup()
    await p.pressBoth(iconButton('arrow-left'))
    await p.check()
    expect(p.mine.goBack).toBe(1)
  })
})

// 항목 종류마다(열었을 때 보이는 칸이 다르다)
const ALL_KINDS: Item[] = [
  { type: 'plain', type2: 'normal', text: 'p', role: 'user' },
  { type: 'jailbreak', type2: 'globalNote', text: 'j', role: 'bot' },
  { type: 'cot', type2: 'normal', text: 'c', role: 'system' },
  { type: 'chatML', text: 'ml' },
  { type: 'cache', name: 'Cache', depth: 3, role: 'assistant' },
  { type: 'chat', rangeStart: 2, rangeEnd: 7 },
  { type: 'persona', innerFormat: 'in {{slot}}', role2: 'user' },
  { type: 'description', role2: 'bot' },
  { type: 'authornote', defaultText: 'dflt', role2: 'bot' },
  { type: 'memory', innerFormat: '', role2: 'system' },
  { type: 'lorebook' },
  { type: 'postEverything', name: 'PE' },
]

describe('PromptSettings: 항목 종류마다 열어 본 모습이 원본과 같다', () => {
  it('모든 종류를 하나씩 연다', async () => {
    const p = await setup({ template: ALL_KINDS, settings: { customChainOfThought: true } })
    await p.check()
    for (let i = 0; i < ALL_KINDS.length; i++) {
      await p.pressBoth(header, { nth: i })
      await p.check()
    }
  })
  it('열린 채로 위아래로 옮긴다', async () => {
    const p = await setup({ template: ALL_KINDS.slice(0, 5) })
    await p.pressBoth(header, { nth: 1 })
    await p.pressBoth(header, { nth: 3 })
    await p.pressBoth(iconButton('arrow-up'), { nth: 3 })
    await p.check()
    await p.pressBoth(iconButton('arrow-down'), { nth: 0 })
    await p.check()
    await p.pressBoth(iconButton('x'), { nth: 1 })
    await p.check()
  })
})

describe('PromptSettings: 템플릿 조작 뒤의 모습과 DB 가 원본과 같다', () => {
  it('항목을 더한다', async () => {
    const p = await setup({ template: [ITEMS.main] })
    await p.pressBoth(iconButton('plus'), { nth: 0 })
    await p.check()
    expect(p.mineDb.promptTemplate.length).toBe(2)
  })
  it('항목을 열고 닫는다', async () => {
    const p = await setup({ template: [ITEMS.main, ITEMS.chat] })
    await p.pressBoth(header, { nth: 1 })
    await p.check()
    await p.pressBoth(header, { nth: 0 })
    await p.check()
    await p.pressBoth(header, { nth: 1 })
    await p.check()
  })
  it('항목을 지운다(열린 것의 순번이 따라간다)', async () => {
    const p = await setup({ template: [ITEMS.main, ITEMS.note, ITEMS.chat] })
    await p.pressBoth(header, { nth: 2 })
    await p.pressBoth(iconButton('x'), { nth: 0 })
    await p.check()
    expect(p.mineDb.promptTemplate.length).toBe(2)
  })
  it('아래로 옮긴다(열린 것이 따라간다)', async () => {
    const p = await setup({ template: [ITEMS.main, ITEMS.note, ITEMS.chat] })
    await p.pressBoth(header, { nth: 0 })
    await p.pressBoth(iconButton('arrow-down'), { nth: 0 })
    await p.check()
    expect(p.mineDb.promptTemplate.map((i: Item) => i.type)).toEqual(['jailbreak', 'plain', 'chat'])
  })
  it('위로 옮긴다', async () => {
    const p = await setup({ template: [ITEMS.main, ITEMS.note, ITEMS.chat] })
    await p.pressBoth(header, { nth: 2 })
    await p.pressBoth(iconButton('arrow-up'), { nth: 2 })
    await p.check()
    expect(p.mineDb.promptTemplate.map((i: Item) => i.type)).toEqual(['plain', 'chat', 'jailbreak'])
  })
  it('맨 위를 위로, 맨 아래를 아래로 옮기면 그대로이다', async () => {
    const p = await setup({ template: [ITEMS.main, ITEMS.note] })
    await p.pressBoth(iconButton('arrow-up'), { nth: 0 })
    await p.check()
    await p.pressBoth(iconButton('arrow-down'), { nth: 1 })
    await p.check()
  })
  it('열린 항목의 글을 고친다(PromptDataItem 의 동작과 이어진다)', async () => {
    const p = await setup({ template: [ITEMS.main] })
    await p.pressBoth(header, { nth: 0 })
    await typeInto(p, 0, 'Edited main')
    await p.check()
    expect(p.mineDb.promptTemplate[0].text).toBe('Edited main')
  })
})

describe('PromptSettings: 설정 쪽이 원본과 같다', () => {
  it('설정 쪽(inline subMenu=1)', async () => {
    const p = await setup({ props: { mode: 'inline', subMenu: 1 } })
    await p.check()
  })
  it('독립 모드에서 설정 단추를 누르면 설정 쪽이 된다', async () => {
    const p = await setup()
    await p.pressBoth(textButton('Settings'))
    await p.check()
    await p.pressBoth(textButton('Template'))
    await p.check()
  })
  it('안 권장 설정이 켜져 있다(showUnrecommended)', async () => {
    const p = await setup({ props: { mode: 'inline', subMenu: 1 }, db: { showUnrecommended: true } })
    await p.check()
  })
  it('JSON 스키마가 켜져 있다', async () => {
    const p = await setup({ props: { mode: 'inline', subMenu: 1 }, db: { jsonSchemaEnabled: true, jsonSchema: '{"a":1}', extractJson: 'x.y' } })
    await p.check()
  })
  it('대체 모델 목록이 차 있다', async () => {
    const p = await setup({
      props: { mode: 'inline', subMenu: 1 },
      db: { fallbackModels: { model: ['gpt4_1', ''], memory: ['gpt4_1'], translate: [], emotion: [], otherAx: [] } },
    })
    await p.check()
  })
  it('auxModelUnderModelSettings 가 꺼져 있으면 보조 모델 고르기도 그린다', async () => {
    const p = await setup({ props: { mode: 'inline', subMenu: 1 }, db: { auxModelUnderModelSettings: false } })
    await p.check()
  })
  it('보조 모델을 따로 쓰면(seperateModelsForAxModels) 칸이 더 나온다', async () => {
    const p = await setup({ props: { mode: 'inline', subMenu: 1 }, db: { auxModelUnderModelSettings: false, seperateModelsForAxModels: true } })
    await p.check()
  })
  it('체크 칸을 누른다', async () => {
    const p = await setup({ props: { mode: 'inline', subMenu: 1 } })
    for (let i = 0; i < 7; i++) {
      await toggle(p, i)
      await p.check()
    }
    expect(p.mineDb.promptSettings.sendChatAsSystem).toBe(true)
    expect(p.mineDb.jsonSchemaEnabled).toBe(true)
  })
  it('입력 칸에 쓴다: 닫는 글, 깊이', async () => {
    const p = await setup({ props: { mode: 'inline', subMenu: 1 } })
    await p.pressBoth(textInput, { nth: 0, event: 'input', value: 'NEW END' })
    await p.check()
    await p.pressBoth(numberInput, { nth: 0, event: 'input', value: '7' })
    await p.check()
    expect(p.mineDb.promptSettings.postEndInnerFormat).toBe('NEW END')
    expect(p.mineDb.promptSettings.maxThoughtTagDepth).toBe(7)
  })
  it('선택 칸을 바꾼다', async () => {
    const p = await setup({ props: { mode: 'inline', subMenu: 1 } })
    await p.pressBoth(select, { nth: 0, event: 'change', value: 'system' })
    await p.check()
    await p.pressBoth(select, { nth: 1, event: 'change', value: 'assistant' })
    await p.check()
    expect(p.mineDb.groupOtherBotRole).toBe('system')
    expect(p.mineDb.systemRoleReplacement).toBe('assistant')
  })
  it('글칸에 쓴다', async () => {
    const p = await setup({ props: { mode: 'inline', subMenu: 1 } })
    for (let i = 0; i < 6; i++) {
      await typeInto(p, i, `Text ${i}`)
      await p.check()
    }
    expect(p.mineDb.groupTemplate).toBe('Text 4')
  })
  it('JSON 스키마를 켜면 칸이 더 나온다', async () => {
    const p = await setup({ props: { mode: 'inline', subMenu: 1 } })
    await toggle(p, 4)
    await p.check()
    expect(mounted!.html()).toContain('JSON')
  })
})

describe('PromptSettings: 대체 모델 칸 조작이 원본과 같다', () => {
  async function openFallback(p: Api) {
    await p.pressBoth(textButton('Fallback Model'))
    await p.check()
  }
  it('칸을 펼쳐 대체 모델 칸을 더하고 지운다', async () => {
    const p = await setup({ props: { mode: 'inline', subMenu: 1 } })
    await openFallback(p)
    await p.pressBoth(textButton('Memory'))
    await p.check()
    const plusInMemory = (el: Element) => el.tagName === 'BUTTON' && el.className.includes('bg-selected') && el.className.includes('p-2') && el.querySelector('svg.lucide-plus') !== null
    await p.pressBoth(plusInMemory, { nth: 0 })
    await p.check()
    expect(p.mineDb.fallbackModels.memory).toEqual([''])
    const trash = (el: Element) => el.tagName === 'BUTTON' && el.className.includes('bg-red-500') && el.querySelector('svg.lucide-trash') !== null
    await p.pressBoth(trash, { nth: 0 })
    await p.check()
    expect(p.mineDb.fallbackModels.memory).toEqual([])
  })
})
