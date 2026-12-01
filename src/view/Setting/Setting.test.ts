import { describe, expect, it } from 'vitest'
import { SETTING_CHECK_ACTION } from '../../app/actions/Setting/Wrappers/SettingCheckActions'
import { SETTING_SELECT_ACTION } from '../../app/actions/Setting/Wrappers/SettingSelectActions'
import { SETTINGS_ACTION } from '../../app/actions/Setting/SettingsActions'
import { LOREBOOK_SETTING } from '../../app/actions/SideBars/LoreBook/LoreBookSettingActions'
import { createSettingCatalog } from '../../app/setting/catalog'
import type { SettingContext, SettingItem } from '../../app/setting/types'
import { languageFor } from '../../shared/lang'
import { html } from '../core'
import { createTestView } from '../core/view.testkit'
import { Settings } from './Settings'
import { SettingRenderer } from './SettingRenderer'
import { settingRegistry } from './settingRegistry'
import { SETTINGS_PAGES, settingsPageFor } from './settingsPages'
import { SettingCheck } from './Wrappers/SettingCheck'
import { SettingHeader } from './Wrappers/SettingHeader'
import { SettingSelect } from './Wrappers/SettingSelect'

// 기대 HTML 은 원본 reference/src/lib/Setting 의 마크업을 읽어 구했다. 원본과 같은 모양인지는 parity/viewSettingWrap*.test.ts 가 원본을 mount 해 견준다.
const catalog = createSettingCatalog(languageFor('en'))
const L = languageFor('en')

function setup(db: Record<string, unknown> = {}) {
    const t = createTestView({ db: db as never })
    const ctx: SettingContext = { db: t.db, modelInfo: t.services.getModelInfo(t.db.aiModel), subModelInfo: t.services.getModelInfo(t.db.subModel), langState: { changed: false } }
    return { ...t, setting: ctx }
}

describe('Setting Wrapper 화면', () => {
    it('settingRegistry 는 항목 종류 12개를 모두 가진다', () => {
        expect(Object.keys(settingRegistry).sort()).toEqual(['accordion', 'button', 'check', 'color', 'custom', 'header', 'number', 'segmented', 'select', 'slider', 'text', 'textarea'])
    })

    it('check: 항목 번호를 실은 동작을 단다', async () => {
        const t = setup({ swipe: true })
        const item = catalog.findItem('acc.swipe') as SettingItem
        const got = (await SettingCheck({ item, ctx: t.setting }, t.ctx)).html
        expect(got).toContain('<div class="flex items-center mt-2">')
        expect(got).toContain(' checked=""')
        expect(got).toContain(SETTING_CHECK_ACTION.set)
        expect(got).toContain('&quot;id&quot;:&quot;acc.swipe&quot;')
    })

    it('select: 동작을 달고 선택지를 그린다', async () => {
        const t = setup({ gptVisionQuality: 'high' })
        const item = catalog.findItem('adv.visionQual') as SettingItem
        const got = (await SettingSelect({ item, ctx: t.setting }, t.ctx)).html
        expect(got).toContain(SETTING_SELECT_ACTION.set)
        expect(got).toContain('Low')
        expect(got).toContain('High')
    })

    it('header: level 에 따라 h2, warning, 보통 span', async () => {
        const t = setup()
        const mk = (level?: string) => ({ id: 'h', type: 'header', fallbackLabel: 'T<', classes: 'x', options: level ? { level } : undefined }) as unknown as SettingItem
        expect((await SettingHeader({ item: mk('h2'), ctx: t.setting }, t.ctx)).html).toBe('<h2 class="mb-2 text-2xl font-bold mt-2 x">T&lt;</h2>')
        expect((await SettingHeader({ item: mk('warning'), ctx: t.setting }, t.ctx)).html).toBe('<span class="text-draculared text-xs mb-2 x">T&lt;</span>')
        expect((await SettingHeader({ item: mk(), ctx: t.setting }, t.ctx)).html).toBe('<span class="text-textcolor mt-4 mb-2 x">T&lt;</span>')
    })
})

describe('SettingRenderer', () => {
    it('조건이 거짓인 항목은 그리지 않고, 모르는 종류는 안내를 그린다', async () => {
        const t = setup()
        const items = [
            { id: 'a', type: 'header', fallbackLabel: 'A' },
            { id: 'b', type: 'header', fallbackLabel: 'B', condition: () => false },
            { id: 'c', type: 'weird', fallbackLabel: 'C' },
        ] as unknown as SettingItem[]
        const got = (await SettingRenderer({ items, instance: 'test' }, t.ctx)).html
        expect(got).toContain('>A</span>')
        expect(got).not.toContain('>B</span>')
        expect(got).toContain('<div class="text-draculared text-xs mt-2">Unknown setting type: weird</div>')
    })

    it('접근성 항목은 custom 도 던지지 않고 그린다(옮겨진 화면 함수로 이어져 있다)', async () => {
        const t = setup({ language: 'en' })
        const plain = catalog.accessibilitySettingsItems.filter((i) => i.type !== 'custom')
        expect((await SettingRenderer({ items: plain }, t.ctx)).html.length).toBeGreaterThan(0)
        const custom = catalog.accessibilitySettingsItems.filter((i) => i.type === 'custom')
        expect(custom.length).toBeGreaterThan(0)
        expect((await SettingRenderer({ items: custom, instance: 'custom' }, t.ctx)).html).toContain('CustomSidebarConfigButton.svelte#open')
    })
})

describe('Settings 틀', () => {
    const stub = async () => html`<i>page</i>`
    const client = (screenWidth: number) => ({ screenWidth, screenHeight: 800, language: 'en', timeZone: 'UTC' })

    it('번호표는 원본 Settings.svelte 의 번호 16개를 가진다(77 후원자 쪽은 제외하는 기능이라 없다)', () => {
        expect(Object.keys(SETTINGS_PAGES).map(Number).sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15])
    })

    it('15(단축키)는 창 너비가 768 미만이면 쪽이 없다', () => {
        expect(settingsPageFor(15, 767)).toBeNull()
        expect(settingsPageFor(15, 768)).not.toBeNull()
        expect(settingsPageFor(16, 1280)).toBeNull()
    })

    it('너비 1280: 왼쪽 메뉴와 쪽이 함께 나온다. 메뉴 단추는 동작을 단다', async () => {
        const t = createTestView({ db: { language: 'en' } as never, client: client(1280) })
        t.session.stores.SettingsMenuIndex.set(3)
        const got = (await Settings({ pages: { 3: stub } }, t.ctx)).html
        expect(got).toContain('rs-setting-cont-3')
        expect(got).toContain('<i>page</i>')
        expect(got).toContain(SETTINGS_ACTION.selectMenu)
    })

    it('너비 600 이고 번호가 -1 이면 메뉴 목록만 나온다', async () => {
        const t = createTestView({ db: { language: 'en' } as never, client: client(600) })
        t.session.stores.SettingsMenuIndex.set(-1)
        const got = (await Settings({ pages: { 3: stub } }, t.ctx)).html
        expect(got).toContain('rs-setting-cont-3')
        expect(got).not.toContain('rs-setting-cont-4')
    })

    it('가벼운 판은 일부 메뉴를 숨긴다', async () => {
        const t = createTestView({ db: { language: 'en' } as never, client: client(1280) })
        t.session.stores.isLite.set(true)
        t.session.stores.SettingsMenuIndex.set(10)
        const got = (await Settings({ pages: { 10: stub } }, t.ctx)).html
        expect(got).not.toContain(`<span>${L.chatBot}</span>`)
        expect(got).toContain(`<span>${L.language}</span>`)
    })

    it('후원자 메뉴(77)는 그리지 않고, 77 이 스토어에 있으면 오른쪽 쪽은 비어 있다', async () => {
        // AGENTS.md 제외하는 기능 > 후원자 목록
        const t = createTestView({ db: { language: 'en' } as never, client: client(1280) })
        t.session.stores.SettingsMenuIndex.set(77)
        const got = (await Settings({}, t.ctx)).html
        expect(got).not.toContain(`<span>${L.supporterThanks}</span>`)
        expect(got).toMatch(/rs-setting-cont-4 min-w-0"><\/div>/)
        expect(settingsPageFor(77, 1280)).toBeNull()
    })

    it('가벼운 판이면 플러그인 메뉴가 있어도 pluginIcon 을 부르지 않는다(원본 156-185행은 !$isLite 안)', async () => {
        const menus = [{ name: 'Plug', id: 'p1', icon: '', iconType: 'html' as const, callback: () => {} }]
        let calls = 0
        const pluginIcon = async () => { calls++; return html`<i>icon</i>` }
        const lite = createTestView({ db: { language: 'en' } as never, client: client(1280) })
        lite.session.stores.isLite.set(true)
        lite.session.stores.additionalSettingsMenu.push(...menus)
        lite.session.stores.SettingsMenuIndex.set(10)
        const got = (await Settings({ pages: { 10: stub }, pluginIcon }, lite.ctx)).html
        expect(calls).toBe(0)
        expect(got).not.toContain('Plug')
        const full = createTestView({ db: { language: 'en' } as never, client: client(1280) })
        full.session.stores.additionalSettingsMenu.push(...menus)
        full.session.stores.SettingsMenuIndex.set(10)
        const got2 = (await Settings({ pages: { 10: stub }, pluginIcon }, full.ctx)).html
        expect(calls).toBe(1)
        expect(got2).toContain('Plug')
    })

    it('좁은 창(700 미만)에서 쪽이 열려 있으면 메뉴를 그리지 않으므로 플러그인 아이콘을 부르지 않는다. 넓은 창에서는 부른다(원본 Settings.svelte:136-185 는 메뉴 블록 안)', async () => {
        const menus = [{ name: 'Plug', id: 'p1', icon: '', iconType: 'html' as const, callback: () => {} }]
        let narrowCalls = 0
        const narrowIcon = async () => { narrowCalls++; return html`<i>icon</i>` }
        const narrow = createTestView({ db: { language: 'en' } as never, client: client(600) })
        narrow.session.stores.additionalSettingsMenu.push(...menus)
        narrow.session.stores.SettingsMenuIndex.set(10)
        const narrowGot = (await Settings({ pages: { 10: stub }, pluginIcon: narrowIcon }, narrow.ctx)).html
        expect(narrowCalls).toBe(0)
        expect(narrowGot).toContain('<i>page</i>')
        expect(narrowGot).not.toContain('Plug')

        let wideCalls = 0
        const wideIcon = async () => { wideCalls++; return html`<i>icon</i>` }
        const wide = createTestView({ db: { language: 'en' } as never, client: client(1280) })
        wide.session.stores.additionalSettingsMenu.push(...menus)
        wide.session.stores.SettingsMenuIndex.set(10)
        const wideGot = (await Settings({ pages: { 10: stub }, pluginIcon: wideIcon }, wide.ctx)).html
        expect(wideCalls).toBe(1)
        expect(wideGot).toContain('Plug')
    })

    it('쪽을 주지 않으면 번호표의 쪽을 그린다. 안쪽 자식(LoreBookSetting)도 실제 화면을 그린다', async () => {
        const t = createTestView({ db: { language: 'en', loreBook: [{ name: 'g', data: [] }], loreBookPage: 0 } as never, client: client(1280) })
        t.session.stores.SettingsMenuIndex.set(8)
        expect((await Settings({}, t.ctx)).html).toContain('<!--r:' + LOREBOOK_SETTING)
    })
})
