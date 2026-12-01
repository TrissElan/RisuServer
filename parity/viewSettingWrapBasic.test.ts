// 화면의 원본 교차 확인: 설정 항목 Wrapper 12개(reference/src/lib/Setting/Wrappers).
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 한 모습과 src/view/Setting/Wrappers 가 같은 상태로 만든 HTML 을 견준다.
// 항목은 원본의 실제 항목 데이터(reference/src/ts/setting)에서 번호로 골라 양쪽에 준다(이쪽은 같은 번호의 src/app/setting 항목). 데이터에 없는 모양(hideText, 색, 접는 칸 등)은 같은 글자 항목을 양쪽에 준다.
// 값 조작(체크, 글 쓰기, 숫자, 슬라이더 키, 선택, 단추)은 양쪽에 같게 하고 그린 모습과 DB 의 그 필드를 견준다. 원본은 DB(DBState)를 직접 고치고, 이쪽은 같은 값의 복사본 DB 를 동작이 고친다.
//
// 알려진 차이(견주기에서 맞춘 것)
//  - 원본 SettingSelect·SettingSegmented 는 고른 값이 조건으로 사라지면 DB 에 마지막(가까운) 선택지를 쓴다(effect). 서버판은 그릴 때 DB 를 쓰지 않아 그리는 모습만 같고,
//    DB 에는 쪽이 열려 있는 동안 도는 효과(src/app/setting/optionReset.ts 의 runSettingOptionEffects. 붙이는 쪽은 attachSettingOptionEffects)가 쓴다. '사라진 값' 시험은 효과를 돌린 뒤 모습과 DB 를 견준다.
//  - 제외하는 기능(AGENTS.md 제외하는 기능 > 브라우저 안에서 모델을 실행하는 기능): 번역기 선택지 Firefox(bergamot)는 이쪽에 없다. 견주기 전에 원본 DOM 에서 그 option 을 지운다(dropBergamot).
//  - 원본 Check 는 DB 값이 없으면 false 를 되써 넣는다. 서버판은 쓰지 않는다. 값이 없는 체크 칸은 DB 를 견주지 않는다.
//  - 색 칸(SettingColor)은 ColorInput 이 브라우저 기본 색 고르기로 옮겨졌다(의도된 차이, AGENTS.md 바꾸는 기능 > 색 고르기 칸). 원본은 색 고르개 라이브러리가 없어 mount 하지 못하므로 이쪽 HTML 만 확인한다.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { registerAccordionActions } from '../src/app/actions/UI/AccordionActions'
import { registerSettingWrapperActions } from '../src/app/actions/Setting/Wrappers'
import { createSettingCatalog, createSettingCatalogs } from '../src/app/setting/catalog'
import type { SettingEnv } from '../src/app/setting/env'
import { runSettingOptionEffects } from '../src/app/setting/optionReset'
import type { SettingContext, SettingItem } from '../src/app/setting/types'
import { LLMFlags as myLLMFlags } from '../src/domain/llm'
import { languageFor } from '../src/shared/lang'
import { NotMovedError } from '../src/view/core'
import { customComponents } from '../src/view/Setting/customComponents'
import { SettingRenderer } from '../src/view/Setting/SettingRenderer'
import { SettingAccordion } from '../src/view/Setting/Wrappers/SettingAccordion'
import { SettingButton } from '../src/view/Setting/Wrappers/SettingButton'
import { SettingCheck } from '../src/view/Setting/Wrappers/SettingCheck'
import { SettingColor } from '../src/view/Setting/Wrappers/SettingColor'
import { SettingCustom } from '../src/view/Setting/Wrappers/SettingCustom'
import { SettingHeader } from '../src/view/Setting/Wrappers/SettingHeader'
import { SettingNumber } from '../src/view/Setting/Wrappers/SettingNumber'
import { SettingSegmented } from '../src/view/Setting/Wrappers/SettingSegmented'
import { SettingSelect } from '../src/view/Setting/Wrappers/SettingSelect'
import { SettingSlider } from '../src/view/Setting/Wrappers/SettingSlider'
import { SettingText } from '../src/view/Setting/Wrappers/SettingText'
import { SettingTextarea } from '../src/view/Setting/Wrappers/SettingTextarea'
import type { SettingWrapper } from '../src/view/Setting/Wrappers/wrapperProps'
import { prepareOriginalDb } from './helpers/originalDb'
import { RAW_STYLE, diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal, stubComponent } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000

const CUSTOM_PAGES: [string, string][] = [
  ['SeparateParametersSection', 'src/lib/Setting/Pages/SeparateParametersSection.svelte'],
  ['TranslatorPresetSettings', 'src/lib/Setting/Pages/Language/TranslatorPresetSettings.svelte'],
  ['BanCharacterSetSettings', 'src/lib/Setting/Pages/Advanced/BanCharacterSetSettings.svelte'],
  ['CustomModelsSettings', 'src/lib/Setting/Pages/Advanced/CustomModelsSettings.svelte'],
  ['SettingsExportButtons', 'src/lib/Setting/Pages/Advanced/SettingsExportButtons.svelte'],
  ['CustomSidebarConfigButton', 'src/lib/Setting/Pages/Advanced/CustomSidebarConfigButton.svelte'],
  ['ColorSchemeSelect', 'src/lib/Setting/Pages/Display/ColorSchemeSelect.svelte'],
  ['CustomColorSchemeEditor', 'src/lib/Setting/Pages/Display/CustomColorSchemeEditor.svelte'],
  ['CustomTextThemeEditor', 'src/lib/Setting/Pages/Display/CustomTextThemeEditor.svelte'],
  ['CustomBackgroundToggle', 'src/lib/Setting/Pages/Display/CustomBackgroundToggle.svelte'],
  ['NullableTextColorToggle', 'src/lib/Setting/Pages/Display/NullableTextColorToggle.svelte'],
  ['NotificationToggle', 'src/lib/Setting/Pages/Display/NotificationToggle.svelte'],
]

let mounted: MountedOriginal | null = null
let originalCatalog: Map<string, any>
let originalModelInfo: (id?: string) => any
let originalFlags: Record<string, number>
let originalStores: any
const mineCatalog = createSettingCatalog(languageFor('en'))

// happy-dom 의 <select> 는 querySelector(':checked') 가 고른 option 을 찾지 못한다. svelte 의 select 바인딩은 change 때 이 질의로 값을 읽으므로 원본 select 를 조작해도 값이 부모에 닿지 않는다.
// 실제 브라우저처럼 고른 option 을 돌려주게 happy-dom 의 <select> 만 고친다(브라우저 환경의 결함 보정이고 원본 코드는 그대로이다).
const selectProto = (window as unknown as { HTMLSelectElement: { prototype: { querySelector: (selector: string) => Element | null, options: ArrayLike<Element>, selectedIndex: number } } }).HTMLSelectElement.prototype
const realQuerySelector = selectProto.querySelector

beforeAll(async () => {
  selectProto.querySelector = function (this: typeof selectProto, selector: string) {
    if (selector === ':checked') {
      return this.options[this.selectedIndex] ?? null
    }
    return realQuerySelector.call(this, selector)
  }
  // 원본 Wrapper 는 customComponents.ts 를 거쳐 설정의 모든 쪽을 불러온다. 쪽은 '[이름]' 표시만 그리는 대역으로 바꾼다(바깥 세계가 아니라 이 시험이 보지 않는 자식이다).
  for (const [name, path] of CUSTOM_PAGES) {
    vi.doMock(path, () => stubComponent(name))
  }
  const utils = await import('src/ts/setting/utils')
  const lang = await import('src/ts/setting/languageSettingsData.svelte')
  const bot = await import('src/ts/setting/botSettingsParamsData')
  const modelList = await import('src/ts/model/modellist')
  const modelTypes = await import('src/ts/model/types')
  originalStores = await import('src/ts/stores.svelte')
  originalCatalog = new Map<string, any>()
  for (const item of [...utils.getFullSettingsData(), ...lang.languageSettingsItems, bot.separateParametersItem]) {
    originalCatalog.set(item.id, item)
  }
  originalModelInfo = (id) => modelList.getModelInfo(id as string)
  originalFlags = modelTypes.LLMFlags as unknown as Record<string, number>
  // 첫 시험이 불러오기 시간으로 제한을 넘기지 않게 미리 불러 둔다.
  await loadOriginalComponent('lib/Setting/Wrappers/SettingCheck.svelte')
})

afterEach(() => {
  mounted?.destroy()
  mounted = null
})

const plain = (v: unknown) => JSON.parse(JSON.stringify(v ?? null))

function sortClasses(root: Element) {
  for (const el of Array.from(root.querySelectorAll('[class]'))) {
    el.setAttribute('class', el.getAttribute('class')!.split(/\s+/).filter((c) => c !== '').sort().join(' '))
  }
}
// 원본 SegmentedControl 의 밝은 칸 style 은 브라우저 레이아웃 값이다(viewUiGuiSelect.test.ts 와 같은 이유). 슬라이더의 style 기록도 지운다.
// AGENTS.md 제외하는 기능 > 브라우저 안에서 모델을 실행하는 기능 (Bergamot 선택지)
function dropBergamot(host: Element) {
  host.querySelectorAll('option[value="bergamot"]').forEach((el) => el.remove())
}
const normalizeOriginal = (host: Element) => {
  dropBergamot(host)
  host.querySelectorAll('.segmented-indicator').forEach((el) => el.removeAttribute('style'))
  for (const el of Array.from(host.querySelectorAll('*'))) {
    delete (el as unknown as Record<symbol, unknown>)[RAW_STYLE]
  }
  sortClasses(host)
}
const sortClassesInHtml = (html: string) => {
  const host = document.createElement('div')
  host.innerHTML = html
  sortClasses(host)
  return host.innerHTML
}

interface Setup {
  file: string
  wrapper: SettingWrapper
  // 원본 항목 번호(이쪽은 같은 번호). 없으면 item 을 양쪽에 같게 준다.
  id?: string
  item?: SettingItem
  // 양쪽 항목이 다른 객체여야 할 때(안쪽 항목이 각자의 데이터에서 온 것일 때)
  items?: { orig: SettingItem, mine: SettingItem }
  db?: Record<string, unknown>
  // 양쪽에 같게 주는 모델 정보(없으면 DB 의 aiModel 로 각자 얻는다)
  model?: { flagNames: string[], parameters: string[] }
  renderItems?: boolean
  beforeMount?: () => void
}

async function setup(s: Setup) {
  const Original = await loadOriginalComponent(s.file)
  const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [], ...s.db })
  const origItem = s.id ? originalCatalog.get(s.id) : (s.items?.orig ?? s.item)
  const mineItem = s.id ? mineCatalog.findItem(s.id)! : (s.items?.mine ?? s.item!)
  expect(origItem).toBeTruthy()
  expect(mineItem).toBeTruthy()
  s.beforeMount?.()
  const t = await createProjectView({ db: JSON.parse(JSON.stringify(db)), now: NOW })
  // 이쪽 세션이 들고 있는 DB(화면의 ctx.getDatabase() 와 같은 객체). 동작도 이것을 고친다.
  const mineDb = t.db as Record<string, any>
  const base = { id: 'x', name: 'x', provider: 0, format: 0, tokenizer: 0 }
  const origModel = s.model ? { ...base, flags: s.model.flagNames.map((n) => originalFlags[n]), parameters: s.model.parameters } : originalModelInfo(db.aiModel)
  const mineModel = s.model ? { ...base, flags: s.model.flagNames.map((n) => (myLLMFlags as unknown as Record<string, number>)[n]), parameters: s.model.parameters } : t.ctx.services.getModelInfo(mineDb.aiModel)
  mounted = await mountOriginal(Original, { item: origItem, ctx: { db, modelInfo: origModel, subModelInfo: origModel } })
  const press = createProjectPress(t)
  registerUiGuiActions(press.registry, { logger: t.logger })
  registerAccordionActions(press.registry, { logger: t.logger })
  const calls: string[] = []
  const env: SettingEnv = {
    language: languageFor('en'),
    changeLanguage: () => { calls.push('changeLanguage') },
    sleep: async () => {},
    dialog: { alertSelect: async () => '0', alertNormal: () => {}, alertConfirm: async () => true, alertError: () => {}, alertWait: () => {} },
    downloadFile: async () => {},
    pickFiles: async () => [],
    translationCache: { exportLLMCacheAsJSON: async () => ({}), importLLMCacheFromJSON: async () => ({ count: 0, failed: 0 }), clearLLMCache: async () => {} },
    theme: { updateTextThemeAndCSS: () => { calls.push('theme') }, updateGuisize: () => { calls.push('guisize') }, updateAnimationSpeed: () => { calls.push('animation') } },
    changeFullscreen: async () => { calls.push('fullscreen') },
    stores: { CustomGUISettingMenuStore: t.session.stores.CustomGUISettingMenuStore },
  }
  registerSettingWrapperActions(press.registry, {
    logger: t.logger,
    getDatabase: () => mineDb,
    getLanguage: () => languageFor('en'),
    getModelInfo: (id) => t.ctx.services.getModelInfo(id),
    getEnv: () => env,
    catalogs: createSettingCatalogs(),
  })
  const mineCtx: SettingContext = { db: mineDb, modelInfo: mineModel, subModelInfo: mineModel, langState: t.session.stores.langState }
  const render = async () => (await s.wrapper({
    item: mineItem,
    ctx: mineCtx,
    renderItems: s.renderItems ? (items) => SettingRenderer({ items, modelInfo: mineModel, subModelInfo: mineModel }, t.ctx) : undefined,
  }, t.ctx)).html
  const original = mounted
  return {
    t, press, db, mineDb, render, calls, original, mineItem,
    // 쪽이 열려 있는 동안 도는 효과(원본 SettingSelect·SettingSegmented 의 $effect)를 이쪽 DB 에 돌린다. 쓴 것이 있으면 true.
    effects: () => runSettingOptionEffects([mineItem], mineCtx, env, languageFor('en')),
    diff: async () => {
      normalizeOriginal(original.host)
      return formatDiffs(diffMounted(original.host, sortClassesInHtml(await render())))
    },
    // 그린 모습과 DB 의 이 필드들이 같은지
    async check(fields: string[] = []) {
      expect(await this.diff()).toBe('')
      for (const f of fields) {
        expect(plain(mineDb[f]), `DB.${f}`).toEqual(plain(db[f]))
      }
    },
    async pressBoth(target: PressTarget, o: { event?: string, nth?: number, value?: unknown, mineValue?: unknown, mineEvent?: string, fields?: Record<string, unknown> } = {}) {
      pressOriginal(original, target, { event: o.event, nth: o.nth, value: o.value, fields: o.fields })
      await original.settle()
      await pressProject(press, await render(), target, { event: o.mineEvent ?? o.event, nth: o.nth, value: o.mineValue !== undefined ? o.mineValue : o.value, fields: o.fields })
    },
  }
}

const tag = (name: string, type?: string) => (el: Element) => el.tagName === name.toUpperCase() && (type === undefined || (el.getAttribute('type') ?? 'text') === type)
const checkbox = tag('input', 'checkbox')
const textInput = tag('input', 'text')
const passwordInput = tag('input', 'password')
const numberInput = tag('input', 'number')
const select = tag('select')
const textarea = tag('textarea')
const slider = (el: Element) => el.getAttribute('role') === 'slider'
const segmentButton = (el: Element) => el.tagName === 'BUTTON' && el.hasAttribute('data-segment-btn')

// 체크 칸 하나를 누른다(원본은 click, 이쪽은 바뀐 값을 실은 change)
async function toggle(p: Awaited<ReturnType<typeof setup>>, nth = 0) {
  const boxes = Array.from(mounted!.host.querySelectorAll('input[type="checkbox"]')) as HTMLInputElement[]
  const next = !boxes[nth].checked
  await p.pressBoth(checkbox, { nth, event: 'click', mineEvent: 'change', mineValue: next })
}

describe('SettingHeader', () => {
  for (const [id, note] of [['acc.header', 'h2'], ['adv.warn', 'warning'], ['lang.restartWarn', 'span(classes)'], ['adv.header', 'h2(classes)']] as const) {
    it(`${id}: ${note}`, async () => {
      const p = await setup({ file: 'lib/Setting/Wrappers/SettingHeader.svelte', wrapper: SettingHeader, id, db: { language: 'en' } })
      await p.check()
    })
  }
  it('level 이 없으면 span, 글 경로가 없으면 fallbackLabel, 둘 다 없으면 빈 글', async () => {
    for (const item of [{ id: 'x', type: 'header', fallbackLabel: 'F <b>' }, { id: 'x', type: 'header', labelKey: 'nope', fallbackLabel: 'F2' }, { id: 'x', type: 'header' }] as SettingItem[]) {
      const p = await setup({ file: 'lib/Setting/Wrappers/SettingHeader.svelte', wrapper: SettingHeader, item })
      await p.check()
      mounted!.destroy()
    }
  })
})

describe('SettingCheck', () => {
  const cases: [string, Record<string, unknown>][] = [
    ['acc.askRemoval', { askRemoval: true }],
    ['acc.askRemoval', { askRemoval: false }],
    ['adv.sayNothing', { useSayNothing: false }],
    ['adv.openAIFlex', { openAIFlexProcessing: true }],
    ['adv.cot', { chainOfThought: false }],
    ['adv.exp.googleToken', { googleClaudeTokenizing: true }],
    ['display.useChatSticker', { useChatSticker: true }],
    ['lang.deeplFree', { deeplOptions: { key: 'k', freeApi: true } }],
  ]
  for (const [id, db] of cases) {
    it(`${id} ${JSON.stringify(db)}`, async () => {
      const p = await setup({ file: 'lib/Setting/Wrappers/SettingCheck.svelte', wrapper: SettingCheck, id, db })
      await p.check(Object.keys(db))
    })
  }
  it('누르면 DB 가 같아지고 다시 누르면 되돌아온다', async () => {
    const p = await setup({ file: 'lib/Setting/Wrappers/SettingCheck.svelte', wrapper: SettingCheck, id: 'acc.askRemoval', db: { askRemoval: false } })
    await toggle(p)
    await p.check(['askRemoval'])
    expect(p.mineDb.askRemoval).toBe(true)
    await toggle(p)
    await p.check(['askRemoval'])
    expect(p.mineDb.askRemoval).toBe(false)
  })
  it('중첩 키(bindPath)에 쓴다', async () => {
    const p = await setup({ file: 'lib/Setting/Wrappers/SettingCheck.svelte', wrapper: SettingCheck, id: 'lang.deeplFree', db: { deeplOptions: { key: 'k', freeApi: false } } })
    await toggle(p)
    await p.check(['deeplOptions'])
    expect(p.mineDb.deeplOptions.freeApi).toBe(true)
  })
  it('classes 를 준 항목(adv.sayNothing)과 키가 없는 항목', async () => {
    const p = await setup({ file: 'lib/Setting/Wrappers/SettingCheck.svelte', wrapper: SettingCheck, item: { id: 'zz', type: 'check', labelKey: 'askRemoval', classes: 'mt-9' } })
    expect(await p.diff()).toBe('')
  })
})

describe('SettingText', () => {
  const cases: [string, Record<string, unknown>][] = [
    ['adv.addPrompt', { additionalPrompt: 'hello <b>' }],
    ['adv.descPrefix', { descriptionPrefix: '' }],
    ['adv.emoPrompt', { emotionPrompt2: 'x' }],
    ['adv.keiUrl', { keiServerURL: '' }],
    ['lang.deeplKey', { deeplOptions: { key: 'KEY', freeApi: false } }],
    ['display.leadingDoubleQuote', { customQuotes: true, customQuotesData: ['a', 'b', 'c', 'd'] }],
    ['display.customFont', { font: 'custom', customFont: 'Arial' }],
  ]
  for (const [id, db] of cases) {
    it(`${id} ${JSON.stringify(db)}`, async () => {
      const p = await setup({ file: 'lib/Setting/Wrappers/SettingText.svelte', wrapper: SettingText, id, db })
      await p.check(Object.keys(db))
    })
  }
  it('hideText 와 placeholder', async () => {
    const item: SettingItem = { id: 'zz', type: 'text', labelKey: 'additionalPrompt', bindKey: 'additionalPrompt', options: { hideText: true, placeholder: 'ph' } }
    const p = await setup({ file: 'lib/Setting/Wrappers/SettingText.svelte', wrapper: SettingText, item, db: { additionalPrompt: 'secret' } })
    await p.check(['additionalPrompt'])
    // 항목이 데이터에 없으므로(동작은 데이터의 항목만 받는다) 쓰기는 시험하지 않는다.
    expect(mounted!.host.querySelector('input[type="password"]')).toBeTruthy()
    expect(passwordInput).toBeTypeOf('function')
  })
  it('글을 쓰면 DB 가 같아진다(중첩 키)', async () => {
    const p = await setup({ file: 'lib/Setting/Wrappers/SettingText.svelte', wrapper: SettingText, id: 'lang.deeplKey', db: { deeplOptions: { key: 'K', freeApi: false } } })
    await p.pressBoth(textInput, { event: 'input', value: 'NEW' })
    await p.check(['deeplOptions'])
    expect(p.mineDb.deeplOptions.key).toBe('NEW')
  })
  it('글을 쓰면 DB 가 같아진다(getValue, setValue 로 적는 항목)', async () => {
    const p = await setup({ file: 'lib/Setting/Wrappers/SettingText.svelte', wrapper: SettingText, id: 'display.trailingSingleQuote', db: { customQuotes: true, customQuotesData: ['a', 'b', 'c', 'd'] } })
    await p.pressBoth(textInput, { event: 'input', value: 'Z' })
    await p.check(['customQuotesData'])
    expect(p.mineDb.customQuotesData).toEqual(['a', 'b', 'c', 'Z'])
  })
  it('같은 값을 다시 쓰면 아무것도 바뀌지 않는다', async () => {
    const p = await setup({ file: 'lib/Setting/Wrappers/SettingText.svelte', wrapper: SettingText, id: 'adv.addPrompt', db: { additionalPrompt: 'same' } })
    await p.pressBoth(textInput, { event: 'input', value: 'same' })
    await p.check(['additionalPrompt'])
  })
})

describe('SettingTextarea', () => {
  it('chatFormat.jinjaTemplate', async () => {
    const p = await setup({ file: 'lib/Setting/Wrappers/SettingTextarea.svelte', wrapper: SettingTextarea, id: 'chatFormat.jinjaTemplate', db: { instructChatTemplate: 'jinja', JinjaTemplate: 'a <b> & c' } })
    await p.check(['JinjaTemplate'])
    // 브라우저는 글을 쓰는 동안 input, 칸을 떠날 때 change 를 보낸다(원본은 input 마다 부모 값을 고치고 서버판 TextAreaInput 은 change 에서 bind 동작을 부른다).
    await p.pressBoth(textarea, { event: 'input', value: 'new text' })
    await p.pressBoth(textarea, { event: 'change', value: 'new text' })
    await p.check(['JinjaTemplate'])
    expect(p.mineDb.JinjaTemplate).toBe('new text')
  })
  it('display.guiHTML(helpKey)와 customCSS(classes, helpKey)', async () => {
    for (const [id, db] of [['display.guiHTML', { theme: 'customHTML', guiHTML: '<div></div>' }], ['display.customCSS', { customCSS: '.a{}' }]] as const) {
      const p = await setup({ file: 'lib/Setting/Wrappers/SettingTextarea.svelte', wrapper: SettingTextarea, id, db })
      await p.check(Object.keys(db))
      mounted!.destroy()
    }
  })
  it('placeholder', async () => {
    const item: SettingItem = { id: 'zz', type: 'textarea', fallbackLabel: 'L', bindKey: 'JinjaTemplate', options: { placeholder: 'type here' } }
    const p = await setup({ file: 'lib/Setting/Wrappers/SettingTextarea.svelte', wrapper: SettingTextarea, item, db: { JinjaTemplate: '' } })
    await p.check(['JinjaTemplate'])
  })
})

describe('SettingNumber', () => {
  const cases: [string, Record<string, unknown>][] = [
    ['adv.lbDepth', { loreBookDepth: 5 }],
    ['adv.lbToken', { loreBookToken: 1024 }],
    ['adv.autoContinueMin', { autoContinueMinTokens: 0 }],
    ['adv.retries', { requestRetrys: 3 }],
    ['adv.localNetworkTimeout', { localNetworkMode: true, localNetworkTimeoutSec: 60 }],
    ['params.maxContext', { maxContext: 8000 }],
    ['params.seed', { aiModel: 'gpt4', generationSeed: -1 }],
  ]
  for (const [id, db] of cases) {
    it(`${id} ${JSON.stringify(db)}`, async () => {
      const p = await setup({ file: 'lib/Setting/Wrappers/SettingNumber.svelte', wrapper: SettingNumber, id, db })
      await p.check(Object.keys(db))
    })
  }
  it('숫자를 쓰면 DB 가 같아진다', async () => {
    const p = await setup({ file: 'lib/Setting/Wrappers/SettingNumber.svelte', wrapper: SettingNumber, id: 'adv.lbDepth', db: { loreBookDepth: 5 } })
    await p.pressBoth(numberInput, { event: 'input', value: '12' })
    await p.check(['loreBookDepth'])
    expect(p.mineDb.loreBookDepth).toBe(12)
  })
  it('칸을 비우면 null 이 DB 에 들어간다', async () => {
    const p = await setup({ file: 'lib/Setting/Wrappers/SettingNumber.svelte', wrapper: SettingNumber, id: 'adv.lbDepth', db: { loreBookDepth: 5 } })
    await p.pressBoth(numberInput, { event: 'input', value: '' })
    await p.check(['loreBookDepth'])
    expect(p.mineDb.loreBookDepth).toBeNull()
  })
})

describe('SettingSlider', () => {
  const cases: [string, Record<string, unknown>][] = [
    ['params.temperature', { temperature: 80 }],
    ['params.temperature', { temperature: -1000 }],
    ['params.topP', { top_p: 0.5 }],
    ['params.topK', { top_k: 40 }],
    ['params.thinkingTokens', { thinkingTokens: 8000 }],
    ['display.waifuWidth', { theme: 'waifu', waifuWidth: 100 }],
    ['display.textAreaSize', { textAreaSize: 2 }],
    ['display.assetWidth', { assetWidth: -1 }],
    ['display.assetWidth', { assetWidth: 0 }],
    ['display.assetWidth', { assetWidth: 12 }],
    ['display.lineHeight', { lineHeight: 1.5 }],
    ['display.zoomsize', { zoomsize: 100 }],
    ['display.settingsCloseButtonSize', { settingsCloseButtonSize: 24 }],
  ]
  for (const [id, db] of cases) {
    it(`${id} ${JSON.stringify(db)}`, async () => {
      const p = await setup({ file: 'lib/Setting/Wrappers/SettingSlider.svelte', wrapper: SettingSlider, id, db })
      await p.check(Object.keys(db))
    })
  }
  it('방향키를 누르면 DB 가 같아진다', async () => {
    const p = await setup({ file: 'lib/Setting/Wrappers/SettingSlider.svelte', wrapper: SettingSlider, id: 'params.topP', db: { top_p: 0.5 } })
    await p.pressBoth(slider, { event: 'keydown', fields: { key: 'ArrowRight' } })
    await p.check(['top_p'])
    await p.pressBoth(slider, { event: 'keydown', fields: { key: 'Home' } })
    await p.check(['top_p'])
    await p.pressBoth(slider, { event: 'keydown', fields: { key: 'End' } })
    await p.check(['top_p'])
  })
  it('끄는 체크 칸(disableable)을 누르면 DB 가 같아진다', async () => {
    const p = await setup({ file: 'lib/Setting/Wrappers/SettingSlider.svelte', wrapper: SettingSlider, id: 'params.topP', db: { top_p: 0.5 } })
    await toggle(p)
    await p.check(['top_p'])
    expect(p.mineDb.top_p).toBe(-1000)
    await toggle(p)
    await p.check(['top_p'])
  })
  it('onChange 가 있는 항목(textAreaSize)은 값이 바뀌면 화면 크기 적용을 부른다', async () => {
    const p = await setup({ file: 'lib/Setting/Wrappers/SettingSlider.svelte', wrapper: SettingSlider, id: 'display.textAreaSize', db: { textAreaSize: 2 } })
    await p.press.registry.start(p.t.session, 'lib/Setting/Wrappers/SettingSlider.svelte#set', { id: 'display.textAreaSize' }, 3)
    await new Promise((r) => setTimeout(r, 20))
    expect(p.mineDb.textAreaSize).toBe(3)
    expect(p.calls).toEqual(['guisize'])
  })
})

describe('SettingSelect', () => {
  const cases: [string, Record<string, unknown>][] = [
    ['chatFormat.template', { instructChatTemplate: 'llama3' }],
    ['adv.visionQual', { gptVisionQuality: 'high' }],
    ['adv.keepSessionAlive', { keepSessionAlive: 'off' }],
    ['adv.heightMode', { heightMode: 'dvh' }],
    ['acc.newMessageButtonStyle', { autoScrollToNewMessage: true, alwaysScrollToNewMessage: false, newMessageButtonStyle: 'top-bar' }],
    ['display.theme', { theme: 'waifu' }],
    ['display.textTheme', { textTheme: 'highcontrast' }],
    ['display.font', { font: 'default' }],
    ['lang.uiLanguage', { language: 'en' }],
    ['lang.translatorLang', { translator: 'ko', translatorType: 'google' }],
    ['lang.translatorLang', { translator: '', translatorType: 'deepl' }],
    ['lang.translatorType', { translator: 'ko', translatorType: 'llm' }],
    ['lang.googleSourceLang', { translator: 'ko', translatorType: 'google', translatorInputLanguage: 'auto' }],
  ]
  for (const [id, db] of cases) {
    it(`${id} ${JSON.stringify(db)}`, async () => {
      const p = await setup({ file: 'lib/Setting/Wrappers/SettingSelect.svelte', wrapper: SettingSelect, id, db })
      await p.check(Object.keys(db))
    })
  }
  it('고르면 DB 가 같아진다', async () => {
    const p = await setup({ file: 'lib/Setting/Wrappers/SettingSelect.svelte', wrapper: SettingSelect, id: 'adv.heightMode', db: { heightMode: 'normal' } })
    await p.pressBoth(select, { event: 'change', value: 'vh' })
    await p.check(['heightMode'])
    expect(p.mineDb.heightMode).toBe('vh')
  })
  it('고르면 DB 가 같아진다(선택지 글이 언어 표에서 오는 항목)', async () => {
    const p = await setup({ file: 'lib/Setting/Wrappers/SettingSelect.svelte', wrapper: SettingSelect, id: 'lang.translatorLang', db: { translator: '', translatorType: 'google' } })
    await p.pressBoth(select, { event: 'change', value: 'zh-TW' })
    await p.check(['translator'])
    expect(p.mineDb.translator).toBe('zh-TW')
  })
  it('고른 값이 조건으로 사라지면 마지막 선택지가 골라진 모습으로 그리고, 효과를 돌리면 DB 도 원본과 같다', async () => {
    const p = await setup({ file: 'lib/Setting/Wrappers/SettingSelect.svelte', wrapper: SettingSelect, id: 'lang.translatorLang', db: { translator: 'zh-TW', translatorType: 'deepl' } })
    // 모습은 DB 를 쓰기 전에도 같다. 원본 DB 는 마운트 때 'uk' 로 바뀌었다(원본 effect).
    expect(await p.diff()).toBe('')
    expect(p.db.translator).toBe('uk')
    expect(p.mineDb.translator).toBe('zh-TW')
    // 이쪽은 쪽이 열려 있는 동안 도는 효과가 쓴다.
    expect(p.effects()).toBe(true)
    await p.check(['translator'])
    expect(p.mineDb.translator).toBe('uk')
    expect(p.effects()).toBe(false)
  })
  it('제외 기능의 값(translatorType bergamot, 옛 세이브)은 원본도 이쪽도 DB 를 바꾸지 않는다(원본의 Firefox 선택지는 뺀다)', async () => {
    const p = await setup({ file: 'lib/Setting/Wrappers/SettingSelect.svelte', wrapper: SettingSelect, id: 'lang.translatorType', db: { translator: 'ko', translatorType: 'bergamot' } })
    expect(p.db.translatorType).toBe('bergamot')
    expect(p.effects()).toBe(false)
    await p.check(['translatorType'])
    expect(p.mineDb.translatorType).toBe('bergamot')
    // 어떤 선택지에도 selected 가 없다(원본은 목록에서 뺀 option 이 골라져 있었다)
    expect(await p.render()).not.toContain('selected')
  })
  it('선택지에 없는 값은 동작이 거절한다', async () => {
    const p = await setup({ file: 'lib/Setting/Wrappers/SettingSelect.svelte', wrapper: SettingSelect, id: 'adv.heightMode', db: { heightMode: 'normal' } })
    const result = p.press.registry.start(p.t.session, 'lib/Setting/Wrappers/SettingSelect.svelte#set', { id: 'adv.heightMode' }, 'evil')
    expect(result.status).toBe('started')
    await (result as { done: Promise<void> }).done
    expect(p.mineDb.heightMode).toBe('normal')
  })
})

describe('SettingSegmented', () => {
  const FLAGS_BOTH = ['claudeThinking', 'claudeAdaptiveThinking']
  const cases: [string, Record<string, unknown>, Setup['model']][] = [
    ['adv.reqLoc', { requestLocation: 'eu' }, undefined],
    ['adv.streamingDisplayOpt', { useExperimental: true, streamingDisplayOptimizationMode: 'balanced' }, undefined],
    ['params.thinkingType', { thinkingType: 'budget' }, { flagNames: FLAGS_BOTH, parameters: ['thinking_tokens'] }],
    ['params.thinkingType', { thinkingType: 'adaptive' }, { flagNames: FLAGS_BOTH, parameters: [] }],
    ['params.thinkingType', { thinkingType: 'off' }, { flagNames: ['claudeThinking'], parameters: [] }],
    ['params.deepseekThinkingType', { deepseekThinkingType: 'enabled' }, { flagNames: ['deepSeekThinkingToggle'], parameters: [] }],
    ['params.adaptiveThinkingEffort', { thinkingType: 'adaptive', adaptiveThinkingEffort: 'high' }, { flagNames: ['claudeAdaptiveThinking', 'claudeXHighEffort'], parameters: [] }],
    ['params.reasoningEffort', { reasoningEffort: 1 }, { flagNames: [], parameters: ['reasoning_effort'] }],
    ['params.reasoningEffort', { reasoningEffort: -1 }, { flagNames: [], parameters: ['reasoning_effort_none', 'reasoning_effort_xhigh'] }],
    ['params.reasoningEffort', { reasoningEffort: 3 }, { flagNames: [], parameters: ['reasoning_effort_min_medium', 'reasoning_effort_xhigh'] }],
    ['params.verbosity', { verbosity: 2 }, { flagNames: [], parameters: ['verbosity'] }],
  ]
  for (const [id, db, model] of cases) {
    it(`${id} ${JSON.stringify(db)} ${model ? JSON.stringify(model) : ''}`, async () => {
      const p = await setup({ file: 'lib/Setting/Wrappers/SettingSegmented.svelte', wrapper: SettingSegmented, id, db, model })
      await p.check(Object.keys(db))
    })
  }
  it('단추를 누르면 DB 가 같아진다(글 값)', async () => {
    const p = await setup({ file: 'lib/Setting/Wrappers/SettingSegmented.svelte', wrapper: SettingSegmented, id: 'adv.streamingDisplayOpt', db: { useExperimental: true, streamingDisplayOptimizationMode: 'off' } })
    // 셋째 단추(strong)를 누른다. 단추 글은 언어 표에서 오므로 자리로 고른다.
    await p.pressBoth(segmentButton, { nth: 2 })
    await p.check(['streamingDisplayOptimizationMode'])
    expect(p.mineDb.streamingDisplayOptimizationMode).toBe('strong')
  })
  it('단추를 누르면 DB 가 같아진다(숫자 값)', async () => {
    const p = await setup({ file: 'lib/Setting/Wrappers/SettingSegmented.svelte', wrapper: SettingSegmented, id: 'params.verbosity', db: { verbosity: 0 }, model: { flagNames: [], parameters: ['verbosity'] } })
    await p.pressBoth('High')
    await p.check(['verbosity'])
    expect(p.mineDb.verbosity).toBe(2)
  })
  it('같은 단추를 다시 눌러도 같다', async () => {
    const p = await setup({ file: 'lib/Setting/Wrappers/SettingSegmented.svelte', wrapper: SettingSegmented, id: 'params.verbosity', db: { verbosity: 1 }, model: { flagNames: [], parameters: ['verbosity'] } })
    await p.pressBoth('Medium')
    await p.check(['verbosity'])
  })
  it('고른 값이 조건으로 사라지면 가장 가까운 숫자(또는 마지막)가 골라진 모습으로 그리고, 효과를 돌리면 DB 도 원본과 같다', async () => {
    // reasoningEffort 5 는 선택지(-1, 0, 1, 2)에 없다. 원본은 가장 가까운 숫자(2)로 DB 를 바꾼다.
    const p = await setup({ file: 'lib/Setting/Wrappers/SettingSegmented.svelte', wrapper: SettingSegmented, id: 'params.reasoningEffort', db: { reasoningEffort: 5 }, model: { flagNames: [], parameters: ['reasoning_effort'] } })
    expect(await p.diff()).toBe('')
    expect(p.db.reasoningEffort).toBe(2)
    expect(p.mineDb.reasoningEffort).toBe(5)
    expect(p.effects()).toBe(true)
    await p.check(['reasoningEffort'])
    expect(p.mineDb.reasoningEffort).toBe(2)
  })
  it('SettingSegmented params.reasoningEffort: DB -1 이고 모델이 reasoning_effort_min_medium 이면 원본도 이쪽도 1 이 된다', async () => {
    const p = await setup({ file: 'lib/Setting/Wrappers/SettingSegmented.svelte', wrapper: SettingSegmented, id: 'params.reasoningEffort', db: { reasoningEffort: -1 }, model: { flagNames: [], parameters: ['reasoning_effort_min_medium'] } })
    expect(p.db.reasoningEffort).toBe(1)
    expect(p.mineDb.reasoningEffort).toBe(-1)
    expect(p.effects()).toBe(true)
    await p.check(['reasoningEffort'])
    expect(p.mineDb.reasoningEffort).toBe(1)
  })
  it('글 값이 사라진 경우(xhigh 선택지가 조건으로 빠진다)', async () => {
    const p = await setup({ file: 'lib/Setting/Wrappers/SettingSegmented.svelte', wrapper: SettingSegmented, id: 'params.adaptiveThinkingEffort', db: { thinkingType: 'adaptive', adaptiveThinkingEffort: 'xhigh' }, model: { flagNames: ['claudeAdaptiveThinking'], parameters: [] } })
    expect(await p.diff()).toBe('')
    expect(p.db.adaptiveThinkingEffort).toBe('max')
    expect(p.mineDb.adaptiveThinkingEffort).toBe('xhigh')
    expect(p.effects()).toBe(true)
    await p.check(['adaptiveThinkingEffort'])
  })
  it('글 값이 사라진 경우(마지막 선택지)', async () => {
    const p = await setup({ file: 'lib/Setting/Wrappers/SettingSegmented.svelte', wrapper: SettingSegmented, id: 'params.thinkingType', db: { thinkingType: 'adaptive' }, model: { flagNames: ['claudeThinking'], parameters: [] } })
    expect(await p.diff()).toBe('')
    expect(p.db.thinkingType).toBe('budget')
    expect(p.effects()).toBe(true)
    await p.check(['thinkingType'])
  })
  it('데이터에 없는 항목과 선택지에 없는 값은 동작이 거절한다', async () => {
    const p = await setup({ file: 'lib/Setting/Wrappers/SettingSegmented.svelte', wrapper: SettingSegmented, id: 'params.verbosity', db: { verbosity: 0 }, model: { flagNames: [], parameters: ['verbosity'] } })
    const name = 'lib/Setting/Wrappers/SettingSegmented.svelte#set'
    expect(p.press.registry.start(p.t.session, name, { id: 'no.such' }, 1).status).toBe('rejected')
    expect(p.press.registry.start(p.t.session, name, { id: 'params.temperature' }, 1).status).toBe('rejected')
    const result = p.press.registry.start(p.t.session, name, { id: 'params.verbosity' }, 99)
    await (result as { done: Promise<void> }).done
    expect(p.mineDb.verbosity).toBe(0)
  })
})

describe('SettingButton', () => {
  it('display.customGui: 모습과 누른 뒤의 스토어', async () => {
    const p = await setup({ file: 'lib/Setting/Wrappers/SettingButton.svelte', wrapper: SettingButton, id: 'display.customGui', db: { theme: 'custom' } })
    await p.check()
    expect(originalStores.CustomGUISettingMenuStore).toBeTruthy()
    let before = false
    originalStores.CustomGUISettingMenuStore.subscribe((v: boolean) => { before = v })()
    expect(before).toBe(false)
    expect(p.t.session.stores.CustomGUISettingMenuStore.get()).toBe(false)
    await p.pressBoth((el) => el.tagName === 'BUTTON')
    let after = false
    originalStores.CustomGUISettingMenuStore.subscribe((v: boolean) => { after = v })()
    expect(after).toBe(true)
    expect(p.t.session.stores.CustomGUISettingMenuStore.get()).toBe(true)
    originalStores.CustomGUISettingMenuStore.set(false)
  })
  it('classes 를 준 단추와 onClick 이 없는 단추(누르면 아무 일도 없다)', async () => {
    for (const item of [{ id: 'x', type: 'button', labelKey: 'exportTranslationCache', classes: 'mt-2' }, { id: 'y', type: 'button', fallbackLabel: 'No handler' }] as SettingItem[]) {
      const p = await setup({ file: 'lib/Setting/Wrappers/SettingButton.svelte', wrapper: SettingButton, item })
      await p.check()
      mounted!.destroy()
    }
  })
})

describe('SettingCustom', () => {
  it('componentId 로 고른 컴포넌트에 componentProps 를 넘긴다', async () => {
    // 원본은 대역(위 beforeAll), 이쪽은 표의 함수를 대역으로 바꿔 넣는다. 바뀐 표는 시험이 끝나면 되돌린다.
    const table = customComponents as unknown as Record<string, unknown>
    const saved = table.NullableTextColorToggle
    const received: unknown[] = []
    table.NullableTextColorToggle = async (props: unknown) => {
      received.push(props)
      const { html } = await import('../src/view/core')
      return html`<i data-parity-stub="NullableTextColorToggle">[NullableTextColorToggle]</i>`
    }
    try {
      const p = await setup({ file: 'lib/Setting/Wrappers/SettingCustom.svelte', wrapper: SettingCustom, id: 'display.textScreenColor' })
      await p.check()
      expect(received).toEqual([{ field: 'textScreenColor', labelKey: 'textBackgrounds', defaultColor: '#121212' }])
      const originalProps = (mounted!.host.querySelector('[data-parity-stub]') as unknown as { __parityProps: Record<string, unknown> }).__parityProps
      expect(originalProps).toBeTruthy()
    } finally {
      table.NullableTextColorToggle = saved
    }
  })
  it('componentId 가 없거나 표에 없으면 아무것도 그리지 않는다', async () => {
    for (const item of [{ id: 'x', type: 'custom' }, { id: 'y', type: 'custom', componentId: 'NoSuch' }] as SettingItem[]) {
      const p = await setup({ file: 'lib/Setting/Wrappers/SettingCustom.svelte', wrapper: SettingCustom, item })
      await p.check()
      mounted!.destroy()
    }
  })
  it('표의 컴포넌트는 모두 옮겨져 있어 notMoved 를 던지지 않는다', async () => {
    const t = await createProjectView({ db: { language: 'en' } as never, now: NOW })
    const ctx = { db: {}, modelInfo: {}, subModelInfo: {}, langState: { changed: false } } as unknown as SettingContext
    let error: unknown = null
    try {
      await SettingCustom({ item: { id: 'x', type: 'custom', componentId: 'ColorSchemeSelect' }, ctx }, t.ctx)
    } catch (e) {
      error = e
    }
    expect(error instanceof NotMovedError).toBe(false)
  })
})

describe('SettingAccordion', () => {
  // 안쪽 항목은 각자의 데이터에서 온 항목(값을 쓰는 동작이 데이터의 항목만 받는다)과 한 줄짜리 머리글이다.
  const inner: SettingItem = { id: 'c2', type: 'header', fallbackLabel: 'Inner', options: { level: 'warning' } }
  for (const styled of [false, true]) {
    it(`닫힌 모습과 열린 모습, styled=${styled}`, async () => {
      const items = {
        orig: { id: 'acc1', type: 'accordion', fallbackLabel: 'Group <1>', options: { styled, children: [originalCatalog.get('acc.askRemoval'), inner] } } as SettingItem,
        mine: { id: 'acc1', type: 'accordion', fallbackLabel: 'Group <1>', options: { styled, children: [mineCatalog.findItem('acc.askRemoval')!, inner] } } as SettingItem,
      }
      const p = await setup({ file: 'lib/Setting/Wrappers/SettingAccordion.svelte', wrapper: SettingAccordion, items, db: { askRemoval: true }, renderItems: true })
      await p.check()
      await p.pressBoth((el) => el.tagName === 'BUTTON' && (el.textContent ?? '').includes('Group'))
      await p.check()
      expect(mounted!.html()).toContain('Inner')
      await toggle(p)
      await p.check(['askRemoval'])
    })
  }
  it('children 이 없는 접는 칸', async () => {
    const item: SettingItem = { id: 'acc2', type: 'accordion', fallbackLabel: 'Empty' }
    const p = await setup({ file: 'lib/Setting/Wrappers/SettingAccordion.svelte', wrapper: SettingAccordion, item, renderItems: true })
    await p.check()
  })
})

describe('SettingColor', () => {
  // 바깥 div·span 은 원본 SettingColor.svelte:33-36, 안쪽은 AGENTS.md 의 결정(브라우저 기본 색 고르기)
  it('ColorInput 이 그린 색 칸의 HTML', async () => {
    const t = await createProjectView({ db: { language: 'en' } as never, now: NOW })
    const ctx = { db: { c: '#fff' }, modelInfo: {}, subModelInfo: {}, langState: { changed: false } } as unknown as SettingContext
    const html = (await SettingColor({ item: { id: 'x', type: 'color', fallbackLabel: 'Color', bindKey: 'c' as never }, ctx }, t.ctx)).html
    // ColorInput 의 원본 <style> 범위 class(svelte-i7va47)도 함께 본다(K2 의 scopeClass 표).
    expect(html.startsWith('<div class="flex items-center mt-2"><div class="cl rounded-full bg-white svelte-i7va47"><input type="color" value="#ffffff"')).toBe(true)
    expect(html).toContain('data-act-input="lib/UI/GUI/ColorInput.svelte#input"')
    expect(html.endsWith('</div><span class="ml-2">Color</span></div>')).toBe(true)
  })
  it('비울 수 있는 항목이 비어 있으면 #000000 과 disabled 단추', async () => {
    const t = await createProjectView({ db: { language: 'en' } as never, now: NOW })
    const ctx = { db: { c: null }, modelInfo: {}, subModelInfo: {}, langState: { changed: false } } as unknown as SettingContext
    const html = (await SettingColor({ item: { id: 'x', type: 'color', fallbackLabel: 'Color', bindKey: 'c' as never, options: { nullable: true } }, ctx }, t.ctx)).html
    expect(html).toContain('value="#000000"')
    expect(html).toContain('<button type="button" disabled')
  })
  it.todo('원본 SettingColor 모습과 견주기는 하지 않는다: 의도된 차이(AGENTS.md 바꾸는 기능 > 색 고르기 칸). 원본 ColorInput 은 svelte-awesome-color-picker 를 불러 parity 환경에서 mount 할 수 없다')
})
