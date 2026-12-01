import { describe, expect, it } from 'vitest'
import { colorSchemePresets, defaultColorScheme } from '../../../../../domain/colorscheme'
import type { Database } from '../../../../../domain/database'
import { languageFor } from '../../../../../shared/lang'
import { createCheckedActionRegistry, createFakeDb, createTestSession } from '../../../../session/session.testkit'
import { createSettingCatalogs } from '../../../../setting/catalog'
import type { SettingEnv } from '../../../../setting/env'
import { createRunner } from '../../../core/parentActions.testkit'
import { registerDisplayPageActions } from './index'
import { COLOR_SCHEME_SELECT_ACTION } from './ColorSchemeSelectActions'
import { CUSTOM_BACKGROUND_TOGGLE_ACTION } from './CustomBackgroundToggleActions'
import { CUSTOM_COLOR_SCHEME_EDITOR_ACTION } from './CustomColorSchemeEditorActions'
import { CUSTOM_GUI_SETTING_MENU_ACTION, customGuiSettingMenuLocalState } from './CustomGUISettingMenuActions'
import { CUSTOM_TEXT_THEME_EDITOR_ACTION } from './CustomTextThemeEditorActions'
import { DISPLAY_SETTINGS_ACTION, displaySettingsLocalState } from './DisplaySettingsActions'
import { NOTIFICATION_TOGGLE_ACTION } from './NotificationToggleActions'
import { NULLABLE_TEXT_COLOR_TOGGLE_ACTION } from './NullableTextColorToggleActions'

function setup(dbExtra: Record<string, unknown> = {}, perm: { query?: () => Promise<'granted' | 'denied' | 'prompt'>, request?: () => Promise<'granted' | 'denied' | 'default'> } = {}) {
    const t = createTestSession({ db: createFakeDb({ colorSchemeName: 'default', customColorScheme: { ...defaultColorScheme }, ...dbExtra } as Partial<Database>) })
    const registry = createCheckedActionRegistry(t)
    const calls: string[] = []
    const downloads: { name: string, text: string }[] = []
    const picked: { name: string, data: Uint8Array }[] = []
    const applied: unknown[] = []
    const env = {
        pickFiles: async () => picked.splice(0, 1),
        downloadFile: async (f: { name: string, data: Uint8Array }) => { downloads.push({ name: f.name, text: new TextDecoder().decode(f.data) }) },
        theme: { updateTextThemeAndCSS: () => { calls.push('textTheme') }, updateGuisize: () => {}, updateAnimationSpeed: () => {} },
    } as unknown as SettingEnv
    registerDisplayPageActions(registry, {
        logger: t.logger,
        getDatabase: () => t.db,
        getLanguage: () => languageFor('en'),
        getEnv: () => env,
        catalogs: createSettingCatalogs(),
        assets: { saveAsset: async (data) => `assets/${data.length}.png` },
        applyColorScheme: (_s, scheme) => { applied.push(scheme) },
        notificationPermission: {
            query: perm.query ?? (async () => 'prompt'),
            request: perm.request ?? (async () => 'granted'),
        },
    })
    const runner = createRunner(registry, t.session)
    const run = (name: string, args: unknown = null, input: unknown = null) => runner(name, args, input)
    return { t, db: t.db as any, run, calls, downloads, picked, applied }
}

describe('DisplaySettings 동작', () => {
    it('setSubmenu: 지역 상태를 고르고 DB 는 고치지 않는다. 0, 1, 2 만 받는다', async () => {
        const s = setup({ useLegacyGUI: false })
        expect(displaySettingsLocalState(s.t.session.local, s.db).submenu.get()).toBe(0)
        expect((await s.run(DISPLAY_SETTINGS_ACTION.setSubmenu, { index: 2 })).status).toBe('started')
        expect(displaySettingsLocalState(s.t.session.local, s.db).submenu.get()).toBe(2)
        expect((await s.run(DISPLAY_SETTINGS_ACTION.setSubmenu, { index: 3 })).status).toBe('rejected')
        expect((await s.run(DISPLAY_SETTINGS_ACTION.setSubmenu, { index: -1 })).status).toBe('rejected')
    })
    it('처음 값은 useLegacyGUI 에 따라 -1', () => {
        const s = setup({ useLegacyGUI: true })
        expect(displaySettingsLocalState(s.t.session.local, s.db).submenu.get()).toBe(-1)
    })
})

describe('ColorSchemeSelect 동작', () => {
    it('목록의 이름을 고르면 색 구성이 바뀌고 ColorSchemeTypeStore 와 브라우저 적용이 따른다', async () => {
        const s = setup()
        await s.run(COLOR_SCHEME_SELECT_ACTION.select, { name: 'light' })
        expect(s.db.colorSchemeName).toBe('light')
        expect(s.db.colorScheme).toEqual(colorSchemePresets.light)
        expect(s.db.colorScheme).not.toBe(colorSchemePresets.light)
        expect(s.t.session.stores.ColorSchemeTypeStore.get()).toBe('light')
        expect(s.applied).toEqual([colorSchemePresets.light])
    })
    it('lite 판이면 lite 색 구성을 적용한다', async () => {
        const s = setup()
        s.t.session.stores.isLite.set(true)
        await s.run(COLOR_SCHEME_SELECT_ACTION.select, { name: 'light' })
        expect(s.applied).toEqual([colorSchemePresets.lite])
        expect(s.t.session.stores.ColorSchemeTypeStore.get()).toBe('dark')
    })
    it('custom 은 사용자 지정 색 구성을 쓴다', async () => {
        const s = setup({ customColorScheme: { ...defaultColorScheme, bgcolor: '#111111' } })
        await s.run(COLOR_SCHEME_SELECT_ACTION.select, { name: 'custom' })
        expect(s.db.colorSchemeName).toBe('custom')
        expect(s.db.colorScheme.bgcolor).toBe('#111111')
    })
    it('목록에 없는 이름은 거절한다', async () => {
        const s = setup()
        expect((await s.run(COLOR_SCHEME_SELECT_ACTION.select, { name: '__proto__' })).status).toBe('rejected')
        expect((await s.run(COLOR_SCHEME_SELECT_ACTION.select, { name: 'nope' })).status).toBe('rejected')
        expect(s.db.colorSchemeName).toBe('default')
    })
})

describe('CustomColorSchemeEditor 동작', () => {
    const A = CUSTOM_COLOR_SCHEME_EDITOR_ACTION
    it('밝기를 바꾸면 사용자 지정 색 구성의 type 을 고치고 글자 테마를 다시 적용한다', async () => {
        const s = setup({ colorSchemeName: 'custom' })
        await s.run(A.setType, null, 'light')
        expect(s.db.customColorScheme.type).toBe('light')
        expect(s.db.colorScheme.type).toBe('light')
        expect(s.db.colorSchemeName).toBe('custom')
        expect(s.calls).toEqual(['textTheme'])
        expect((await s.run(A.setType, null, 'blue')).status).toBe('rejected')
    })
    it('색을 바꾸면 값을 넣고 사용자 지정 색 구성을 적용한다', async () => {
        const s = setup({ colorSchemeName: 'custom' })
        await s.run(A.setColor, { key: 'borderc' }, '#123456')
        expect(s.db.customColorScheme.borderc).toBe('#123456')
        expect(s.db.colorScheme.borderc).toBe('#123456')
        expect(s.applied.length).toBe(1)
        expect((await s.run(A.setColor, { key: 'type' }, '#123456')).status).toBe('rejected')
        expect((await s.run(A.setColor, { key: 'borderc' }, 'red')).status).toBe('rejected')
    })
    it('내려받기: 사용자 지정 색 구성을 colorScheme.json 으로 준다', async () => {
        const s = setup()
        await s.run(A.exportScheme)
        expect(s.downloads).toEqual([{ name: 'colorScheme.json', text: JSON.stringify(s.db.customColorScheme) }])
    })
    it('가져오기: 올바른 파일은 쓰고, 틀린 파일은 오류를 알린다', async () => {
        const s = setup()
        s.picked.push({ name: 'x.json', data: new TextEncoder().encode(JSON.stringify({ ...defaultColorScheme, bgcolor: '#abcdef' })) })
        await s.run(A.importScheme)
        expect(s.db.customColorScheme.bgcolor).toBe('#abcdef')
        expect(s.db.colorSchemeName).toBe('custom')
        const before = JSON.stringify(s.db.customColorScheme)
        s.picked.push({ name: 'x.json', data: new TextEncoder().encode(JSON.stringify({ bgcolor: 1 })) })
        await s.run(A.importScheme)
        expect(JSON.stringify(s.db.customColorScheme)).toBe(before)
        expect(s.t.session.stores.alertStore.get()).toMatchObject({ type: 'error', msg: 'Invalid color scheme' })
        s.picked.push({ name: 'x.json', data: new TextEncoder().encode('{') })
        await s.run(A.importScheme)
        expect(s.t.session.stores.alertStore.get()).toMatchObject({ type: 'error', msg: 'Invalid color scheme' })
        // 파일을 고르지 않았으면 아무 일도 없다
        await s.run(A.importScheme)
        expect(JSON.stringify(s.db.customColorScheme)).toBe(before)
    })
})

describe('CustomTextThemeEditor 동작', () => {
    const A = CUSTOM_TEXT_THEME_EDITOR_ACTION
    it('색을 넣고, 이어서 글자 테마 적용을 부른다', async () => {
        const s = setup({ customTextTheme: { FontColorStandard: '#000000', FontColorBold: '', FontColorItalic: '', FontColorItalicBold: '', FontColorQuote1: '', FontColorQuote2: '' } })
        await s.run(A.setColor, { key: 'FontColorQuote2' }, '#00ff00')
        expect(s.db.customTextTheme.FontColorQuote2).toBe('#00ff00')
        await s.run(A.applyTheme)
        expect(s.calls).toEqual(['textTheme'])
        expect((await s.run(A.setColor, { key: 'constructor' }, '#00ff00')).status).toBe('rejected')
    })
    it('nullable 인 Quote 칸만 null 을 받고, 모두 6자리·8자리 16진수 색만 받는다', async () => {
        const s = setup({ customTextTheme: { FontColorStandard: '#000000', FontColorBold: '#111111', FontColorItalic: '#222222', FontColorItalicBold: '#333333', FontColorQuote1: '#444444', FontColorQuote2: '#555555' } })
        await s.run(A.setColor, { key: 'FontColorQuote1' }, null)
        expect(s.db.customTextTheme.FontColorQuote1).toBeNull()
        await s.run(A.setColor, { key: 'FontColorQuote2' }, '#00ff00cc')
        expect(s.db.customTextTheme.FontColorQuote2).toBe('#00ff00cc')
        await s.run(A.setColor, { key: 'FontColorStandard' }, null)
        expect(s.db.customTextTheme.FontColorStandard).toBe('#000000')
        for (const input of ['red', '#123', '#1234567', '#123456789', '#GG0000']) {
            expect((await s.run(A.setColor, { key: 'FontColorStandard' }, input)).status, input).toBe('rejected')
        }
        expect(s.db.customTextTheme.FontColorStandard).toBe('#000000')
    })
})

describe('CustomBackgroundToggle 동작', () => {
    const A = CUSTOM_BACKGROUND_TOGGLE_ACTION
    it('켜고 그림을 고르면 저장한 경로, 고르지 않으면 꺼짐으로 돌아간다', async () => {
        const s = setup({ customBackground: '' })
        s.picked.push({ name: 'a.png', data: new Uint8Array([1, 2, 3]) })
        await s.run(A.toggle, null, true)
        expect(s.db.customBackground).toBe('assets/3.png')
        await s.run(A.toggle, null, true)
        expect(s.db.customBackground).toBe('')
    })
    it('끄면 빈 글', async () => {
        const s = setup({ customBackground: 'assets/x.png' })
        await s.run(A.toggle, null, false)
        expect(s.db.customBackground).toBe('')
    })
})

describe('NotificationToggle 동작', () => {
    const A = NOTIFICATION_TOGGLE_ACTION
    it('set 은 값을 넣는다', async () => {
        const s = setup({ notification: false })
        await s.run(A.set, null, true)
        expect(s.db.notification).toBe(true)
    })
    it('꺼져 있으면 권한을 묻지 않는다', async () => {
        let asked = 0
        const s = setup({ notification: false }, { request: async () => { asked++; return 'denied' } })
        await s.run(A.change, null, false)
        expect(asked).toBe(0)
    })
    it('권한 확인이 denied 이면 요청하고, 거절되면 오류를 알리고 끈다', async () => {
        const s = setup({ notification: true }, { query: async () => 'denied', request: async () => 'denied' })
        await s.run(A.change, null, true)
        expect(s.db.notification).toBe(false)
        expect(s.t.session.stores.alertStore.get()).toMatchObject({ type: 'error', msg: languageFor('en').permissionDenied })
    })
    it('권한 확인을 지원하지 않으면(던지면) denied 로 보고 요청한다', async () => {
        const s = setup({ notification: true }, { query: async () => { throw new Error('no api') }, request: async () => 'granted' })
        await s.run(A.change, null, true)
        expect(s.db.notification).toBe(true)
    })
    it('권한이 prompt 이면 요청하지 않고 켠 채로 둔다(원본은 denied 일 때만 요청한다)', async () => {
        let asked = 0
        const s = setup({ notification: true }, { query: async () => 'prompt', request: async () => { asked++; return 'denied' } })
        await s.run(A.change, null, true)
        expect(asked).toBe(0)
        expect(s.db.notification).toBe(true)
    })
})

describe('NullableTextColorToggle 동작', () => {
    const A = NULLABLE_TEXT_COLOR_TOGGLE_ACTION
    it('켜면 항목 데이터의 기본 색이 들어가고, 끄면 null, 색을 바꾸면 그 값', async () => {
        const s = setup({ textScreenColor: null })
        await s.run(A.enable, { field: 'textScreenColor' }, true)
        expect(s.db.textScreenColor).toBe('#121212')
        await s.run(A.setColor, { field: 'textScreenColor' }, '#010203')
        expect(s.db.textScreenColor).toBe('#010203')
        await s.run(A.clear, { field: 'textScreenColor' }, false)
        expect(s.db.textScreenColor).toBeNull()
    })
    it('두 칸 말고는 거절한다', async () => {
        const s = setup()
        expect((await s.run(A.enable, { field: 'password' }, true)).status).toBe('rejected')
        expect((await s.run(A.setColor, { field: 'textScreenColor' }, 'javascript:1')).status).toBe('rejected')
    })
})

describe('CustomGUISettingMenu 동작', () => {
    const A = CUSTOM_GUI_SETTING_MENU_ACTION
    it('칸을 더하고 고르고 지운다', async () => {
        const s = setup()
        const state = () => customGuiSettingMenuLocalState(s.t.session.local)
        await s.run(A.addTree, { kind: 'container', index: 0 })
        expect(state().tree.nodes.map((n) => n.type)).toEqual(['leftToRightContainer'])
        await s.run(A.mouseupNode, { chain: '0' }, { value: null, fields: { button: 0 } })
        expect(state().selectedContatiner.get()).toBe('0')
        await s.run(A.addTree, { kind: 'component', index: 1 })
        expect(state().tree.nodes[0].children.map((n) => n.type)).toEqual(['fixedWidthChat'])
        await s.run(A.mouseupNode, { chain: '0.0' }, { value: null, fields: { button: 2 } })
        expect(state().tree.nodes[0].children).toEqual([])
        // 가운데 단추(1)는 아무 일도 하지 않는다
        await s.run(A.mouseupNode, { chain: '0' }, { value: null, fields: { button: 1 } })
        expect(state().tree.nodes.length).toBe(1)
        await s.run(A.selectRoot)
        expect(state().selectedContatiner.get()).toBe('root')
    })
    it('복사본을 더한다(목록의 원본은 바뀌지 않는다)', async () => {
        const s = setup()
        await s.run(A.addTree, { kind: 'container', index: 0 })
        await s.run(A.mouseupNode, { chain: '0' }, { value: null, fields: { button: 0 } })
        await s.run(A.addTree, { kind: 'container', index: 0 })
        const { builtContainerTrees } = await import('./CustomGUISettingMenuActions')
        expect(builtContainerTrees[0].children).toEqual([])
    })
    it('메뉴 열기와 탭', async () => {
        const s = setup()
        await s.run(A.toggleMenu)
        await s.run(A.setSubMenu, { index: 2 })
        const state = customGuiSettingMenuLocalState(s.t.session.local)
        expect(state.menuOpen.get()).toBe(true)
        expect(state.subMenu.get()).toBe(2)
        await s.run(A.toggleMenu)
        expect(state.menuOpen.get()).toBe(false)
    })
    it('틀린 인자는 거절한다', async () => {
        const s = setup()
        expect((await s.run(A.addTree, { kind: 'container', index: 9 })).status).toBe('rejected')
        expect((await s.run(A.addTree, { kind: 'x', index: 0 })).status).toBe('rejected')
        expect((await s.run(A.mouseupNode, { chain: '__proto__' }, { value: null, fields: { button: 0 } })).status).toBe('rejected')
        expect((await s.run(A.mouseupNode, { chain: '0' }, null)).status).toBe('rejected')
        expect((await s.run(A.setSubMenu, { index: 3 })).status).toBe('rejected')
    })
})
