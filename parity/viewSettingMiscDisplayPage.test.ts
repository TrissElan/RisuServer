// 화면의 원본 교차 확인: 설정의 화면 쪽 틀(DisplaySettings).
// 원본 .svelte 를 parity 의 DOM(happy-dom)에 mount 한 모습과 src/view/Setting/Pages/DisplaySettings 가 같은 상태로 만든 HTML 을 견준다.
// DisplaySettings 가 SettingRenderer 로 그리는 항목 가운데 사용자 정의 항목(색 구성 고르기 등 여섯 컴포넌트 자리)은 viewSettingMiscDisplay.test.ts 가 따로 견준다.
// 이 파일에서는 그 자리를 양쪽 모두 '[이름]' 표시만 그리는 대역으로 바꾼다(원본은 모듈을, 이쪽은 이름→화면 함수 표의 같은 이름을).
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { registerDisplayPageActions } from '../src/app/actions/Setting/Pages/Display'
import { registerAccordionActions } from '../src/app/actions/UI/AccordionActions'
import { registerUiGuiActions } from '../src/app/actions/UI/GUI'
import { createSettingCatalogs } from '../src/app/setting/catalog'
import type { SettingEnv } from '../src/app/setting/env'
import { languageFor } from '../src/shared/lang'
import { Html } from '../src/view/core'
import { customComponents } from '../src/view/Setting/customComponents'
import { DisplaySettings } from '../src/view/Setting/Pages/DisplaySettings'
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
// 이름→화면 함수 표의 이름(원본 표의 이름과 다른 것만 짝을 적는다: 원본 파일 CustomSidebarConfigButton ↔ 표의 이름 CustomSidebarConfig)
const TABLE_NAME: Record<string, string> = { CustomSidebarConfigButton: 'CustomSidebarConfig' }

let mounted: MountedOriginal | null = null
const saved: Record<string, unknown> = {}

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
  await loadOriginalComponent('lib/Setting/Pages/DisplaySettings.svelte')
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
const sortMineClasses = (htmlText: string) => htmlText.replace(/ class="([^"]*)"/g, (_m, c: string) => ` class="${c.split(/\s+/).filter((x) => x !== '').sort().join(' ')}"`)

async function setup(dbOver: Record<string, unknown>) {
  const Original = await loadOriginalComponent('lib/Setting/Pages/DisplaySettings.svelte')
  const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [], ...dbOver })
  mounted = await mountOriginal(Original, {})
  const t = await createProjectView({ db: plain(db), now: NOW })
  const press = createProjectPress(t)
  registerUiGuiActions(press.registry, { logger: t.logger })
  registerAccordionActions(press.registry, { logger: t.logger })
  registerDisplayPageActions(press.registry, {
    logger: t.logger,
    getDatabase: () => t.db as never,
    getLanguage: () => languageFor('en'),
    getEnv: () => ({}) as SettingEnv,
    catalogs: createSettingCatalogs(),
    assets: { saveAsset: async () => 'assets/x.png' },
    applyColorScheme: () => {},
    notificationPermission: { query: async () => 'denied', request: async () => 'denied' },
  })
  const original = mounted
  return {
    async check() {
      sortOriginalClasses(original.host)
      expect(formatDiffs(diffMounted(original.host, sortMineClasses((await DisplaySettings({}, t.ctx)).html)))).toBe('')
    },
    async pressBoth(target: PressTarget) {
      pressOriginal(original, target)
      await original.settle()
      await pressProject(press, (await DisplaySettings({}, t.ctx)).html, target)
    },
  }
}

const textButton = (text: string) => (el: Element) => el.tagName === 'BUTTON' && (el.textContent ?? '').trim() === text

describe('DisplaySettings', () => {
  it('처음(useLegacyGUI 꺼짐)은 단추 줄과 테마 목록', async () => {
    const p = await setup({ useLegacyGUI: false })
    await p.check()
  })
  it('useLegacyGUI 가 켜지면 단추 줄 없이 목록 셋을 모두 그린다', async () => {
    const p = await setup({ useLegacyGUI: true })
    await p.check()
  })
  it('단추를 누르면 그 목록으로 바뀐다', async () => {
    const p = await setup({ useLegacyGUI: false })
    await p.pressBoth(textButton('Size and Speed'))
    await p.check()
    await p.pressBoth(textButton('Others'))
    await p.check()
    await p.pressBoth(textButton('Theme'))
    await p.check()
  })
  it('조건이 바뀌는 DB(테마 waifu, 글꼴 custom 등)도 같다', async () => {
    const p = await setup({ useLegacyGUI: true, theme: 'waifu', font: 'custom', textTheme: 'custom', colorSchemeName: 'custom', showMemoryLimit: true, customQuotes: true, useExperimental: true })
    await p.check()
  })
})
