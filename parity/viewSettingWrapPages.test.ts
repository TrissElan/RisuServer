// 화면의 원본 교차 확인: Settings(reference/src/lib/Setting/Settings.svelte)를 번호표의 쪽까지 이어서 견준다.
// viewSettingWrapSettings.test.ts 는 쪽을 '[이름]' 대역으로 바꿔 틀만 견준다. 여기서는 원본 쪽 컴포넌트를 그대로 mount 하고, 이쪽도 번호표(createSettingsPages)의 진짜 쪽을 그린다.
// 아직 src/view 로 옮겨지지 않은 자식(RegexList, DropList, AllSeperateParameters, LoreBookSetting, LoreBookList, TriggerList, PluginDefinedIcon)만 양쪽 모두 '[이름]' 표시만 그리는 대역으로 바꾼다.
// 견주는 것: 메뉴 번호마다의 모습(-1 과 17개 번호, 창 너비 두 가지), BotSettings 의 탭, 템플릿이 있는 PromptSettings(13)와 BotSettings 안쪽 PromptSettings, 로어북 목록 창(8번 쪽의 단추와 닫기)
// 견주기에서 맞춘 것(M2~M6 의 교차 확인이 이미 정한 것과 같다)
//  - class 속성 안의 순서는 화면에 영향이 없다. 양쪽을 정렬해 견준다.
//  - 원본 SegmentedControl 의 밝은 칸 style 은 브라우저 레이아웃 값이라 서버가 낼 수 없다(src/view/UI/GUI/SegmentedControl.ts 머리 주석). 견주기 전에 지운다.
// 쪽 안쪽을 어디까지 견주는지는 쪽마다의 교차 확인(parity/viewSetting*.test.ts)이 정한 범위를 따른다. 여기서 새로 넓히지 않는다.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerSettingActions } from '../src/app/actions/Setting'
import { languageFor } from '../src/shared/lang'
import type { SettingActionDeps } from '../src/app/actions/Setting'
import { html } from '../src/view/core'
import { createSettingsPages } from '../src/view/Setting/settingsPages'
import type { SettingsPageChildren } from '../src/view/Setting/settingsPages'
import { Settings } from '../src/view/Setting/Settings'
import { prepareOriginalDb } from './helpers/originalDb'
import { RAW_STYLE, canonicalize, canonicalizeElement, diffCanonical, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal, stubComponent } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000
const en = languageFor('en')
const INDEXES = [-1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]

// 원본 쪽 대역(경로는 원본 import 줄에서 가져온 것)
const UNMOVED = [
  ['RegexList', 'src/lib/SideBars/Scripts/RegexList.svelte'],
  ['DropList', 'src/lib/SideBars/DropList.svelte'],
  ['AllSeperateParameters', 'src/lib/Others/AllSeperateParameters.svelte'],
  ['LoreBookSetting', 'src/lib/SideBars/LoreBook/LoreBookSetting.svelte'],
  ['LoreBookList', 'src/lib/SideBars/LoreBook/LoreBookList.svelte'],
  ['TriggerList', 'src/lib/SideBars/Scripts/TriggerList.svelte'],
  ['PluginDefinedIcon', 'src/lib/Others/PluginDefinedIcon.svelte'],
] as const

const stubHtml = (name: string) => async () => html`<i data-parity-stub="${name}">[${name}]</i>`
const children: SettingsPageChildren = {
  regexList: stubHtml('RegexList'),
  dropList: stubHtml('DropList'),
  allSeparateParameters: stubHtml('AllSeperateParameters'),
  loreBookSetting: stubHtml('LoreBookSetting'),
  moduleLists: { loreBookList: stubHtml('LoreBookList'), regexList: stubHtml('RegexList'), triggerList: stubHtml('TriggerList') },
}
const pluginIcon = stubHtml('PluginDefinedIcon')

// happy-dom 의 <select> 는 querySelector(':checked') 가 고른 option 을 찾지 못한다(viewSettingWrapBasic.test.ts 와 같은 보정. 브라우저 환경의 결함 보정이고 원본 코드는 그대로이다).
const selectProto = (window as unknown as { HTMLSelectElement: { prototype: { querySelector: (selector: string) => Element | null, options: ArrayLike<Element>, selectedIndex: number } } }).HTMLSelectElement.prototype
const realQuerySelector = selectProto.querySelector

type Viewport = { happyDOM: { setViewport: (v: { width: number, height: number }) => void } }
const setViewport = (width: number) => (window as unknown as Viewport).happyDOM.setViewport({ width, height: 768 })

let Original: unknown
let originalStores: any
let originalLite: any
let mounted: MountedOriginal | null = null

beforeAll(async () => {
  selectProto.querySelector = function (this: typeof selectProto, selector: string) {
    if (selector === ':checked') {
      return this.options[this.selectedIndex] ?? null
    }
    return realQuerySelector.call(this, selector)
  }
  // 설치되지 않은 끌기 라이브러리 sortablejs(바깥 세계)는 아무것도 하지 않는 대역으로 바꾼다(원본 PersonaSettings onMount 의 Sortable.create 가 돌도록).
  vi.doMock('sortablejs/modular/sortable.core.esm.js', () => ({ default: { create: () => ({ destroy: () => {} }) } }))
  // 바깥 세계(네트워크)는 404 를 돌려주는 가짜로 바꾼다.
  vi.stubGlobal('fetch', async (u: unknown) => (String(u).includes('risuai.xyz') ? new Response('[]') : new Response('not found', { status: 404 })))
  for (const [name, path] of UNMOVED) {
    vi.doMock(path, () => stubComponent(name))
  }
  Original = await loadOriginalComponent('lib/Setting/Settings.svelte')
  originalStores = await import('src/ts/stores.svelte')
  originalLite = await import('src/ts/lite')
})

afterEach(() => {
  mounted?.destroy()
  mounted = null
  originalStores.SettingsMenuIndex.set(-1)
  originalStores.MobileGUI.set(false)
  originalLite.isLite.set(false)
  setViewport(1024)
})
afterAll(() => {
  vi.unstubAllGlobals()
  selectProto.querySelector = realQuerySelector
  setViewport(1024)
})

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null))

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

// 원본과 다르게 가는 자리. 비교에서 원본 쪽의 그 자리만 뺀다(canonicalize 의 skip).
//  - Google Drive 백업의 두 단추(UserSettings, FilesSettings): 제외하는 기능 > Google Drive 백업
//  - 왼쪽 메뉴의 후원자 단추(번호 77): 제외하는 기능 > 후원자 목록
//  - OtherBotSettings 의 기억 방식 select 의 SupaMemory, HypaMemory V2, Hanurai 선택지: 제외하는 기능 > HypaV3를 뺀 기억 방식
//  - OtherBotSettings 의 임베딩 모델 select: 바꾸는 기능 > 임베딩 모델
const EXCLUDED_MEMORY = ['supaMemory', 'hypaV2', 'hanuraiMemory']
const skipOriginalOnly = (el: Element) => {
  if (el.tagName === 'OPTION') {
    return el.parentElement?.tagName === 'SELECT' && EXCLUDED_MEMORY.includes((el as HTMLOptionElement).value)
  }
  if (el.tagName === 'SELECT') {
    return Array.from((el as HTMLSelectElement).options).some((o) => o.value === 'MiniLM')
  }
  return false
}

interface Setup {
  width?: number
  index?: number
  db?: Record<string, unknown>
  // 이쪽의 BotSettings 탭(원본은 지역 상태 submenu 를 단추로 바꾼다)
  open?: boolean
}

async function setup(s: Setup = {}) {
  const width = s.width ?? 1280
  setViewport(width)
  originalStores.SettingsMenuIndex.set(s.index ?? -1)
  originalStores.MobileGUI.set(false)
  originalLite.isLite.set(false)
  const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, promptTemplate: [], hypaModel: 'custom', hideAllImages: true, ...s.db })
  mounted = await mountOriginal(Original, {})
  // 원본의 {#await} 가 끝날 때까지 기다린다(후원자 목록, 모델 목록)
  for (let i = 0; i < 5; i++) {
    await mounted.settle()
  }
  const t = await createProjectView({ db: plain(db), now: NOW, client: { screenWidth: width, screenHeight: 768, language: 'en', timeZone: 'UTC' } })
  const stores = t.session.stores
  stores.SettingsMenuIndex.set(s.index ?? -1)
  stores.MobileGUI.set(false)
  stores.isLite.set(false)
  const press = createProjectPress(t)
  const setting = registerSettingActions(press.registry, unusedDeps(t))
  // 원본 Settings.svelte 28-30행(처음 열릴 때 번호를 정한다)은 이쪽에서 효과가 한다.
  setting.attachEffects(t.session)
  stores.settingsOpen.set(true)
  // PersonaSettings 만 목록 칸에 draggable="true" 를 단다(원본은 sortablejs 가 누르는 순간 붙였다 떼는 속성). 개별 교차 확인과 같게 견주기 전에 뗀다.
  const render = async () => (await Settings({ pages: createSettingsPages(children), pluginIcon }, t.ctx)).html.replace(/(<button data-risu-idx="[0-9]+"[^>]*?) draggable="true"/g, '$1')
  const original = mounted
  const diff = async () => {
    original.host.querySelectorAll('.segmented-indicator').forEach((el) => el.removeAttribute('style'))
    for (const el of Array.from(original.host.querySelectorAll('*'))) {
      delete (el as unknown as Record<symbol, unknown>)[RAW_STYLE]
    }
    sortClasses(original.host)
    // 제외하는 기능의 자리를 원본 쪽에서만 뺀다(AGENTS.md 원본과 다르게 가는 것)
    for (const b of Array.from(original.host.querySelectorAll('button'))) {
      const text = (b.textContent ?? '').trim()
      // 후원자 메뉴 단추(번호 77)는 이쪽에 없다: 제외하는 기능 > 후원자 목록
      if (text === en.savebackup || text === en.loadbackup || text.replace(/\s+/g, ' ') === en.supporterThanks) {
        b.remove()
      }
    }
    return formatDiffs(diffCanonical(canonicalizeElement(original.host, { skip: skipOriginalOnly }), canonicalize(sortClassesInHtml(await render()))))
  }
  return {
    t, press, stores, db, render, original, diff,
    async pressBoth(target: PressTarget, o: { nth?: number } = {}) {
      pressOriginal(original, target, { nth: o.nth })
      await original.settle()
      await pressProject(press, await render(), target, { nth: o.nth })
    },
  }
}

// 등록 함수는 한 번에 모두 등록하는지를 이 시험에서도 쓴다. 이 시험이 누르는 것은 Settings 와 로어북 목록 창의 동작뿐이라 나머지 바깥 일은 부르지 않는다.
function unusedDeps(t: Awaited<ReturnType<typeof createProjectView>>): SettingActionDeps {
  const unused = (): never => { throw new Error('이 시험에서는 부르지 않는 바깥 일이다') }
  return {
    logger: t.logger,
    getDatabase: () => t.db,
    getLanguage: unused,
    getModelInfo: t.services.getModelInfo,
    getEnv: unused,
    clock: { now: () => NOW },
    ids: { uuid: unused },
    assets: { saveAsset: unused, readImage: unused } as never,
    image: { encodeJpeg: unused, reencodeImage: unused, solidColorPng: unused } as never,
    sleep: unused,
    remote: { openrouter: {}, nanoGPT: {}, ollama: {} } as never,
    getHttp: unused,
    getTokenCounters: unused,
    presetTemplate: {} as never,
    backup: { localBackupDeps: unused, openBackupSink: unused, pickBackupSource: unused, loadInternalBackup: unused, cleanColdStorage: unused },
    browser: { applyColorScheme: unused, notificationPermission: { query: unused, request: unused } },
    getFetchLogs: unused,
    protocolOf: unused,
    module: { cardImport: unused, cardExport: unused, importMcpModule: unused },
    plugins: { importPluginFile: unused, checkPluginUpdate: unused, updatePlugin: unused, loadPlugins: unused, hotReloadPluginFiles: unused } as never,
  }
}

describe('Settings + 쪽: 메뉴 번호마다 원본과 같다(너비 1280)', () => {
  for (const index of INDEXES) {
    it(`번호 ${index}`, async () => {
      const p = await setup({ index })
      expect(await p.diff()).toBe('')
    })
  }
})

describe('Settings + 쪽: 좁은 창(너비 600)', () => {
  for (const index of [-1, 1, 3, 12, 14]) {
    it(`번호 ${index}`, async () => {
      const p = await setup({ index, width: 600 })
      expect(await p.diff()).toBe('')
    })
  }
})

describe('Settings + 쪽: BotSettings 안쪽', () => {
  const tabButton = (label: string) => (el: Element) => el.tagName === 'BUTTON' && el.className.includes('flex-1') && (el.textContent ?? '').trim() === label
  for (const promptTemplate of [undefined, []] as const) {
    it(`프롬프트 템플릿 ${promptTemplate ? '있음' : '없음'}: 탭을 눌러 옮길 때마다 원본과 같다`, async () => {
      const p = await setup({ index: 1, db: { promptTemplate } })
      expect(await p.diff()).toBe('')
      for (const label of ['Parameters', 'Prompt', 'Others', 'Model']) {
        await p.pressBoth(tabButton(label))
        expect(await p.diff(), label).toBe('')
      }
    })
  }
})

describe('Settings + 쪽: 로어북 목록 창(8번 쪽)', () => {
  it('쪽의 단추로 창을 열면 원본과 같은 창이 나온다', async () => {
    const p = await setup({ index: 8 })
    expect(await p.diff()).toBe('')
    const open = (el: Element) => el.tagName === 'BUTTON' && el.className.includes('bg-selected') && el.className.includes('drop-shadow-lg')
    await p.pressBoth(open)
    expect(p.original.html()).toContain('rounded-md flex flex-col max-w-3xl')
    expect(await p.diff()).toBe('')
  })
  it('창의 닫기 단추', async () => {
    const p = await setup({ index: 8 })
    const open = (el: Element) => el.tagName === 'BUTTON' && el.className.includes('bg-selected') && el.className.includes('drop-shadow-lg')
    await p.pressBoth(open)
    await p.pressBoth((el) => el.tagName === 'BUTTON' && el.className.includes('mr-2 cursor-pointer items-center'))
    expect(p.original.html()).not.toContain('rounded-md flex flex-col max-w-3xl')
    expect(p.stores.SettingsMenuIndex.get()).toBe(8)
    expect(await p.diff()).toBe('')
  })
})

describe('Settings + 쪽: 왼쪽 메뉴를 눌러 쪽을 옮긴다', () => {
  it('번호 1 → 12 → 3 → 14', async () => {
    const p = await setup({ index: 1 })
    for (const [label, expected] of [['Persona', 12], ['Display & Audio', 3], ['Modules', 14]] as const) {
      const target = (el: Element) => el.tagName === 'BUTTON' && el.className.includes('hover:text-textcolor') && ((el.textContent ?? '').trim().replace(/\s+/g, ' ') === label)
      await p.pressBoth(target)
      expect(p.stores.SettingsMenuIndex.get(), label).toBe(expected)
      expect(await p.diff(), label).toBe('')
    }
  })
  it('쪽의 goPromptTemplate 단추(번호 1 → 13)와 PromptSettings 의 뒤로 가기(13 → 1)', async () => {
    const p = await setup({ index: 1, db: { promptTemplate: [], useLegacyGUI: true } })
    expect(await p.diff()).toBe('')
    await p.pressBoth((el) => el.tagName === 'BUTTON' && el.className.includes('bg-darkbutton') && (el.textContent ?? '').trim() === 'Prompt Template')
    expect(p.stores.SettingsMenuIndex.get()).toBe(13)
    expect(await p.diff()).toBe('')
    await p.pressBoth((el) => el.tagName === 'BUTTON' && el.className.includes('hover:text-textcolor') && el.parentElement?.tagName === 'H2')
    expect(p.stores.SettingsMenuIndex.get()).toBe(1)
    expect(await p.diff()).toBe('')
  })
})
