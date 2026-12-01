import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createJsdomWindow } from '../../../adapters/render/jsdomWindow'
import { CUSTOM_GUI_SETTING_MENU_ACTION as G, customGuiSettingMenuLocalState } from '../../../app/actions/Setting/Pages/Display/CustomGUISettingMenuActions'
import { GLOBAL_LORE_BOOK_SETTINGS_ACTION } from '../../../app/actions/Setting/Pages/Misc/GlobalLoreBookSettingsActions'
import { GLOBAL_REGEX_ACTION } from '../../../app/actions/Setting/Pages/Misc/GlobalRegexActions'
import { HOTKEY_SETTINGS_ACTION as H } from '../../../app/actions/Setting/Pages/Misc/HotkeySettingsActions'
import { LOREBOOK_SETTING } from '../../../app/actions/SideBars/LoreBook/LoreBookSettingActions'
import { REGEX_LIST } from '../../../app/actions/SideBars/Scripts/RegexListActions'
import { Html } from '../../core'
import { languageFor } from '../../../shared/lang'
import { createTestView } from '../../core/view.testkit'
import { customComponents } from '../customComponents'
import { AccessibilitySettings } from './AccessibilitySettings'
import { AdvancedSettings } from './AdvancedSettings'
import { ChatFormatSettings } from './ChatFormatSettings'
import { Communities } from './Communities'
import { CustomGUISettingMenu } from './CustomGUISettingMenu'
import { FilesSettings } from './FilesSettings'
import { GlobalLoreBookSettings } from './GlobalLoreBookSettings'
import { GlobalRegex } from './GlobalRegex'
import { HotkeySettings } from './HotkeySettings'
import { LanguageSettings } from './LanguageSettings'

// 기대 HTML 은 원본 reference/src/lib/Setting/Pages/ 의 같은 이름 .svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewSettingMisc*.test.ts.
const win = createJsdomWindow()
const en = languageFor('en')

async function render(Component: (props: any, ctx: any) => Promise<Html>, props: Record<string, unknown>, db: Record<string, unknown> = {}, opts: { width?: number, prepare?: (t: ReturnType<typeof createTestView>) => void } = {}) {
    const t = createTestView({
        db: { language: 'en', hotkeys: [], loreBook: [{ name: 'Global A', data: [] }], loreBookPage: 0, globalscript: [], ...db } as never,
        client: opts.width === undefined ? undefined : { screenWidth: opts.width, screenHeight: 800, language: 'en-US', timeZone: 'UTC' },
    })
    opts.prepare?.(t)
    const got = (await Component(props, t.ctx)).html
    const host = (win.document as unknown as Document).createElement('div')
    host.innerHTML = got
    return { t, got, host }
}

describe('HotkeySettings', () => {
    const hotkeys = [{ key: 'r', ctrl: true, shift: false, action: 'reroll' }, { key: ' ', alt: true, action: 'send' }, { key: 'ß', action: 'edit' }]
    it('표: 줄마다 설명, 세 단추, 키 칸(SPACE 와 대문자)', async () => {
        const { host } = await render(HotkeySettings, {}, { hotkeys }, { width: 1024 })
        expect(host.querySelector('th')!.textContent).toBe('Hotkey')
        const rows = Array.from(host.querySelectorAll('tbody tr'))
        expect(rows.length).toBe(3)
        expect(rows[0].querySelector('td')!.textContent).toBe('Reroll')
        const buttons = Array.from(rows[0].querySelectorAll('button'))
        expect(buttons.map((b) => [b.textContent, b.getAttribute('data-act'), b.className])).toEqual([
            ['Ctrl', H.toggleCtrl, 'text-textcolor'],
            ['Shift', H.toggleShift, 'text-textcolor2'],
            ['Alt', H.toggleAlt, 'text-textcolor2'],
        ])
        expect(buttons[1].getAttribute('data-args')).toBe('{"index":0}')
        const keys = rows.map((r) => r.querySelector('input')!.getAttribute('value'))
        expect(keys).toEqual(['R', 'SPACE', 'SS'])
        const input = rows[1].querySelector('input')!
        expect(input.className).toBe('bg-bgcolor border-none w-16')
        expect(input.getAttribute('data-act-keydown')).toBe(H.setKey)
        expect(input.getAttribute('data-fields-keydown')).toBe('key')
        expect(input.hasAttribute('data-prevent-keydown')).toBe(true)
    })
    it('화면 너비가 768 보다 작으면 안내 글', async () => {
        const { host } = await render(HotkeySettings, {}, { hotkeys }, { width: 500 })
        expect(host.querySelector('table')).toBeNull()
        expect(host.querySelector('span.text-red-500')!.textContent).toBe(en.screenTooSmall)
    })
})

describe('GlobalLoreBookSettings', () => {
    it('제목, 로어북 이름 단추, 로어북 본문 자리', async () => {
        const { host } = await render(GlobalLoreBookSettings, { loreBookSetting: async () => new Html('<i>[본문]</i>'), bindOpenLoreList: { name: 'x/P.svelte#open' } })
        expect(host.querySelector('h2')!.textContent).toContain(en.globalLoreBook)
        const button = host.querySelector('button.mt-4')!
        expect(button.textContent).toBe('Global A')
        expect(button.getAttribute('data-act')).toBe(GLOBAL_LORE_BOOK_SETTINGS_ACTION.openList)
        expect(JSON.parse(button.getAttribute('data-args')!)).toEqual({ bind: { name: 'x/P.svelte#open' } })
        expect(host.querySelector('i')!.textContent).toBe('[본문]')
    })
    it('본문(LoreBookSetting)은 실제 화면이 그린다', async () => {
        const { host } = await render(GlobalLoreBookSettings, {})
        expect(host.innerHTML).toContain('<!--r:' + LOREBOOK_SETTING)
    })
})

describe('GlobalRegex', () => {
    it('제목, 목록 자리, 단추 셋', async () => {
        const { host } = await render(GlobalRegex, { regexList: async () => new Html('<i>[목록]</i>') })
        expect(host.querySelector('h2')!.textContent).toContain(en.globalRegexScript)
        expect(host.querySelector('i')!.textContent).toBe('[목록]')
        expect(Array.from(host.querySelectorAll('button.cursor-pointer')).map((b) => b.getAttribute('data-act'))).toEqual([
            GLOBAL_REGEX_ACTION.add, GLOBAL_REGEX_ACTION.exportRegexScripts, GLOBAL_REGEX_ACTION.importRegexScripts,
        ])
    })
    it('목록(RegexList)은 실제 화면이 전역 정규식 목록을 그린다', async () => {
        const { host } = await render(GlobalRegex, {})
        expect(host.innerHTML).toContain('<!--r:' + REGEX_LIST)
    })
})

describe('Communities', () => {
    it('세 단추는 주소를 여는 브라우저 일(data-client)이다', async () => {
        const { host } = await render(Communities, {})
        expect(host.querySelector('h2')!.textContent).toBe('Community')
        const buttons = Array.from(host.querySelectorAll('button'))
        expect(buttons.map((b) => [b.textContent, b.getAttribute('data-client'), b.getAttribute('data-client-arg'), b.hasAttribute('data-act')])).toEqual([
            ['Github', 'open-url', 'https://github.com/kwaroran/RisuAI', false],
            ['Discord', 'open-url', 'https://discord.gg/JzP8tB9ZK8', false],
            ['Support Project', 'open-url', 'https://www.patreon.com/RisuAI', false],
        ])
    })
})

describe('FilesSettings', () => {
    it('제목만(Google Drive 백업 단추는 제외한 기능)', async () => {
        const { host } = await render(FilesSettings, {})
        expect(host.querySelector('h2')!.textContent).toBe('Files')
        expect(host.querySelectorAll('button').length).toBe(0)
    })
})

describe('항목 목록만 그리는 쪽', () => {
    // 사용자 정의 항목의 자리는 이 시험이 보지 않는다(Display·Advanced 폴더의 시험이 컴포넌트마다 본다). 자리표시로 바꿔 둔다.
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
    it('AccessibilitySettings 는 사용자 지정 사이드바 단추 자리를 이름→화면 함수 표로 부른다', async () => {
        const { got } = await render(AccessibilitySettings, {})
        expect(got).toContain('<i>[CustomSidebarConfig]</i>')
    })
    it('AccessibilitySettings, ChatFormatSettings 는 항목을 그린다', async () => {
        for (const Page of [AccessibilitySettings, ChatFormatSettings]) {
            const { host } = await render(Page, {})
            expect(host.children.length).toBeGreaterThan(0)
        }
    })
    it('LanguageSettings 는 번역 프리셋 자리를, AdvancedSettings 는 고급 설정의 사용자 정의 자리를 이름→화면 함수 표로 부른다', async () => {
        const language = await render(LanguageSettings, {}, { translator: 'ko', translatorType: 'llm' })
        expect(language.got).toContain('<i>[TranslatorPresetSettings]</i>')
        const advanced = await render(AdvancedSettings, {})
        expect(Array.from(advanced.host.querySelectorAll('i')).map((i) => i.textContent)).toEqual(
            expect.arrayContaining(['[BanCharacterSetSettings]', '[CustomModelsSettings]', '[SettingsExportButtons]']),
        )
    })
})

describe('CustomGUISettingMenu', () => {
    const rootOf = (host: Element) => host.querySelector('[role="option"]')!

    it('처음: 바탕 칸(고른 칸)과 Menu 단추', async () => {
        const { host } = await render(CustomGUISettingMenu, {})
        const root = rootOf(host)
        expect(root.getAttribute('class')).toBe('w-full h-full relative flex p-4 border border-blue-500')
        expect(root.getAttribute('tabindex')).toBe('0')
        expect(root.getAttribute('data-act')).toBe(G.selectRoot)
        expect(root.hasAttribute('data-prevent-contextmenu')).toBe(true)
        expect(root.children.length).toBe(0)
        const menu = host.querySelector('button.absolute')!
        expect(menu.textContent).toBe('Menu')
        expect(menu.getAttribute('data-act')).toBe(G.toggleMenu)
    })
    it('메뉴를 열면 탭 셋과 본문(Component 목록)', async () => {
        const { host } = await render(CustomGUISettingMenu, {}, {}, { prepare: (t) => { customGuiSettingMenuLocalState(t.session.local).menuOpen.set(true) } })
        expect(host.querySelector('button.absolute')).toBeNull()
        const menu = host.querySelector('div.w-138')!
        const tabs = Array.from(menu.querySelectorAll(':scope > div.flex > button'))
        expect(tabs.map((b) => [b.textContent, b.className.includes('text-gray-500')])).toEqual([['Component', false], ['Container', true], ['Help', true]])
        const adds = Array.from(menu.querySelectorAll(':scope > button'))
        expect(adds.map((b) => b.textContent)).toEqual(['fullWidthChat', 'fixedWidthChat', 'sideBarWithCharacter', 'sideBarWithoutCharacter'])
        expect(JSON.parse(adds[2].getAttribute('data-args')!)).toEqual({ kind: 'component', index: 2 })
    })
    it('Container 탭과 Help 탭', async () => {
        const container = await render(CustomGUISettingMenu, {}, {}, { prepare: (t) => { const s = customGuiSettingMenuLocalState(t.session.local); s.menuOpen.set(true); s.subMenu.set(1) } })
        expect(Array.from(container.host.querySelectorAll('div.w-138 > button')).map((b) => b.textContent)).toEqual(['leftToRightContainer', 'topToBottomContainer', 'centeredleftToRightContainer', 'centeredTopToBottomContainer'])
        const help = await render(CustomGUISettingMenu, {}, {}, { prepare: (t) => { const s = customGuiSettingMenuLocalState(t.session.local); s.menuOpen.set(true); s.subMenu.set(2) } })
        expect(Array.from(help.host.querySelectorAll('div.w-138 > p')).map((p) => p.textContent)).toEqual([
            'Left click to select, Right click to delete',
            'Press a component/container in the menu to add it to the selected container',
        ])
    })
    it('칸은 원본 renderTree 의 DOM 모양: 자식 칸들 뒤에 type 글, x-tree, 고른 칸의 class', async () => {
        const { host } = await render(CustomGUISettingMenu, {}, {}, {
            prepare: (t) => {
                const s = customGuiSettingMenuLocalState(t.session.local)
                s.tree.nodes.push({ type: 'leftToRightContainer', name: 'div', class: ['flex', 'flex-row', 'flex-1'], children: [{ type: 'fullWidthChat', name: 'component', class: ['flex', 'flex-col', 'flex-1'], children: [] }] })
                s.selectedContatiner.set('0.0')
            },
        })
        expect(rootOf(host).getAttribute('class')).toBe('w-full h-full relative flex p-4 border')
        const outer = host.querySelector('div[x-tree="0"]')!
        expect(outer.getAttribute('class')).toBe('flex flex-row flex-1 bg-gray-200/50 border-2 border-gray-400 relative p-4 z-20')
        const inner = outer.querySelector('component[x-tree="0.0"]')!
        expect(inner.getAttribute('class')).toBe('flex flex-col flex-1 bg-blue-200/50 border-2 border-blue-400 relative p-4 z-20')
        // 자식 칸 다음에 type 글(p)이 온다
        expect(Array.from(outer.children).map((c) => c.tagName.toLowerCase())).toEqual(['component', 'p'])
        expect(outer.lastElementChild!.getAttribute('class')).toBe('absolute top-0 left-0 bg-white p-1 text-black')
        expect(inner.lastElementChild!.getAttribute('class')).toBe('absolute top-0 left-0 bg-blue-200 p-1 text-black')
        expect(inner.lastElementChild!.textContent).toBe('fullWidthChat')
        expect(inner.getAttribute('data-act-mouseup')).toBe(G.mouseupNode)
        expect(inner.getAttribute('data-args-mouseup')).toBe('{"chain":"0.0"}')
        expect(inner.getAttribute('data-fields-mouseup')).toBe('button')
        expect(inner.hasAttribute('data-prevent-mouseup')).toBe(true)
        expect(inner.hasAttribute('data-stop-mouseup')).toBe(true)
        expect(inner.hasAttribute('data-prevent-contextmenu')).toBe(true)
        expect(inner.hasAttribute('data-stop-contextmenu')).toBe(true)
    })
    it('type 이 custom 인 칸은 class 와 자식만 단다', async () => {
        const { host } = await render(CustomGUISettingMenu, {}, {}, {
            prepare: (t) => { customGuiSettingMenuLocalState(t.session.local).tree.nodes.push({ type: 'custom', name: 'div', class: ['a', 'b'], children: [] }) },
        })
        expect(rootOf(host).innerHTML).toBe('<div class="a b"></div>')
    })
    it('요소 이름이 이상하면 던진다', async () => {
        await expect(render(CustomGUISettingMenu, {}, {}, {
            prepare: (t) => { customGuiSettingMenuLocalState(t.session.local).tree.nodes.push({ type: 'x', name: 'div onclick=alert(1)', class: [], children: [] }) },
        })).rejects.toThrow('요소 이름이 틀렸다')
    })
})
