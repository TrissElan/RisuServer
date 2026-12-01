// 화면의 원본 교차 확인: 항목 목록만 그리는 설정 쪽(AccessibilitySettings, LanguageSettings, ChatFormatSettings, AdvancedSettings).
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 한 모습과 src/view/Setting/Pages/ 의 같은 컴포넌트가 같은 DB 로 만든 HTML 을 견준다.
// 이 쪽들이 SettingRenderer 로 그리는 사용자 정의 항목의 자리(번역 프리셋, 고급 설정의 단추들 등)는 viewSettingMiscAdvanced.test.ts 가 따로 견준다.
// 이 파일에서는 그 자리를 양쪽 모두 '[이름]' 표시만 그리는 대역으로 바꾼다(원본은 모듈을, 이쪽은 이름→화면 함수 표의 같은 이름을).
// 제외하는 기능(AGENTS.md 제외하는 기능 > 브라우저 안에서 모델을 실행하는 기능): 번역기 선택지 Firefox(bergamot)와 그 HTML 번역 체크 칸은 이쪽에 없다.
// 견주기 전에 원본 DOM 에서 그 option 과 체크 칸 블록을 지운다(dropBergamot). 원본 컴포넌트는 그대로 mount 한다.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { Html } from '../src/view/core'
import { customComponents } from '../src/view/Setting/customComponents'
import { AccessibilitySettings } from '../src/view/Setting/Pages/AccessibilitySettings'
import { AdvancedSettings } from '../src/view/Setting/Pages/AdvancedSettings'
import { ChatFormatSettings } from '../src/view/Setting/Pages/ChatFormatSettings'
import { LanguageSettings } from '../src/view/Setting/Pages/LanguageSettings'
import { prepareOriginalDb } from './helpers/originalDb'
import { RAW_STYLE, diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalComponent, mountOriginal, stubComponent } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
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
// 원본 파일 이름과 이름→화면 함수 표의 이름이 다른 것만 적는다
const TABLE_NAME: Record<string, string> = { CustomSidebarConfigButton: 'CustomSidebarConfig' }

let mounted: MountedOriginal | null = null
const saved: Record<string, unknown> = {}
let langState: { changed: boolean }

const selectProto = (window as unknown as { HTMLSelectElement: { prototype: { querySelector: (selector: string) => Element | null, options: ArrayLike<Element>, selectedIndex: number } } }).HTMLSelectElement.prototype
const realQuerySelector = selectProto.querySelector

beforeAll(async () => {
  selectProto.querySelector = function (this: typeof selectProto, selector: string) {
    return selector === ':checked' ? (this.options[this.selectedIndex] ?? null) : realQuerySelector.call(this, selector)
  }
  for (const [name, path] of CUSTOM_PAGES) {
    vi.doMock(path, () => stubComponent(name))
    const key = TABLE_NAME[name] ?? name
    saved[key] = (customComponents as Record<string, unknown>)[key]
    ;(customComponents as Record<string, unknown>)[key] = async () => new Html(`<i data-parity-stub="${name}">[${name}]</i>`)
  }
  langState = (await import('src/ts/setting/languageSettingsData.svelte')).langState
})
afterAll(() => {
  selectProto.querySelector = realQuerySelector
  for (const [key, fn] of Object.entries(saved)) {
    ;(customComponents as Record<string, unknown>)[key] = fn
  }
})
afterEach(() => {
  mounted?.destroy()
  mounted = null
  langState.changed = false
})

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v ?? null))

function sortOriginalClasses(host: Element): void {
  for (const el of Array.from(host.querySelectorAll('[class]'))) {
    const value = el.getAttribute('class') ?? ''
    el.setAttribute('class', value.split(/\s+/).filter((c) => c !== '').sort().join(' '))
  }
  host.querySelectorAll('.segmented-indicator').forEach((el) => el.removeAttribute('style'))
  for (const el of Array.from(host.querySelectorAll('*'))) {
    delete (el as unknown as Record<symbol, unknown>)[RAW_STYLE]
  }
}
// AGENTS.md 제외하는 기능 > 브라우저 안에서 모델을 실행하는 기능 (Bergamot 선택지)
function dropBergamot(host: Element): void {
  host.querySelectorAll('option[value="bergamot"]').forEach((el) => el.remove())
  // translatorType 이 bergamot 일 때만 원본이 그리는 htmlTranslation 체크 칸 블록
  host.querySelectorAll('input[type="checkbox"][alt="HTML Translate"]').forEach((el) => el.closest('div.flex.items-center')?.remove())
}
// AGENTS.md 제외하는 기능 > 자동 번역: 원본 페이지는 자동 번역 두 체크 칸(번역기가 있을 때)을 그리고 이쪽은 그리지 않는다. 원본 DOM 에서 그 두 칸을 지운다.
// 체크 칸의 label 은 aria-labelledby 가 "<항목 글> abled|disabled" 이다(SettingCheck.svelte, CheckInput.svelte).
function dropAutoTranslate(host: Element): void {
  for (const name of ['Auto Translation', 'Auto-translate Cached Messages Only']) {
    host.querySelectorAll('label[aria-labelledby]').forEach((el) => {
      if ((el.getAttribute('aria-labelledby') ?? '').startsWith(`${name} `)) {
        el.closest('div.flex.items-center')?.remove()
      }
    })
  }
}
const sortMineClasses = (htmlText: string) => htmlText.replace(/ class="([^"]*)"/g, (_m, c: string) => ` class="${c.split(/\s+/).filter((x) => x !== '').sort().join(' ')}"`)

async function compare(file: string, Mine: (props: Record<string, never>, ctx: any) => Promise<Html>, dbOver: Record<string, unknown>, changed = false) {
  const Original = await loadOriginalComponent(file)
  const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [], ...dbOver })
  langState.changed = changed
  mounted = await mountOriginal(Original, {})
  const t = await createProjectView({ db: plain(db), now: NOW })
  t.session.stores.langState.changed = changed
  dropBergamot(mounted.host)
  dropAutoTranslate(mounted.host)
  sortOriginalClasses(mounted.host)
  expect(formatDiffs(diffMounted(mounted.host, sortMineClasses((await Mine({}, t.ctx)).html)))).toBe('')
  expect(mounted.host.children.length).toBeGreaterThan(0)
}

// 조건을 켜는 DB 값 한 묶음
const ALL_ON = {
  showUnrecommended: true, useExperimental: true, autoScrollToNewMessage: true, alwaysScrollToNewMessage: false, localNetworkMode: true, promptInfoInsideChat: true,
  dynamicAssets: true, account: { useSync: true }, theme: 'waifu', colorSchemeName: 'custom', textTheme: 'custom', font: 'custom', showMemoryLimit: true, customQuotes: true,
  translator: 'ko', translatorType: 'google', instructChatTemplate: 'jinja', aiModel: 'horde:::x',
}

describe('AccessibilitySettings', () => {
  const F = 'lib/Setting/Pages/AccessibilitySettings.svelte'
  it('기본', async () => { await compare(F, AccessibilitySettings, {}) })
  it('조건을 켠 것', async () => { await compare(F, AccessibilitySettings, ALL_ON) })
})

describe('LanguageSettings', () => {
  const F = 'lib/Setting/Pages/LanguageSettings.svelte'
  it('기본', async () => { await compare(F, LanguageSettings, {}) })
  it('번역기 deepl', async () => { await compare(F, LanguageSettings, { translator: 'ko', translatorType: 'deepl' }) })
  it('번역기 llm', async () => { await compare(F, LanguageSettings, { translator: 'ko', translatorType: 'llm' }) })
  it('번역기 bergamot(옛 세이브): 원본의 Firefox 선택지와 HTML 번역 체크 칸을 뺀 모습이 같다', async () => { await compare(F, LanguageSettings, { translator: 'ko', translatorType: 'bergamot' }) })
  it('언어를 바꿔 langState 가 켜진 것', async () => { await compare(F, LanguageSettings, { translator: 'ko' }, true) })
})

describe('ChatFormatSettings', () => {
  const F = 'lib/Setting/Pages/ChatFormatSettings.svelte'
  it('기본', async () => { await compare(F, ChatFormatSettings, {}) })
  it('조건을 켠 것', async () => { await compare(F, ChatFormatSettings, ALL_ON) })
})

describe('AdvancedSettings', () => {
  const F = 'lib/Setting/Pages/AdvancedSettings.svelte'
  it('기본', async () => { await compare(F, AdvancedSettings, {}) })
  it('조건을 켠 것', async () => { await compare(F, AdvancedSettings, ALL_ON) })
  it('실험·권장하지 않음만 켠 것', async () => { await compare(F, AdvancedSettings, { showUnrecommended: true, useExperimental: true }) })
})
