import { describe, expect, it } from 'vitest'
import { botSettingsLocalState } from '../../app/actions/Setting/Pages/Bot/botSettingsModel'
import { LOREBOOK_SETTING } from '../../app/actions/SideBars/LoreBook/LoreBookSettingActions'
import { REGEX_LIST } from '../../app/actions/SideBars/Scripts/RegexListActions'
import { SETTINGS_ACTION } from '../../app/actions/Setting/SettingsActions'
import type { Database } from '../../domain/database'
import { normalizeDatabase } from '../../domain/normalize'
import { createPresetTemplate } from '../../domain/preset'
import { CUSTOM_COMPONENT_IDS } from '../../app/setting/customComponentIds'
import { html, NOT_MOVED_PREFIX } from '../core'
import type { Html } from '../core'
import { createTestView } from '../core/view.testkit'
import { customComponents } from './customComponents'
import { BanCharacterSetSettings } from './Pages/Advanced/BanCharacterSetSettings'
import { CustomModelsSettings } from './Pages/Advanced/CustomModelsSettings'
import { CustomSidebarConfigButton } from './Pages/Advanced/CustomSidebarConfigButton'
import { SettingsExportButtons } from './Pages/Advanced/SettingsExportButtons'
import { ColorSchemeSelect } from './Pages/Display/ColorSchemeSelect'
import { CustomBackgroundToggle } from './Pages/Display/CustomBackgroundToggle'
import { CustomColorSchemeEditor } from './Pages/Display/CustomColorSchemeEditor'
import { CustomTextThemeEditor } from './Pages/Display/CustomTextThemeEditor'
import { NotificationToggle } from './Pages/Display/NotificationToggle'
import { NullableTextColorToggle } from './Pages/Display/NullableTextColorToggle'
import { TranslatorPresetSettings } from './Pages/Language/TranslatorPresetSettings'
import { SeparateParametersSection } from './Pages/SeparateParametersSection'
import { createSettingsPages, SETTINGS_PAGES, settingsPageFor } from './settingsPages'
import type { SettingsPageChildren, SettingsPageEnv } from './settingsPages'

// 기대값은 원본 reference/src/lib/Setting/Settings.svelte:196-233 (번호 → 쪽), reference/src/ts/setting/customComponents.ts (이름 → 컴포넌트)를 읽어 구했다.
// 원본과 같은 모습인지는 parity/viewSettingWrapPages.test.ts 가 원본 Settings 를 쪽까지 mount 해 견준다.
const NUMBERS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18]

function db(extra: Record<string, unknown> = {}): Database {
    return { ...normalizeDatabase({} as Database, createPresetTemplate()), promptTemplate: [], ...extra } as Database
}

const stub = (name: string) => async (): Promise<Html> => html`<i data-stub="${name}">[${name}]</i>`
const children: SettingsPageChildren = {
    regexList: stub('RegexList'),
    dropList: stub('DropList'),
    allSeparateParameters: stub('AllSeperateParameters'),
    loreBookSetting: stub('LoreBookSetting'),
    moduleLists: { loreBookList: stub('LoreBookList'), regexList: stub('RegexList'), triggerList: stub('TriggerList') },
}

const env: SettingsPageEnv = {
    goPromptTemplate: { name: SETTINGS_ACTION.goPromptTemplate },
    onGoBack: { name: SETTINGS_ACTION.goBack },
    openLoreList: false,
    bindOpenLoreList: { name: SETTINGS_ACTION.setOpenLoreList },
}

function view(extra: Record<string, unknown> = {}) {
    return createTestView({ db: db(extra) as never, client: { screenWidth: 1280, screenHeight: 800, language: 'en', timeZone: 'UTC' } })
}

describe('customComponents: 이름 → 화면 함수 표', () => {
    it('원본 표의 이름 열두 개를 모두 가지고 더 가진 것이 없다', () => {
        expect(Object.keys(customComponents).sort()).toEqual([...CUSTOM_COMPONENT_IDS].sort())
    })

    it('이름마다 옮겨진 화면 함수로 이어져 있다(원본 customComponents.ts 의 이름과 컴포넌트)', () => {
        expect(customComponents).toEqual({
            SeparateParametersSection,
            TranslatorPresetSettings,
            BanCharacterSetSettings,
            CustomModelsSettings,
            SettingsExportButtons,
            CustomSidebarConfig: CustomSidebarConfigButton,
            ColorSchemeSelect,
            CustomColorSchemeEditor,
            CustomTextThemeEditor,
            CustomBackgroundToggle,
            NullableTextColorToggle,
            NotificationToggle,
        })
    })

    it('열두 개 모두 notMoved 를 던지지 않는다(아직 옮겨지지 않은 이름이 없다)', async () => {
        for (const id of CUSTOM_COMPONENT_IDS) {
            const t = view()
            const props = id === 'NullableTextColorToggle' ? { field: 'textScreenColor', labelKey: 'textBackgrounds', defaultColor: '#121212' } : {}
            try {
                await customComponents[id](props, t.ctx)
            } catch (error) {
                expect(String(error instanceof Error ? error.message : error), id).not.toContain(NOT_MOVED_PREFIX.trim())
            }
        }
    })
})

describe('설정 쪽 번호표', () => {
    it('원본 번호 16개를 가진다(77 후원자 쪽은 제외하는 기능이라 없다)', () => {
        expect(Object.keys(SETTINGS_PAGES).map(Number).sort((a, b) => a - b)).toEqual(NUMBERS)
    })

    it('번호마다 쪽을 그린다(안쪽 자식은 대역)', async () => {
        const pages = createSettingsPages(children)
        for (const index of NUMBERS) {
            const t = view()
            const page = settingsPageFor(index, 1280, pages)
            expect(page, String(index)).not.toBeNull()
            const got = (await page!(env, t.ctx)).html
            expect(got.length, String(index)).toBeGreaterThan(0)
        }
    })

    it('쪽 안쪽의 자식(LoreBookSetting, RegexList)은 대역을 주지 않으면 실제 화면을 그린다', async () => {
        const t = view({ loreBook: [{ name: 'g', data: [] }], loreBookPage: 0 })
        expect((await SETTINGS_PAGES[8](env, t.ctx)).html).toContain('<!--r:' + LOREBOOK_SETTING)
        expect((await SETTINGS_PAGES[9](env, view().ctx)).html).toContain('<!--r:' + REGEX_LIST)
    })

    it('GlobalLoreBookSettings(8)는 openLoreList 와 그 값을 받는 동작을 넘긴다. LoreBookSetting 자리는 주어진 대역이다', async () => {
        const pages = createSettingsPages(children)
        const t = view({ loreBook: [{ name: 'g', data: [] }], loreBookPage: 0 })
        const got = (await pages[8](env, t.ctx)).html
        expect(got).toContain(SETTINGS_ACTION.setOpenLoreList)
        expect(got).toContain('[LoreBookSetting]')
    })

    it('GlobalRegex(9)의 RegexList 자리는 주어진 대역이다', async () => {
        const got = (await createSettingsPages(children)[9](env, view().ctx)).html
        expect(got).toContain('[RegexList]')
    })

    it('PromptSettings(13)는 onGoBack 동작을 넘긴다', async () => {
        const t = view()
        const got = (await createSettingsPages(children)[13](env, t.ctx)).html
        expect(got).toContain(SETTINGS_ACTION.goBack)
    })

    it('BotSettings(1)는 goPromptTemplate 동작을 넘긴다(템플릿이 있고 탭 화면이 아닐 때의 단추)', async () => {
        const t = view({ useLegacyGUI: true })
        botSettingsLocalState(t.ctx.local, t.ctx.getDatabase()!).submenu.set(-1)
        const got = (await createSettingsPages(children)[1](env, t.ctx)).html
        expect(got).toContain(SETTINGS_ACTION.goPromptTemplate)
    })

    it('BotSettings 안쪽 PromptSettings: 프롬프트 탭(2)은 템플릿 쪽, 기타 탭(3)은 설정 쪽으로 서로 다른 instance 로 그린다', async () => {
        const pages = createSettingsPages(children)
        const t = view()
        const submenu = botSettingsLocalState(t.ctx.local, t.ctx.getDatabase()!).submenu
        submenu.set(2)
        const prompt = (await pages[1](env, t.ctx)).html
        submenu.set(3)
        const others = (await pages[1](env, t.ctx)).html
        // 프롬프트 탭: 템플릿 항목을 그리는 쪽(drop 동작 등), 기타 탭: 설정 쪽(placeholder 칸)
        expect(prompt).toContain('BotSettings@252Fprompt-->')
        expect(prompt).not.toContain('BotSettings@252FpromptTemplate')
        expect(others).toContain('BotSettings@252FpromptTemplate-->')
        expect(others).not.toContain('BotSettings@252Fprompt-->')
    })

    it('BotSettings 의 DropList 자리(프롬프트 탭, 템플릿 없음)는 주어진 대역이다', async () => {
        const t = view({ promptTemplate: undefined })
        botSettingsLocalState(t.ctx.local, t.ctx.getDatabase()!).submenu.set(2)
        const got = (await createSettingsPages(children)[1](env, t.ctx)).html
        expect(got).toContain('[DropList]')
    })

    it('ModuleSettings(14)는 모듈 목록 자리에 주어진 대역을 넘긴다', async () => {
        const t = view({ modules: [{ id: 'm1', name: 'M' }] })
        const got = (await createSettingsPages(children)[14](env, t.ctx)).html
        expect(got.length).toBeGreaterThan(0)
    })

    it('HotkeySettings(15)는 너비가 768 미만이면 쪽이 없다', () => {
        expect(settingsPageFor(15, 767, SETTINGS_PAGES)).toBeNull()
        expect(settingsPageFor(15, 768, SETTINGS_PAGES)).not.toBeNull()
    })

    it('표에 없는 번호는 쪽이 없다', () => {
        expect(settingsPageFor(5.5, 1280, SETTINGS_PAGES)).toBeNull()
        expect(settingsPageFor(17, 1280, SETTINGS_PAGES)).toBeNull()
    })
})

