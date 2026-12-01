// 화면의 원본 교차 확인: Settings(reference/src/lib/Setting/Settings.svelte, 설정 창의 틀).
// 원본의 자식 컴포넌트(각 쪽, 플러그인 메뉴 아이콘, Lorepreset)는 '[이름]' 표시만 그리는 대역으로 바꿔 틀만 견준다(helpers/viewOriginal.ts 의 loadOriginalWithStubChildren).
// 이쪽도 같은 자리에 같은 표시를 그리는 대역을 props(pages, pluginIcon, lorePreset)로 끼운다(진짜 쪽 컴포넌트는 다른 작업자가 옮긴다).
// 견주는 것: 메뉴 번호마다의 틀(창 너비 × 모바일 GUI × 가벼운 판 × 번호), 단추를 눌러 바뀐 스토어와 모습, 플러그인 메뉴, easyPanel, 대역이 받은 콜백(goPromptTemplate, onGoBack, openLoreList)
// 원본 28-30행(처음 열릴 때 번호를 1 로 정하는 코드)은 이쪽에서 효과(attachSettingsEffects)가 한다.
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { SETTINGS_ACTION, attachSettingsEffects, registerSettingsActions } from '../src/app/actions/Setting/SettingsActions'
import { languageFor } from '../src/shared/lang'
import { html } from '../src/view/core'

import { Settings } from '../src/view/Setting/Settings'
import type { SettingsPage } from '../src/view/Setting/settingsPages'
import { prepareOriginalDb } from './helpers/originalDb'
import { diffMounted, formatDiffs } from './helpers/viewCompare'
import { loadOriginalWithStubChildren, mountOriginal } from './helpers/viewOriginal'
import type { MountedOriginal } from './helpers/viewOriginal'
import { createProjectPress, pressOriginal, pressProject } from './helpers/viewPress'
import type { PressTarget } from './helpers/viewPress'
import { createProjectView } from './helpers/viewProject'

const NOW = 1_700_000_000_000

const PAGE_NAMES: Record<number, string> = {
  0: 'UserSettings', 1: 'BotSettings', 2: 'OtherBotSettings', 3: 'DisplaySettings', 4: 'PluginSettings', 5: 'FilesSettings', 6: 'AdvancedSettings', 7: 'Communities',
  8: 'GlobalLoreBookSettings', 9: 'GlobalRegex', 10: 'LanguageSettings', 11: 'AccessibilitySettings', 12: 'PersonaSettings', 13: 'PromptSettings', 14: 'ModuleSettings',
  15: 'HotkeySettings',
}
const INDEXES = [-1, ...Object.keys(PAGE_NAMES).map(Number)]

const stubHtml = (name: string) => html`<i data-parity-stub="${name}">[${name}]</i>`
const stubPages = Object.fromEntries(Object.entries(PAGE_NAMES).map(([index, name]) => [index, (async () => stubHtml(name)) as SettingsPage]))
const pluginIcon = async () => stubHtml('PluginDefinedIcon')
const lorePreset = async () => stubHtml('Lorepreset')

let Original: unknown
let originalStores: any
let originalLite: any
let mounted: MountedOriginal | null = null

beforeAll(async () => {
  Original = (await loadOriginalWithStubChildren('lib/Setting/Settings.svelte')).component
  originalStores = await import('src/ts/stores.svelte')
  originalLite = await import('src/ts/lite')
})

afterEach(() => {
  mounted?.destroy()
  mounted = null
  originalStores.SettingsMenuIndex.set(-1)
  originalStores.MobileGUI.set(false)
  originalStores.additionalSettingsMenu.splice(0, originalStores.additionalSettingsMenu.length)
  originalStores.easyPanelStore.open = false
  originalLite.isLite.set(false)
  ;(window as unknown as { happyDOM: { setViewport: (v: { width: number, height: number }) => void } }).happyDOM.setViewport({ width: 1024, height: 768 })
})
afterAll(() => {
  ;(window as unknown as { happyDOM: { setViewport: (v: { width: number, height: number }) => void } }).happyDOM.setViewport({ width: 1024, height: 768 })
})

interface Setup {
  width?: number
  mobile?: boolean
  lite?: boolean
  index?: number
  // 원본 쪽에 넣는 번호. 주지 않으면 index 와 같다(이쪽에 없는 번호 77 을 원본의 없는 번호로 견줄 때 쓴다).
  originalIndex?: number
  db?: Record<string, unknown>
  menus?: { name: string, id: string, callback: () => unknown, mineCallback?: () => unknown }[]
  // 창이 열릴 때의 효과를 이쪽에서 돌린다(원본은 mount 때 script 가 돈다). 기본은 참. false 이면 효과 없이 그린다.
  open?: boolean
}

async function setup(s: Setup = {}) {
  const width = s.width ?? 1280
  ;(window as unknown as { happyDOM: { setViewport: (v: { width: number, height: number }) => void } }).happyDOM.setViewport({ width, height: 768 })
  originalStores.SettingsMenuIndex.set(s.originalIndex ?? s.index ?? -1)
  originalStores.MobileGUI.set(!!s.mobile)
  originalLite.isLite.set(!!s.lite)
  const db = await prepareOriginalDb({ language: 'en', zoomsize: 100, hotkeys: [], ...s.db })
  for (const menu of s.menus ?? []) {
    originalStores.additionalSettingsMenu.push({ name: menu.name, icon: '<b>i</b>', iconType: 'html', callback: menu.callback, id: menu.id })
  }
  mounted = await mountOriginal(Original, {})
  const t = await createProjectView({ db: JSON.parse(JSON.stringify(db)), now: NOW, client: { screenWidth: width, screenHeight: 768, language: 'en', timeZone: 'UTC' } })
  const stores = t.session.stores
  stores.SettingsMenuIndex.set(s.index ?? -1)
  stores.MobileGUI.set(!!s.mobile)
  stores.isLite.set(!!s.lite)
  const mineCalls: string[] = []
  for (const menu of s.menus ?? []) {
    stores.additionalSettingsMenu.push({ name: menu.name, icon: '<b>i</b>', iconType: 'html', callback: () => { mineCalls.push(menu.id); return (menu.mineCallback ?? menu.callback)() }, id: menu.id })
  }
  if (s.open !== false) {
    attachSettingsEffects(t.session)
    stores.settingsOpen.set(true)
  }
  const press = createProjectPress(t)
  registerSettingsActions(press.registry, { logger: t.logger })
  const render = async () => (await Settings({ pages: stubPages, pluginIcon, lorePreset }, t.ctx)).html
  const original = mounted
  return {
    t, press, stores, db, render, original, mineCalls,
    diff: async () => {
      dropSupporterMenu(original.host)
      return formatDiffs(diffMounted(original.host, await render()))
    },
    async pressBoth(target: PressTarget, o: { nth?: number } = {}) {
      pressOriginal(original, target, { nth: o.nth })
      await original.settle()
      await pressProject(press, await render(), target, { nth: o.nth })
    },
    index: () => ({ original: originalStores.SettingsMenuIndex as unknown, mine: stores.SettingsMenuIndex.get() }),
  }
}

// 원본의 왼쪽 메뉴에서 후원자 단추(번호 77)를 지운다. 이쪽에는 없다(제외하는 기능).
// AGENTS.md 제외하는 기능 > 후원자 목록
function dropSupporterMenu(host: Element) {
  for (const b of Array.from(host.querySelectorAll('button'))) {
    if ((b.textContent ?? '').trim().replace(/\s+/g, ' ') === 'Supporter Thanks') {
      b.remove()
    }
  }
}

const squash = (text: string) => text.replace(/[ \t\n]+/g, "")
const buttonText = (el: Element) => squash(el.textContent ?? "")
const buttonWithText = (text: string) => (el: Element) => el.tagName === 'BUTTON' && buttonText(el) === squash(text)
const L = languageFor('en')
const stubOf = (host: Element, name: string) => host.querySelector(`[data-parity-stub="${name}"]`) as unknown as { __parityProps: Record<string, any> } | null

function originalIndex(): number {
  let value = -2
  originalStores.SettingsMenuIndex.subscribe((v: number) => { value = v })()
  return value
}

describe('Settings: 번호마다 틀이 원본과 같다(너비 1280, 모바일 GUI 아님)', () => {
  for (const index of INDEXES) {
    it(`번호 ${index}`, async () => {
      const p = await setup({ index })
      expect(await p.diff()).toBe('')
      if (index !== -1) {
        expect(mounted!.html()).toContain(`[${PAGE_NAMES[index]}]`)
      }
    })
  }
})

describe('Settings: 너비, 모바일 GUI, 가벼운 판', () => {
  for (const width of [1280, 800, 699, 600]) {
    for (const mobile of [false, true]) {
      for (const lite of [false, true]) {
        for (const index of [-1, 1, 4, 15]) {
          it(`너비 ${width}, 모바일 ${mobile}, 가벼운 판 ${lite}, 번호 ${index}`, async () => {
            const p = await setup({ width, mobile, lite, index })
            expect(await p.diff()).toBe('')
          })
        }
      }
    }
  }
  it('번호 77 은 쪽이 없다: 원본을 없는 번호(99)로 그린 것과 이쪽 77 이 같다(오른쪽 쪽은 빈 div)', async () => {
    // AGENTS.md 제외하는 기능 > 후원자 목록
    for (const width of [1280, 600]) {
      for (const lite of [false, true]) {
        const p = await setup({ width, lite, index: 77, originalIndex: 99 })
        expect(await p.diff(), `너비 ${width}, 가벼운 판 ${lite}`).toBe('')
        expect(mounted!.html()).not.toContain('[ThanksPage]')
        mounted!.destroy()
      }
    }
  })
  it('단축키 쪽(15)은 너비가 768 미만이면 비어 있다', async () => {
    const p = await setup({ width: 750, index: 15 })
    expect(await p.diff()).toBe('')
    expect(mounted!.html()).not.toContain('[HotkeySettings]')
    mounted!.destroy()
    const q = await setup({ width: 800, index: 15 })
    expect(await q.diff()).toBe('')
    expect(mounted!.html()).toContain('[HotkeySettings]')
  })
})

describe('Settings: DB 와 플러그인 메뉴, easyPanel', () => {
  it('enableRisuaiProTools 가 켜지면 easyPanel 단추가 나온다', async () => {
    const p = await setup({ db: { enableRisuaiProTools: true, settingsCloseButtonSize: 30 } })
    expect(await p.diff()).toBe('')
    expect(mounted!.html()).toContain('grad1')
  })
  it('settingsCloseButtonSize 가 닫기 아이콘 크기가 된다', async () => {
    const p = await setup({ index: 1, db: { settingsCloseButtonSize: 40 } })
    expect(await p.diff()).toBe('')
    expect(mounted!.html()).toContain('width="40"')
  })
  it('플러그인 메뉴(가벼운 판이 아닐 때만)', async () => {
    const menus = [{ name: 'Plug <A>', id: 'p1', callback: () => {} }, { name: 'Plug B', id: 'p2', callback: () => {} }]
    const p = await setup({ menus })
    expect(await p.diff()).toBe('')
    mounted!.destroy()
    const q = await setup({ menus, lite: true })
    expect(await q.diff()).toBe('')
    expect(mounted!.html()).not.toContain('Plug B')
  })
  it('가벼운 판이면 플러그인 메뉴가 있어도 단추가 없다(원본과 같다)', async () => {
    const menus = [{ name: 'Plug <A>', id: 'p1', callback: () => {} }]
    for (const index of [-1, 1]) {
      const p = await setup({ menus, lite: true, index })
      expect(await p.diff(), String(index)).toBe('')
      expect(mounted!.html()).not.toContain('Plug')
      expect(await p.render()).not.toContain('Plug')
      expect(await p.render()).not.toContain('PluginDefinedIcon')
      mounted!.destroy()
    }
  })
  it('플러그인 메뉴 단추를 누르면 그 콜백이 불린다', async () => {
    const originalCalls: string[] = []
    const mineLog: string[] = []
    const menus = [
      { name: 'Plug A', id: 'p1', callback: () => { originalCalls.push('p1') }, mineCallback: () => { mineLog.push('p1') } },
      { name: 'Plug B', id: 'p2', callback: () => { originalCalls.push('p2') }, mineCallback: () => { mineLog.push('p2') } },
    ]
    const p = await setup({ menus })
    await p.pressBoth(buttonWithText('[PluginDefinedIcon]PlugB'))
    expect(originalCalls).toEqual(['p2'])
    expect(p.mineCalls).toEqual(['p2'])
    expect(mineLog).toEqual(['p2'])
    expect(await p.diff()).toBe('')
  })
  it('목록이 바뀐 뒤 눌린 오래된 플러그인 메뉴는 무시한다', async () => {
    const p = await setup({ menus: [{ name: 'Plug A', id: 'p1', callback: () => {} }] })
    p.stores.additionalSettingsMenu.splice(0, 1)
    const result = p.press.registry.start(p.t.session, SETTINGS_ACTION.pluginMenu, { index: 0, id: 'p1' }, null)
    await (result as { done: Promise<void> }).done
    expect(p.mineCalls).toEqual([])
  })
  it('플러그인 메뉴 콜백이 던져도 서버 기록에 남기고 끝난다', async () => {
    const p = await setup({ menus: [{ name: 'Plug A', id: 'p1', callback: () => { throw new Error('boom') } }] })
    const result = p.press.registry.start(p.t.session, SETTINGS_ACTION.pluginMenu, { index: 0, id: 'p1' }, null)
    await (result as { done: Promise<void> }).done
    expect(p.t.logger.errors.length).toBeGreaterThan(0)
  })
})

describe('Settings: 단추를 누르면 원본과 같이 바뀐다', () => {
  it('왼쪽 메뉴 단추(번호 12, 2, 3, 10, 11, 14, 4, 0, 15, 6, 1)', async () => {
    const p = await setup({ index: -1, width: 1280 })
    for (const [label, expected] of [['Persona', 12], ['Other Bots', 2], ['Display & Audio', 3], ['Language', 10], ['Accessibility', 11], ['Modules', 14], ['Plugin', 4], ['Account & Files', 0], ['Hotkey', 15], ['Advanced Settings', 6], ['Chat Bot', 1]] as const) {
      const target = (el: Element) => el.tagName === 'BUTTON' && el.className.includes('hover:text-textcolor') && ((el.textContent ?? '').trim().replace(/\s+/g, ' ') === label)
      await p.pressBoth(target)
      expect(originalIndex(), label).toBe(expected)
      expect(p.stores.SettingsMenuIndex.get(), label).toBe(expected)
      expect(await p.diff(), label).toBe('')
    }
  })
  it('쪽의 닫기 단추: 너비 1280 이면 창을 닫는다', async () => {
    const p = await setup({ index: 1 })
    p.stores.settingsOpen.set(true)
    originalStores.settingsOpen.set(true)
    await p.pressBoth((el) => el.tagName === 'BUTTON' && el.className.includes('top-2'))
    expect(p.stores.settingsOpen.get()).toBe(false)
    let open = true
    originalStores.settingsOpen.subscribe((v: boolean) => { open = v })()
    expect(open).toBe(false)
  })
  it('쪽의 닫기 단추: 너비 600 이면 메뉴 목록으로 돌아간다', async () => {
    const p = await setup({ index: 1, width: 600 })
    p.stores.settingsOpen.set(true)
    originalStores.settingsOpen.set(true)
    await p.pressBoth((el) => el.tagName === 'BUTTON' && el.className.includes('top-2'))
    expect(originalIndex()).toBe(-1)
    expect(p.stores.SettingsMenuIndex.get()).toBe(-1)
    let open = false
    originalStores.settingsOpen.subscribe((v: boolean) => { open = v })()
    expect(open).toBe(true)
    expect(p.stores.settingsOpen.get()).toBe(true)
    expect(await p.diff()).toBe('')
  })
  it('메뉴 목록의 닫기 단추(너비 600)는 창을 닫는다', async () => {
    const p = await setup({ index: -1, width: 600 })
    p.stores.settingsOpen.set(true)
    originalStores.settingsOpen.set(true)
    await p.pressBoth((el) => el.tagName === 'BUTTON' && el.className.includes('top-2'))
    let open = true
    originalStores.settingsOpen.subscribe((v: boolean) => { open = v })()
    expect(open).toBe(false)
    expect(p.stores.settingsOpen.get()).toBe(false)
  })
  it('easyPanel 단추', async () => {
    const p = await setup({ db: { enableRisuaiProTools: true } })
    await p.pressBoth((el) => el.tagName === 'BUTTON' && buttonText(el).includes(squash(L.easyPanel)))
    expect(originalStores.easyPanelStore.open).toBe(true)
    expect(p.stores.easyPanelStore.open).toBe(true)
  })
  it('쪽 안의 콜백: goPromptTemplate(BotSettings), onGoBack(PromptSettings)', async () => {
    const p = await setup({ index: 1 })
    stubOf(mounted!.host, 'BotSettings')!.__parityProps.goPromptTemplate()
    await mounted!.settle()
    expect(originalIndex()).toBe(13)
    await p.press.run(SETTINGS_ACTION.goPromptTemplate)
    expect(p.stores.SettingsMenuIndex.get()).toBe(13)
    expect(await p.diff()).toBe('')
    stubOf(mounted!.host, 'PromptSettings')!.__parityProps.onGoBack()
    await mounted!.settle()
    expect(originalIndex()).toBe(1)
    await p.press.run(SETTINGS_ACTION.goBack)
    expect(p.stores.SettingsMenuIndex.get()).toBe(1)
    expect(await p.render()).toContain('[BotSettings]')
  })
  it('openLoreList: 쪽이 켜면 Lorepreset 이 나오고 닫으면 사라진다', async () => {
    const p = await setup({ index: 8 })
    expect(await p.diff()).toBe('')
    const props = stubOf(mounted!.host, 'GlobalLoreBookSettings')!.__parityProps
    expect(props.openLoreList).toBe(false)
    props.openLoreList = true
    await mounted!.settle()
    expect(mounted!.html()).toContain('[Lorepreset]')
    await p.press.run(SETTINGS_ACTION.setOpenLoreList, null, true)
    expect(await p.diff()).toBe('')
    // 닫는다. 원본의 대역은 지워지지 않으므로(화면에 남는다) 모습은 견주지 않고 묶인 값과 이쪽 모습을 본다.
    stubOf(mounted!.host, 'Lorepreset')!.__parityProps.close()
    await mounted!.settle()
    expect(props.openLoreList).toBe(false)
    await p.press.run(SETTINGS_ACTION.closeLoreList)
    expect(await p.render()).not.toContain('[Lorepreset]')
  })
})

describe('Settings: 열릴 때 번호를 정한다(원본 28-30행)', () => {
  for (const [name, o, expected] of [
    ['너비 1280, 번호 -1, 모바일 아님 → 1', { width: 1280, index: -1 }, 1],
    ['너비 899 → 그대로 -1', { width: 899, index: -1 }, -1],
    ['너비 900 → 1', { width: 900, index: -1 }, 1],
    ['모바일 GUI → 그대로 -1', { width: 1280, index: -1, mobile: true }, -1],
    ['이미 번호가 있다(3) → 그대로', { width: 1280, index: 3 }, 3],
  ] as const) {
    it(name, async () => {
      const p = await setup({ ...o, open: true })
      expect(p.stores.SettingsMenuIndex.get()).toBe(expected)
      expect(originalIndex()).toBe(expected)
      expect(await p.diff()).toBe('')
    })
  }
})

describe('Settings: 서버가 거르는 입력', () => {
  it('메뉴 단추에 없는 번호는 거절한다', async () => {
    const p = await setup({})
    for (const index of [5, 7, 8, 9, 13, 16, 77, 99, -1, 1.5]) {
      expect(p.press.registry.start(p.t.session, SETTINGS_ACTION.selectMenu, { index }, null).status, String(index)).toBe('rejected')
    }
    expect(p.press.registry.start(p.t.session, SETTINGS_ACTION.selectMenu, { index: 6 }, null).status).toBe('started')
  })
  it('기본 props 는 번호표의 진짜 쪽을 그린다. 쪽 안쪽의 자식(LoreBookSetting)도 실제 화면이 그린다', async () => {
    const t = await createProjectView({ db: { language: 'en', loreBook: [{ name: 'g', data: [] }], loreBookPage: 0 } as never, now: NOW })
    t.session.stores.SettingsMenuIndex.set(8)
    expect((await Settings({}, t.ctx)).html).toContain('<!--r:lib/SideBars/LoreBook/LoreBookSetting.svelte')
  })
})


