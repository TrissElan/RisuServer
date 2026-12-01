import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createJsdomWindow } from '../../../../adapters/render/jsdomWindow'
import { COLOR_SCHEME_SELECT_ACTION } from '../../../../app/actions/Setting/Pages/Display/ColorSchemeSelectActions'
import { CUSTOM_COLOR_SCHEME_EDITOR_ACTION } from '../../../../app/actions/Setting/Pages/Display/CustomColorSchemeEditorActions'
import { CUSTOM_TEXT_THEME_EDITOR_ACTION } from '../../../../app/actions/Setting/Pages/Display/CustomTextThemeEditorActions'
import { NOTIFICATION_TOGGLE_ACTION } from '../../../../app/actions/Setting/Pages/Display/NotificationToggleActions'
import { NULLABLE_TEXT_COLOR_TOGGLE_ACTION } from '../../../../app/actions/Setting/Pages/Display/NullableTextColorToggleActions'
import { CUSTOM_BACKGROUND_TOGGLE_ACTION } from '../../../../app/actions/Setting/Pages/Display/CustomBackgroundToggleActions'
import { DISPLAY_SETTINGS_ACTION } from '../../../../app/actions/Setting/Pages/Display/DisplaySettingsActions'
import { colorSchemeList, defaultColorScheme } from '../../../../domain/colorscheme'
import { Html } from '../../../core'
import { createTestView } from '../../../core/view.testkit'
import { customComponents } from '../../customComponents'
import { DisplaySettings } from '../DisplaySettings'
import { ColorSchemeSelect } from './ColorSchemeSelect'
import { CustomBackgroundToggle } from './CustomBackgroundToggle'
import { CustomColorSchemeEditor } from './CustomColorSchemeEditor'
import { CustomTextThemeEditor } from './CustomTextThemeEditor'
import { NotificationToggle } from './NotificationToggle'
import { NullableTextColorToggle } from './NullableTextColorToggle'

// 기대 HTML 은 원본 reference/src/lib/Setting/Pages/Display/*.svelte 와 DisplaySettings.svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewSettingMiscDisplay*.test.ts.
const win = createJsdomWindow()

async function render(Component: (props: any, ctx: any) => Promise<{ html: string }>, props: Record<string, unknown>, db: Record<string, unknown> = {}) {
    const t = createTestView({ db: { language: 'en', colorSchemeName: 'default', customColorScheme: { ...defaultColorScheme }, ...db } as never })
    const got = (await Component(props, t.ctx)).html
    const host = (win.document as unknown as Document).createElement('div')
    host.innerHTML = got
    return { t, got, host }
}

// DisplaySettings 가 SettingRenderer 로 그리는 사용자 정의 항목의 자리는 이 시험이 보지 않는다(아래 컴포넌트마다 따로 본다). 자리표시로 바꿔 둔다.
const saved: Record<string, unknown> = {}
beforeAll(() => {
    for (const key of Object.keys(customComponents)) {
        saved[key] = customComponents[key]
        ;(customComponents as Record<string, unknown>)[key] = async () => new Html(`<i>[${key}]</i>`)
    }
})
afterAll(() => {
    for (const [key, fn] of Object.entries(saved)) {
        ;(customComponents as Record<string, unknown>)[key] = fn
    }
})

describe('DisplaySettings', () => {
    it('useLegacyGUI 가 꺼져 있으면 단추 줄을 그리고 고른 쪽만 그린다', async () => {
        const { host } = await render(DisplaySettings, {}, { useLegacyGUI: false })
        expect(host.querySelector('h2')?.textContent).toBe('Display & Audio')
        const buttons = Array.from(host.querySelectorAll('button[data-act]'))
        expect(buttons.map((b) => [b.textContent, b.getAttribute('data-act'), b.getAttribute('data-args')])).toEqual([
            ['Theme', DISPLAY_SETTINGS_ACTION.setSubmenu, '{"index":0}'],
            ['Size and Speed', DISPLAY_SETTINGS_ACTION.setSubmenu, '{"index":1}'],
            ['Others', DISPLAY_SETTINGS_ACTION.setSubmenu, '{"index":2}'],
        ])
        expect(buttons[0].className).toContain('bg-darkbutton')
        expect(buttons[1].className).not.toContain('bg-darkbutton')
        expect(buttons[1].className.startsWith('p2 ')).toBe(true)
    })
    it('useLegacyGUI 가 켜져 있으면 단추 줄이 없다', async () => {
        const { host } = await render(DisplaySettings, {}, { useLegacyGUI: true, assetWidth: 10 })
        expect(host.querySelectorAll('button[data-act^="lib/Setting/Pages/DisplaySettings.svelte"]').length).toBe(0)
    })
})

describe('ColorSchemeSelect', () => {
    it('색 구성마다 단추와 마지막에 Custom 단추. 고른 것만 눌린 모습', async () => {
        const { host } = await render(ColorSchemeSelect, {}, { colorSchemeName: 'cherry' })
        const buttons = Array.from(host.querySelectorAll('button'))
        expect(buttons.length).toBe(colorSchemeList.length + 1)
        expect(buttons.map((b) => b.getAttribute('title'))[colorSchemeList.length]).toBe('Custom')
        expect(buttons.find((b) => b.getAttribute('title') === 'Monokai Light')).toBeTruthy()
        const pressed = buttons.filter((b) => b.getAttribute('aria-pressed') === 'true')
        expect(pressed.map((b) => b.getAttribute('title'))).toEqual(['Cherry'])
        expect(pressed[0].className).toContain('border-borderc')
        expect(pressed[0].className).toContain('bg-darkbutton')
        expect(pressed[0].getAttribute('data-act')).toBe(COLOR_SCHEME_SELECT_ACTION.select)
        expect(pressed[0].getAttribute('data-args')).toBe('{"name":"cherry"}')
        expect(host.querySelector('.palette-wheel-fill')?.getAttribute('style')).toBe('background: conic-gradient(from 45deg, #282a36 0deg 90deg, #21222c 90deg 180deg, #6272a4 180deg 270deg, #44475a 270deg 360deg);')
    })
})

describe('CustomColorSchemeEditor', () => {
    it('custom 이 아니면 그리지 않는다', async () => {
        const { host } = await render(CustomColorSchemeEditor, {}, { colorSchemeName: 'default' })
        expect(host.querySelector('input')).toBeNull()
    })
    it('custom 이면 밝기 select, 색 아홉, 내려받기·가져오기 단추', async () => {
        const { host } = await render(CustomColorSchemeEditor, {}, { colorSchemeName: 'custom', customColorScheme: { ...defaultColorScheme, type: 'light' } })
        const select = host.querySelector('select')!
        expect(select.getAttribute('data-act-change')).toBe(CUSTOM_COLOR_SCHEME_EDITOR_ACTION.setType)
        expect(Array.from(select.querySelectorAll('option')).map((o) => [o.value, o.hasAttribute('selected')])).toEqual([['light', true], ['dark', false]])
        const colors = Array.from(host.querySelectorAll('input[type="color"]'))
        expect(colors.map((c) => c.getAttribute('aria-label'))).toEqual(['Background', 'Dark Background', 'Color 1', 'Color 2', 'Color 3', 'Color 4', 'Color 5', 'Text Color', 'Text Color 2'])
        expect(colors[2].getAttribute('value')).toBe('#6272a4')
        expect(colors[2].getAttribute('data-args-input')).toBe('{"key":"borderc"}')
        const acts = Array.from(host.querySelectorAll('button')).map((b) => b.getAttribute('data-act'))
        expect(acts).toEqual([CUSTOM_COLOR_SCHEME_EDITOR_ACTION.exportScheme, CUSTOM_COLOR_SCHEME_EDITOR_ACTION.importScheme])
    })
})

describe('CustomTextThemeEditor', () => {
    it('글자 테마가 custom 이 아니면 그리지 않는다', async () => {
        const { host } = await render(CustomTextThemeEditor, {}, { textTheme: 'standard' })
        expect(host.querySelector('input')).toBeNull()
    })
    it('custom 이면 색 칸 여섯(뒤의 둘만 nullable)', async () => {
        const theme = { FontColorStandard: '#111111', FontColorItalic: '#222222', FontColorBold: '#333333', FontColorItalicBold: '#444444', FontColorQuote1: '#555555', FontColorQuote2: '#666666' }
        const { host } = await render(CustomTextThemeEditor, {}, { textTheme: 'custom', customTextTheme: theme })
        const inputs = Array.from(host.querySelectorAll('input[type="color"]'))
        expect(inputs.map((i) => i.getAttribute('value'))).toEqual(['#111111', '#222222', '#333333', '#444444', '#555555', '#666666'])
        expect(Array.from(host.querySelectorAll('span.ml-2')).map((s) => s.textContent)).toEqual(['Normal Text', 'Italic Text', 'Bold Text', 'Italic Bold Text', 'Single Quote Text', 'Double Quote Text'])
        const args = JSON.parse(inputs[4].getAttribute('data-args-input')!)
        expect(args.bind).toEqual({ name: CUSTOM_TEXT_THEME_EDITOR_ACTION.setColor, args: { key: 'FontColorQuote1' } })
        expect(args.oninput).toEqual({ name: CUSTOM_TEXT_THEME_EDITOR_ACTION.applyTheme })
    })
})

describe('CustomBackgroundToggle', () => {
    it('배경이 있으면 체크된 모습, 변경은 toggle', async () => {
        const on = await render(CustomBackgroundToggle, {}, { customBackground: 'assets/x.png' })
        const input = on.host.querySelector('input[type="checkbox"]')!
        expect(input.hasAttribute('checked')).toBe(true)
        expect(JSON.parse(input.getAttribute('data-args-change')!).onChange).toEqual({ name: CUSTOM_BACKGROUND_TOGGLE_ACTION.toggle })
        expect(on.host.textContent).toContain('Custom Background')
        const off = await render(CustomBackgroundToggle, {}, { customBackground: '' })
        expect(off.host.querySelector('input[type="checkbox"]')!.hasAttribute('checked')).toBe(false)
    })
})

describe('NotificationToggle', () => {
    it('bind 와 onChange 를 함께 단다', async () => {
        const { host } = await render(NotificationToggle, {}, { notification: true })
        const input = host.querySelector('input[type="checkbox"]')!
        expect(input.hasAttribute('checked')).toBe(true)
        const args = JSON.parse(input.getAttribute('data-args-change')!)
        expect(args.bind.name).toBe(NOTIFICATION_TOGGLE_ACTION.set)
        expect(args.onChange.name).toBe(NOTIFICATION_TOGGLE_ACTION.change)
    })
})

describe('NullableTextColorToggle', () => {
    const props = { field: 'textScreenColor', labelKey: 'textBackgrounds', defaultColor: '#121212' }
    it('색이 없으면 체크 칸만(켜면 enable)', async () => {
        const { host } = await render(NullableTextColorToggle, props, { textScreenColor: null })
        expect(host.querySelector('input[type="color"]')).toBeNull()
        const input = host.querySelector('input[type="checkbox"]')!
        expect(input.hasAttribute('checked')).toBe(false)
        expect(JSON.parse(input.getAttribute('data-args-change')!).onChange).toEqual({ name: NULLABLE_TEXT_COLOR_TOGGLE_ACTION.enable, args: { field: 'textScreenColor' } })
        expect(host.textContent).toContain('Custom Text Screen Color')
    })
    it('색이 있으면 체크됨, 이름 숨김, 색 칸과 이름', async () => {
        const { host } = await render(NullableTextColorToggle, props, { textScreenColor: '#abcdef' })
        expect(host.querySelector('input[type="checkbox"]')!.hasAttribute('checked')).toBe(true)
        const color = host.querySelector('input[type="color"]')!
        expect(color.getAttribute('value')).toBe('#abcdef')
        expect(color.getAttribute('class')).toBe('style2 text-sm mr-2')
        expect(color.getAttribute('data-act-input')).toBe(NULLABLE_TEXT_COLOR_TOGGLE_ACTION.setColor)
        expect(JSON.parse(host.querySelector('input[type="checkbox"]')!.getAttribute('data-args-change')!).onChange.name).toBe(NULLABLE_TEXT_COLOR_TOGGLE_ACTION.clear)
        expect(host.querySelector('label')!.textContent).toBe('')
        expect(host.querySelector('div > span')!.textContent).toBe('Custom Text Screen Color')
    })
})
