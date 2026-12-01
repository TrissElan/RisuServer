// 화면의 원본 교차 확인: SettingRenderer(reference/src/lib/Setting/SettingRenderer.svelte).
// 원본의 실제 항목 데이터(reference/src/ts/setting)를 파일마다 양쪽에서 그려 견준다. 이쪽은 같은 데이터(src/app/setting)와 src/view/Setting/SettingRenderer 이다.
// - 조건(condition)이 항목을 보이고 숨기므로 DB 를 여러 모습으로 바꿔 가며 견준다(기본 / 실험·권장하지 않음 등 켠 것 / 번역기 종류 / 접는 칸 등).
// - 봇 매개변수 쪽(allBasicParameterItems)은 원본 모델 목록의 (매개변수, 플래그) 조합마다 한 모델씩 골라 그 모델로 견준다(모델 정보가 조건과 선택지를 정한다).
// - type: 'custom' 항목은 견주기에서 뺀다. 그 항목이 가리키는 쪽 컴포넌트(SeparateParametersSection 등)가 아직 src/view 로 옮겨지지 않아 이쪽은 notMoved 이다
//   (SettingCustom 의 견주기는 viewSettingWrapBasic.test.ts). 뺀 항목 수는 시험이 센다.
// - 원본의 쪽 컴포넌트는 '[이름]' 표시만 그리는 대역으로 바꾼다(이 시험이 보지 않는 자식이다).
// - 제외하는 기능(AGENTS.md 제외하는 기능 > 브라우저 안에서 모델을 실행하는 기능): 번역기 선택지 Firefox(bergamot)와 그 HTML 번역 체크 칸(lang.bergamotHtml)은 이쪽에 없다.
//   견주기 전에 원본 DOM 에서 그 option 과 체크 칸 블록을 지운다(dropBergamot). 원본 컴포넌트와 항목 데이터는 그대로 mount 한다.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { createSettingCatalog } from '../src/app/setting/catalog'
import type { SettingItem } from '../src/app/setting/types'
import { languageFor } from '../src/shared/lang'
import { NotMovedError } from '../src/view/core'
import { SettingRenderer } from '../src/view/Setting/SettingRenderer'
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

// happy-dom 의 <select> 보정(viewSettingWrapBasic.test.ts 와 같은 이유)
const selectProto = (window as unknown as { HTMLSelectElement: { prototype: { querySelector: (selector: string) => Element | null, options: ArrayLike<Element>, selectedIndex: number } } }).HTMLSelectElement.prototype
const realQuerySelector = selectProto.querySelector

let mounted: MountedOriginal | null = null
let Original: unknown
let lists: Record<string, any[]>
let langState: { changed: boolean }
let originalModels: any[]
let originalLLMFlags: Record<string, number>
const mine = createSettingCatalog(languageFor('en'))

beforeAll(async () => {
  selectProto.querySelector = function (this: typeof selectProto, selector: string) {
    return selector === ':checked' ? (this.options[this.selectedIndex] ?? null) : realQuerySelector.call(this, selector)
  }
  for (const [name, path] of CUSTOM_PAGES) {
    vi.doMock(path, () => stubComponent(name))
  }
  const acc = await import('src/ts/setting/accessibilitySettingsData')
  const adv = await import('src/ts/setting/advancedSettingsData')
  const bot = await import('src/ts/setting/botSettingsParamsData')
  const chat = await import('src/ts/setting/chatFormatSettingsData')
  const display = await import('src/ts/setting/displaySettingsData.svelte')
  const lang = await import('src/ts/setting/languageSettingsData.svelte')
  const modelList = await import('src/ts/model/modellist')
  const modelTypes = await import('src/ts/model/types')
  langState = lang.langState
  originalModels = modelList.LLMModels
  originalLLMFlags = modelTypes.LLMFlags as unknown as Record<string, number>
  lists = {
    accessibilitySettingsItems: acc.accessibilitySettingsItems,
    advancedSettingsItems: adv.advancedSettingsItems,
    allBasicParameterItems: bot.allBasicParameterItems,
    chatFormatSettingsItems: chat.chatFormatSettingsItems,
    displayThemeSettingsItems: display.displayThemeSettingsItems,
    displaySizeSettingsItems: display.displaySizeSettingsItems,
    displayOtherSettingsItems: display.displayOtherSettingsItems,
    languageSettingsItems: lang.languageSettingsItems,
  }
  Original = await loadOriginalComponent('lib/Setting/SettingRenderer.svelte')
})
afterAll(() => {
  selectProto.querySelector = realQuerySelector
})
afterEach(() => {
  mounted?.destroy()
  mounted = null
  langState.changed = false
})

function sortClasses(root: Element) {
  for (const el of Array.from(root.querySelectorAll('[class]'))) {
    el.setAttribute('class', el.getAttribute('class')!.split(/\s+/).filter((c) => c !== '').sort().join(' '))
  }
}
const normalizeOriginal = (host: Element) => {
  host.querySelectorAll('.segmented-indicator').forEach((el) => el.removeAttribute('style'))
  for (const el of Array.from(host.querySelectorAll('*'))) {
    delete (el as unknown as Record<symbol, unknown>)[RAW_STYLE]
  }
  sortClasses(host)
}
// AGENTS.md 제외하는 기능 > 브라우저 안에서 모델을 실행하는 기능 (Bergamot 선택지)
function dropBergamot(host: Element) {
  host.querySelectorAll('option[value="bergamot"]').forEach((el) => el.remove())
  // translatorType 이 bergamot 일 때만 원본이 그리는 htmlTranslation 체크 칸 블록
  host.querySelectorAll('input[type="checkbox"][alt="HTML Translate"]').forEach((el) => el.closest('div.flex.items-center')?.remove())
}
const sortClassesInHtml = (html: string) => {
  const host = document.createElement('div')
  host.innerHTML = html
  sortClasses(host)
  return host.innerHTML
}

// AGENTS.md 제외하는 기능 > 자동 번역: 이쪽에 없는 자동 번역 두 항목은 원본 목록에서도 뺀다
const AUTO_TRANSLATE_IDS = new Set(['lang.autoTranslate', 'lang.autoTranslateCachedOnly'])
// 원본 목록에서 custom 항목과 자동 번역 두 항목을 뺀 것과, 이쪽의 같은 번호 항목들
function withoutCustom(listName: string): { orig: any[], mine: SettingItem[], removed: number } {
  const orig = lists[listName]
  const mineList = (mine as unknown as Record<string, SettingItem[]>)[listName]
  const keep = orig.filter((i) => i.type !== 'custom' && !AUTO_TRANSLATE_IDS.has(i.id))
  // 이쪽에 없는 항목은 제외하는 기능의 것(lang.bergamotHtml)뿐이다. 원본은 그대로 mount 하고 DOM 에서 지운다(dropBergamot).
  const mineKept = keep.filter((i) => mineList.some((m) => m.id === i.id))
  expect(keep.length - mineKept.length, `${listName}: 이쪽에 없는 항목`).toBe(listName === 'languageSettingsItems' ? 1 : 0)
  return { orig: keep, mine: mineKept.map((i) => mineList.find((m) => m.id === i.id)!), removed: orig.filter((i) => i.type === 'custom').length }
}

async function compare(listName: string, db: Record<string, unknown>, opts: { changed?: boolean, items?: { orig: any[], mine: SettingItem[] } } = {}) {
  const items = opts.items ?? withoutCustom(listName)
  const originalDb = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [], ...db })
  langState.changed = !!opts.changed
  mounted = await mountOriginal(Original, { items: items.orig })
  const t = await createProjectView({ db: JSON.parse(JSON.stringify(originalDb)), now: NOW })
  t.session.stores.langState.changed = !!opts.changed
  dropBergamot(mounted.host)
  normalizeOriginal(mounted.host)
  const mineHtml = sortClassesInHtml((await SettingRenderer({ items: items.mine }, t.ctx)).html)
  return { diff: formatDiffs(diffMounted(mounted.host, mineHtml)), html: mounted.html(), count: mounted.host.children.length }
}

// 조건을 켜는 DB 값 한 묶음
const ALL_ON = {
  showUnrecommended: true, useExperimental: true, autoScrollToNewMessage: true, alwaysScrollToNewMessage: false, localNetworkMode: true, promptInfoInsideChat: true,
  dynamicAssets: true, account: { useSync: true }, theme: 'waifu', colorSchemeName: 'custom', textTheme: 'custom', font: 'custom', showMemoryLimit: true, customQuotes: true,
  translator: 'ko', translatorType: 'google', instructChatTemplate: 'jinja',
}
const PROFILES: [string, Record<string, unknown>][] = [
  ['기본', {}],
  ['조건을 켠 것', ALL_ON],
  ['theme=customHTML', { theme: 'customHTML' }],
  ['theme=custom', { theme: 'custom' }],
  ['자동 스크롤만(alwaysScroll 꺼짐)', { autoScrollToNewMessage: true, alwaysScrollToNewMessage: false }],
  ['자동 스크롤+항상', { autoScrollToNewMessage: true, alwaysScrollToNewMessage: true }],
  ['번역기 deepl', { translator: 'ko', translatorType: 'deepl' }],
  ['번역기 deeplX', { translator: 'ja', translatorType: 'deeplX' }],
  ['번역기 llm', { translator: 'fr', translatorType: 'llm' }],
  ['번역기 bergamot', { translator: 'de', translatorType: 'bergamot' }],
  ['번역기 google, zh-TW', { translator: 'zh-TW', translatorType: 'google' }],
  ['번역기 deepl 인데 zh-TW 가 골라져 있다(선택지가 사라진다)', { translator: 'zh-TW', translatorType: 'deepl' }],
]

describe('SettingRenderer: 항목 데이터 목록마다 원본과 같다', () => {
  for (const listName of ['accessibilitySettingsItems', 'advancedSettingsItems', 'chatFormatSettingsItems', 'displayThemeSettingsItems', 'displaySizeSettingsItems', 'displayOtherSettingsItems', 'languageSettingsItems']) {
    for (const [profile, db] of PROFILES) {
      it(`${listName}: ${profile}`, async () => {
        const r = await compare(listName, db)
        expect(r.diff).toBe('')
        expect(r.html.length).toBeGreaterThan(0)
      })
    }
  }

  it('languageSettingsItems: langState.changed 가 참이면 다시 시작 안내가 나온다', async () => {
    const off = await compare('languageSettingsItems', {}, { changed: false })
    expect(off.diff).toBe('')
    expect(off.html).not.toContain('Close the settings to take effect')
    mounted!.destroy()
    const on = await compare('languageSettingsItems', {}, { changed: true })
    expect(on.diff).toBe('')
    expect(on.html).toContain('Close the settings to take effect')
  })

  it('custom 항목을 뺀 수(목록마다)', () => {
    const removed = Object.fromEntries(Object.keys(lists).map((n) => [n, withoutCustom(n).removed]))
    expect(removed).toEqual({
      accessibilitySettingsItems: 1, advancedSettingsItems: 3, allBasicParameterItems: 0, chatFormatSettingsItems: 0,
      displayThemeSettingsItems: 3, displaySizeSettingsItems: 0, displayOtherSettingsItems: 4, languageSettingsItems: 1,
    })
  })
})

describe('SettingRenderer: 봇 매개변수(allBasicParameterItems)는 모델마다 원본과 같다', () => {
  // 원본 모델 목록에서 (매개변수, 플래그) 조합이 다른 모델을 하나씩 고른다.
  function pickModels(): { id: string, why: string }[] {
    const seen = new Map<string, { id: string, why: string }>()
    for (const m of originalModels) {
      const key = JSON.stringify([[...m.parameters].sort(), [...m.flags].sort()])
      if (!seen.has(key)) {
        seen.set(key, { id: m.id, why: `${m.parameters.join(',')} / flags ${m.flags.join(',')}` })
      }
    }
    return [...seen.values()]
  }
  it('모델 조합 수와 견주기', async () => {
    const picks = pickModels()
    expect(picks.length).toBeGreaterThan(10)
    let thinking = 0
    for (const { id, why } of picks) {
      for (const thinkingType of ['off', 'budget', 'adaptive']) {
        const r = await compare('allBasicParameterItems', { aiModel: id, subModel: id, thinkingType })
        expect(r.diff, `${id} (${why}) thinkingType=${thinkingType}`).toBe('')
        mounted!.destroy()
        mounted = null
        thinking++
      }
    }
    expect(thinking).toBe(picks.length * 3)
    expect(Object.values(originalLLMFlags).length).toBeGreaterThan(5)
  }, 600000)

  it('seed 가 보이는 모델(gpt 로 시작, reverse_proxy, openrouter)과 deepseek 설정', async () => {
    for (const aiModel of ['gpt4', 'reverse_proxy', 'openrouter']) {
      const r = await compare('allBasicParameterItems', { aiModel })
      expect(r.diff, aiModel).toBe('')
      expect(r.html).toContain('Seed')
      mounted!.destroy()
      mounted = null
    }
  })
})

describe('SettingRenderer: 목록의 모양', () => {
  it('모르는 종류(type)는 안내 글을 그린다', async () => {
    const odd = [{ id: 'odd1', type: 'bogus', labelKey: 'x' }, { id: 'odd2', type: 'header', fallbackLabel: 'After', options: { level: 'h2' } }]
    const r = await compare('chatFormatSettingsItems', {}, { items: { orig: odd, mine: odd as unknown as SettingItem[] } })
    expect(r.diff).toBe('')
    expect(r.html).toContain('Unknown setting type: bogus')
  })
  it('빈 목록은 아무것도 그리지 않는다', async () => {
    const r = await compare('chatFormatSettingsItems', {}, { items: { orig: [], mine: [] } })
    expect(r.diff).toBe('')
    expect(r.count).toBe(0)
  })
  it('modelInfo, subModelInfo 를 주면 DB 의 모델 대신 그것으로 조건을 가린다', async () => {
    const params = withoutCustom('allBasicParameterItems')
    const originalDb = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [], aiModel: 'gpt4' })
    const flags = ['claudeThinking', 'claudeAdaptiveThinking']
    const base = { id: 'x', name: 'x', provider: 0, format: 0, tokenizer: 0 }
    const origModel = { ...base, flags: flags.map((n) => originalLLMFlags[n]), parameters: ['temperature', 'top_k'] }
    mounted = await mountOriginal(Original, { items: params.orig, modelInfo: origModel, subModelInfo: origModel })
    const t = await createProjectView({ db: JSON.parse(JSON.stringify(originalDb)), now: NOW })
    const { LLMFlags } = await import('../src/domain/llm')
    const mineModel = { ...base, flags: flags.map((n) => (LLMFlags as unknown as Record<string, number>)[n]), parameters: ['temperature', 'top_k'] }
    dropBergamot(mounted.host)
    normalizeOriginal(mounted.host)
    const mineHtml = sortClassesInHtml((await SettingRenderer({ items: params.mine, modelInfo: mineModel as never, subModelInfo: mineModel as never }, t.ctx)).html)
    expect(formatDiffs(diffMounted(mounted.host, mineHtml))).toBe('')
    expect(mounted.html()).toContain('Top K')
  })
  it('custom 항목은 모두 옮겨진 화면 함수로 이어져 있어 notMoved 를 던지지 않는다', async () => {
    const t = await createProjectView({ db: { language: 'en' } as never, now: NOW })
    const custom = mine.advancedSettingsItems.filter((i) => i.type === 'custom')
    expect(custom.length).toBe(3)
    let error: unknown = null
    try {
      await SettingRenderer({ items: custom }, t.ctx)
    } catch (e) {
      error = e
    }
    expect(error instanceof NotMovedError).toBe(false)
  })
})
