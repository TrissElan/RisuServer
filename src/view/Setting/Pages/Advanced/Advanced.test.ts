import { describe, expect, it } from 'vitest'
import { createJsdomWindow } from '../../../../adapters/render/jsdomWindow'
import { BAN_CHARACTER_SET_SETTINGS_ACTION, characterSets } from '../../../../app/actions/Setting/Pages/Advanced/BanCharacterSetSettingsActions'
import { CUSTOM_MODELS_SETTINGS_ACTION as M } from '../../../../app/actions/Setting/Pages/Advanced/CustomModelsSettingsActions'
import { CUSTOM_SIDEBAR_CONFIG_BUTTON_ACTION } from '../../../../app/actions/Setting/Pages/Advanced/CustomSidebarConfigButtonActions'
import { SETTINGS_EXPORT_BUTTONS_ACTION } from '../../../../app/actions/Setting/Pages/Advanced/SettingsExportButtonsActions'
import { TRANSLATOR_PRESET_SETTINGS_ACTION as T } from '../../../../app/actions/Setting/Pages/Language/TranslatorPresetSettingsActions'
import { ACCORDION_ACTION, accordionLocalState } from '../../../../app/actions/UI/AccordionActions'
import { languageFor } from '../../../../shared/lang'
import { createTestView } from '../../../core/view.testkit'
import { BanCharacterSetSettings } from './BanCharacterSetSettings'
import { CustomModelsSettings } from './CustomModelsSettings'
import { CustomSidebarConfigButton } from './CustomSidebarConfigButton'
import { SettingsExportButtons } from './SettingsExportButtons'
import { TranslatorPresetSettings } from '../Language/TranslatorPresetSettings'
import { customModelsLocalState } from '../../../../app/actions/Setting/Pages/Advanced/CustomModelsSettingsActions'

// 기대 HTML 은 원본 reference/src/lib/Setting/Pages/Advanced/*.svelte 와 Language/TranslatorPresetSettings.svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewSettingMiscAdvanced.test.ts.
const win = createJsdomWindow()
const en = languageFor('en')

const MODELS = () => [
    { id: 'xcustom:::aaa', internalId: 'gpt-x', url: 'https://a.test', tokenizer: 1, format: 0, key: 'k1', name: 'Model A', params: 'a=1', flags: [0, 8] },
    { id: 'xcustom:::bbb', internalId: '', url: '', tokenizer: 0, format: 2, key: '', name: '', params: '', flags: [] },
]

async function render(Component: (props: any, ctx: any) => Promise<{ html: string }>, props: Record<string, unknown>, db: Record<string, unknown> = {}, prepare?: (t: ReturnType<typeof createTestView>) => void) {
    const t = createTestView({ db: { language: 'en', banCharacterset: [], customModels: MODELS(), ...db } as never, client: { screenWidth: 1280, screenHeight: 800, language: 'en-US', timeZone: 'UTC' } })
    prepare?.(t)
    const got = (await Component(props, t.ctx)).html
    const host = (win.document as unknown as Document).createElement('div')
    host.innerHTML = got
    return { t, got, host }
}

describe('BanCharacterSetSettings', () => {
    it('접힌 칸의 머리 단추', async () => {
        const { host } = await render(BanCharacterSetSettings, {})
        const header = host.querySelector('button')!
        expect(header.textContent).toContain(en.banCharacterset)
        expect(header.getAttribute('data-act')).toBe(ACCORDION_ACTION.toggle)
        expect(host.querySelectorAll('button').length).toBe(1)
    })
    it('펼치면 문자 집합 단추 열여덟 개. 금지한 것만 primary', async () => {
        const { host } = await render(BanCharacterSetSettings, {}, { banCharacterset: ['Hani'] }, (t) => {
            accordionLocalState(t.session.local, encodeURIComponent(en.banCharacterset)).open.set(true)
        })
        const buttons = Array.from(host.querySelectorAll('button[data-act^="lib/Setting/Pages/Advanced"]'))
        expect(buttons.length).toBe(characterSets.length)
        expect(buttons.map((b) => JSON.parse(b.getAttribute('data-args')!).set)).toEqual([...characterSets])
        expect(buttons.every((b) => b.getAttribute('data-act') === BAN_CHARACTER_SET_SETTINGS_ACTION.toggle)).toBe(true)
        const hani = buttons[1]
        expect(hani.textContent).toMatch(/^Han \(汉漢\)$/)
        expect(hani.className).toContain('bg-darkbutton')
        expect(buttons[0].className).toContain('bg-transparent')
        expect(buttons[0].textContent).toBe('Latin (ABC)')
    })
})

describe('CustomSidebarConfigButton', () => {
    it('단추 하나', async () => {
        const { host } = await render(CustomSidebarConfigButton, {})
        expect(host.children.length).toBe(1)
        expect(host.firstElementChild!.getAttribute('data-act')).toBe(CUSTOM_SIDEBAR_CONFIG_BUTTON_ACTION.open)
        expect(host.textContent).toBe(en.customSidebarConfig)
    })
})

describe('SettingsExportButtons', () => {
    it('단추 셋(mt-4)', async () => {
        const { host } = await render(SettingsExportButtons, {})
        const buttons = Array.from(host.querySelectorAll('button'))
        expect(buttons.map((b) => [b.textContent, b.getAttribute('data-act')])).toEqual([
            ['Show Request Logs', SETTINGS_EXPORT_BUTTONS_ACTION.showLog],
            ['Show Statistics', SETTINGS_EXPORT_BUTTONS_ACTION.showStatistics],
            ['Export Settings for Bug Report', SETTINGS_EXPORT_BUTTONS_ACTION.exportSettings],
        ])
        expect(buttons.every((b) => b.className.includes('mt-4'))).toBe(true)
    })
})

describe('CustomModelsSettings', () => {
    it('접힌 모델 목록: 머리 단추의 이름, 위·아래·지우기, 추가 단추', async () => {
        const { host, got } = await render(CustomModelsSettings, { noAccordion: true })
        const rows = Array.from(host.querySelectorAll(':scope > div'))
        expect(rows.length).toBe(3)
        const head = rows[0].querySelector('risu-el[data-tag="button"]')!
        expect(head.getAttribute('data-act')).toBe(M.toggleOpen)
        expect(head.getAttribute('data-args')).toBe('{"id":"xcustom:::aaa"}')
        expect(head.querySelector('span.text-left')!.textContent).toBe('Model A')
        expect(rows[1].querySelector('span.text-left')!.textContent).toBe('')
        // 원본의 머리 button 안 Button 셋을 중첩 요소 규약으로 보존한다. 브라우저는 risu-el 을 진짜 button 으로 바꾼다.
        const inner = Array.from(head.querySelectorAll('div.flex.items-center.gap-1 > button'))
        expect(inner.map((b) => b.getAttribute('data-act'))).toEqual([M.moveUp, M.moveDown, M.remove])
        expect(inner.every((b) => b.hasAttribute('data-stop'))).toBe(true)
        expect(got).toContain('<risu-el data-tag="button"')
        expect(rows[2].querySelector('button')!.getAttribute('data-act')).toBe(M.add)
        expect(host.querySelector('input')).toBeNull()
    })
    it('펼친 모델의 칸: 글 칸, 선택, 플래그', async () => {
        const { host } = await render(CustomModelsSettings, { noAccordion: true }, {}, (t) => {
            customModelsLocalState(t.session.local).openedModels.set(new Set(['xcustom:::aaa']))
        })
        const texts = Array.from(host.querySelectorAll('input[type="text"]'))
        expect(texts.map((i) => i.getAttribute('value'))).toEqual(['Model A', 'gpt-x', 'https://a.test', 'k1'])
        expect(texts.map((i) => JSON.parse(i.getAttribute('data-args-input')!).field)).toEqual(['name', 'internalId', 'url', 'key'])
        const selects = Array.from(host.querySelectorAll('select'))
        expect(selects.length).toBe(2)
        expect(selects[0].querySelectorAll('option').length).toBe(16)
        expect(selects[0].querySelector('option[selected]')!.getAttribute('value')).toBe('1')
        expect(selects[1].querySelectorAll('option').length).toBe(15)
        expect(selects[1].querySelector('option[selected]')!.getAttribute('value')).toBe('0')
        expect(selects[0].getAttribute('data-act-change')).toBe(M.setTokenizer)
        expect(host.querySelector('[contenteditable], textarea')).toBeTruthy()
    })
    it('플래그 칸을 펼치면 단추 스물넷, 켜진 것만 primary', async () => {
        const { host } = await render(CustomModelsSettings, { noAccordion: true }, {}, (t) => {
            customModelsLocalState(t.session.local).openedModels.set(new Set(['xcustom:::aaa']))
            accordionLocalState(t.session.local, encodeURIComponent('customModelFlags:xcustom:::aaa')).open.set(true)
        })
        const flags = Array.from(host.querySelectorAll('button[data-act="' + M.toggleFlag + '"]'))
        expect(flags.length).toBe(24)
        const on = flags.filter((b) => b.className.includes('bg-darkbutton')).map((b) => b.textContent)
        expect(on).toEqual(['hasImageInput', 'hasStreaming'])
        expect(JSON.parse(flags[2].getAttribute('data-args')!)).toEqual({ index: 0, id: 'xcustom:::aaa', flag: 2 })
    })
    it('접이식 칸으로 감싼다(noAccordion 이 아닐 때)', async () => {
        const { host } = await render(CustomModelsSettings, {})
        expect(host.querySelector('button')!.textContent).toContain(en.customModels)
        expect(host.querySelector('button')!.getAttribute('data-act')).toBe(ACCORDION_ACTION.toggle)
    })
})

describe('TranslatorPresetSettings', () => {
    const presets = () => [{ name: 'Default', prompt: 'p0', maxResponse: 500 }, { name: 'Second', prompt: 'p1', maxResponse: 100 }]
    it('select 의 option 과 고른 것, 단추 다섯, 편집 칸', async () => {
        const { host } = await render(TranslatorPresetSettings, {}, { translatorPresets: presets(), translatorPresetId: 1 })
        const select = host.querySelector('select')!
        expect(select.getAttribute('data-act-change')).toBe(T.selectPreset)
        expect(Array.from(select.querySelectorAll('option')).map((o) => [o.getAttribute('value'), o.textContent, o.hasAttribute('selected')])).toEqual([['0', 'Default', false], ['1', 'Second', true]])
        const buttons = Array.from(host.querySelectorAll('button[data-act^="lib/Setting/Pages/Language"]'))
        expect(buttons.map((b) => b.getAttribute('data-act'))).toEqual([T.add, T.rename, T.remove, T.exportPreset, T.importPreset])
        expect(host.querySelector('input[type="number"]')!.getAttribute('value')).toBe('100')
        expect(host.querySelector('input[type="number"]')!.getAttribute('max')).toBe('2048')
        expect(host.querySelector('[data-act-input="' + T.setPrompt + '"], [data-act="' + T.setPrompt + '"], textarea')).toBeTruthy()
        expect(host.textContent).toContain(en.translatorPrompt)
    })
    it('고른 프리셋이 없으면 편집 칸이 없다', async () => {
        const { host } = await render(TranslatorPresetSettings, {}, { translatorPresets: presets(), translatorPresetId: 5 })
        expect(host.querySelector('input[type="number"]')).toBeNull()
    })
})
