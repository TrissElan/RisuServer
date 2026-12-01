import { describe, expect, it } from 'vitest'
import { createJsdomWindow } from '../../../../adapters/render/jsdomWindow'
import { MODULE_CHAT_MENU_ACTION as C } from '../../../../app/actions/Setting/Pages/Module/ModuleChatMenuActions'
import { MODULE_MENU, MODULE_MENU_ACTION as M, moduleMenuLocalState } from '../../../../app/actions/Setting/Pages/Module/ModuleMenuActions'
import { MODULE_SETTINGS, MODULE_SETTINGS_ACTION as A, moduleSettingsLocalState } from '../../../../app/actions/Setting/Pages/Module/ModuleSettingsActions'
import type { RisuModule } from '../../../../domain/module'
import { languageFor } from '../../../../shared/lang'
import { Html } from '../../../core'
import { REGEX_LIST } from '../../../../app/actions/SideBars/Scripts/RegexListActions'
import { createTestView } from '../../../core/view.testkit'
import { ModuleChatMenu } from './ModuleChatMenu'
import { ModuleMenu } from './ModuleMenu'
import { ModuleSettings } from './ModuleSettings'
import { sortModules } from './sortModules'

// 기대 HTML 은 원본 reference/src/lib/Setting/Pages/Module/ 의 같은 이름 .svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewSettingModule.test.ts.
const win = createJsdomWindow()
const en = languageFor('en')

const mod = (id: string, name: string, extra: Partial<RisuModule> = {}): RisuModule => ({ id, name, description: `${name} desc`, ...extra })

function view(db: Record<string, unknown>, selectedCharID = -1) {
    const t = createTestView({ db: { language: 'en', modules: [], enabledModules: [], ...db } as never })
    t.session.stores.selectedCharID.set(selectedCharID)
    return t
}

async function render(t: ReturnType<typeof view>, component: (props: any, ctx: any) => Promise<Html>, props: Record<string, unknown> = {}) {
    const got = (await component(props, t.ctx)).html
    const host = (win.document as unknown as Document).createElement('div')
    host.innerHTML = got
    return { got, host }
}

const stub = (name: string) => async () => new Html(`<i>[${name}]</i>`)
const lists = { loreBookList: stub('Lore'), regexList: stub('Regex'), triggerList: stub('Trigger') }

describe('sortModules', () => {
    const list = [mod('1', 'beta'), mod('2', 'Alpha'), mod('3', 'gamma')]
    it('검색어가 비면 전부, 있으면 이름에 들어 있는 것(대소문자 무시)만 이름순으로', () => {
        expect(sortModules([...list], '', 'en').map((m) => m.id)).toEqual(['2', '1', '3'])
        expect(sortModules([...list], 'A', 'en').map((m) => m.id)).toEqual(['2', '1', '3'])
        expect(sortModules([...list], 'gam', 'en').map((m) => m.id)).toEqual(['3'])
        expect(sortModules([...list], 'zzz', 'en')).toEqual([])
    })
    it('틀린 언어 이름이어도 던지지 않는다', () => {
        expect(sortModules([...list], '', 'not a language!!').map((m) => m.id)).toEqual(['2', '1', '3'])
    })
})

describe('ModuleSettings 목록', () => {
    it('모듈이 없으면 안내 글과 아래 단추 넷', async () => {
        const { host } = await render(view({}), ModuleSettings)
        expect(host.querySelector('h2')!.textContent).toBe(en.modules)
        expect(host.querySelector('.text-textcolor2.p-3')!.textContent).toBe(en.noModules)
        const bottom = Array.from(host.querySelectorAll('div.flex.mr-2.mt-4 button')).map((b) => b.getAttribute('data-act'))
        expect(bottom).toEqual([A.add, A.toggleCharConversion, A.importMcp, A.importModule])
    })
    it('줄: 이름순, MCP 아이콘과 막힌 단추, 켜진 것 파랑, 이름공간으로 켜진 것 호박색, 설명 없음 글', async () => {
        const modules = [
            mod('b', 'beta', { namespace: 'ns-b' }),
            mod('a', 'Alpha'),
            mod('c', 'Gamma', { mcp: { url: 'internal:dice' }, description: '' }),
        ]
        const { host } = await render(view({ modules, enabledModules: ['a'], moduleIntergration: 'x, ns-b' }), ModuleSettings)
        const names = Array.from(host.querySelectorAll('span.text-lg')).map((s) => s.textContent)
        expect(names).toEqual(['Alpha', 'beta', 'Gamma'])
        const global = Array.from(host.querySelectorAll('.grow.flex.justify-end > button:first-child')).map((b) => b.className)
        expect(global).toEqual(['mr-2 cursor-pointer text-blue-500', 'text-amber-500 hover:text-green-500 mr-2 cursor-pointer', 'text-textcolor2 hover:text-green-500 mr-2 cursor-pointer'])
        const gamma = host.querySelectorAll('.grow.flex.justify-end')[2]
        expect(Array.from(gamma.querySelectorAll('button')).map((b) => [b.className, b.hasAttribute('data-act')])).toEqual([
            ['text-textcolor2 hover:text-green-500 mr-2 cursor-pointer', true],
            ['text-textcolor2 mr-2 cursor-not-allowed', false],
            ['text-textcolor2 mr-2 cursor-not-allowed', false],
            ['text-textcolor2 hover:text-green-500 mr-2 cursor-pointer', true],
        ])
        expect(host.querySelectorAll('svg.lucide-waypoints').length).toBe(2)
        expect(Array.from(host.querySelectorAll('.mt-1.mb-3 span')).map((s) => s.textContent)).toEqual(['Alpha desc', 'beta desc', 'No description provided'])
        const alpha = host.querySelectorAll('.grow.flex.justify-end')[0]
        expect(Array.from(alpha.querySelectorAll('button')).map((b) => b.getAttribute('data-act'))).toEqual([A.toggleEnabled, A.exportModule, A.edit, A.remove])
        expect(JSON.parse(alpha.querySelector('button')!.getAttribute('data-args')!)).toEqual({ id: 'a' })
        expect(alpha.querySelector('button')!.hasAttribute('data-stop')).toBe(true)
    })
    it('검색어는 지역 상태이고 칸에 그대로 보인다', async () => {
        const t = view({ modules: [mod('a', 'Alpha'), mod('b', 'beta')] })
        moduleSettingsLocalState(t.session.local).moduleSearch.set('bet')
        const { host } = await render(t, ModuleSettings)
        expect(host.querySelector('input')!.getAttribute('value')).toBe('bet')
        expect(Array.from(host.querySelectorAll('span.text-lg')).map((s) => s.textContent)).toEqual(['beta'])
    })
    it('캐릭터로 바꾸기 모드에서는 줄마다 사람 단추 하나뿐이다', async () => {
        const t = view({ modules: [mod('a', 'Alpha')] })
        moduleSettingsLocalState(t.session.local).charConversionMode.set(true)
        const { host } = await render(t, ModuleSettings)
        const buttons = host.querySelectorAll('.grow.flex.justify-end button')
        expect(buttons.length).toBe(1)
        expect(buttons[0].getAttribute('data-act')).toBe(A.convert)
        expect(buttons[0].className).toBe('cursor-pointer text-violet-500 mr-2')
    })
    it('도움말 네 곳은 원본의 글을 브라우저 기본 말풍선(title)으로 보인다', async () => {
        const { host } = await render(view({ modules: [mod('a', 'Alpha')] }), ModuleSettings)
        const buttons = Array.from(host.querySelectorAll('.grow.flex.justify-end > button'))
        expect(buttons.map((b) => b.getAttribute('title'))).toEqual([en.enableGlobal, en.download, en.edit, en.remove])
    })
})

describe('ModuleSettings 화면 바꾸기', () => {
    it('만들기(1): 제목, 만들기 화면, 닫기 단추', async () => {
        const t = view({ modules: [mod('a', 'Alpha')] })
        const state = moduleSettingsLocalState(t.session.local)
        state.tempModuleId.set('a')
        state.mode.set(1)
        const { host } = await render(t, ModuleSettings, { menu: lists })
        expect(host.querySelector('h2')!.textContent).toBe(en.createModule)
        expect(host.querySelector('span.mt-4')!.textContent).toBe(en.description)
        const close = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === en.close)!
        expect(close.className).toContain('mt-6')
        expect(close.getAttribute('data-act')).toBe(A.closeCreate)
    })
    it('고치기(2): 이름이 있으면 고치기 단추, 비면 없다', async () => {
        const t = view({ modules: [mod('a', 'Alpha')] })
        const state = moduleSettingsLocalState(t.session.local)
        state.tempModuleId.set('a')
        state.mode.set(2)
        const named = await render(t, ModuleSettings, { menu: lists })
        expect(named.host.querySelector('h2')!.textContent).toBe(en.editModule)
        expect(Array.from(named.host.querySelectorAll('button')).find((b) => b.textContent === en.editModule)!.getAttribute('data-act')).toBe(A.finishEdit)
        ;(t.db as any).modules[0].name = ''
        const blank = await render(t, ModuleSettings, { menu: lists })
        expect(Array.from(blank.host.querySelectorAll('button')).some((b) => b.textContent === en.editModule)).toBe(false)
    })
    it('고르던 모듈이 지워졌으면 목록을 그린다', async () => {
        const t = view({ modules: [mod('a', 'Alpha')] })
        const state = moduleSettingsLocalState(t.session.local)
        state.tempModuleId.set('gone')
        state.mode.set(2)
        const { host } = await render(t, ModuleSettings, { menu: lists })
        expect(host.querySelector('h2')!.textContent).toBe(en.modules)
    })
})

describe('ModuleMenu', () => {
    const open = async (tab: number, module: RisuModule, props: Record<string, unknown> = { ...lists }) => {
        const t = view({ modules: [module] })
        moduleMenuLocalState(t.session.local).submenu.set(tab)
        return { t, ...await render(t, ModuleMenu, { currentModule: module, ...props }) }
    }
    it('윗줄 단추 다섯과 고른 쪽 표시', async () => {
        const { host } = await open(0, mod('a', 'Alpha'))
        const tabs = Array.from(host.querySelectorAll('div.overflow-x-auto > button'))
        expect(tabs.map((b) => [b.textContent, JSON.parse(b.getAttribute('data-args')!).tab, b.classList.contains('bg-darkbutton')])).toEqual([
            [en.basicInfo, 0, true], [en.loreBook, 1, false], [en.regexScript, 2, false], [en.triggerScript, 3, false], [en.additionalAssets, 5, false],
        ])
        expect(tabs[1].className).toContain('p2')
    })
    it('기본 정보: 이름, 설명, 이름공간 칸과 아이콘 숨기기 체크, 사용자 정의 토글 글칸', async () => {
        const { host } = await open(0, mod('a', 'Alpha', { namespace: 'ns', hideIcon: true, customModuleToggle: 'toggle' }))
        const inputs = Array.from(host.querySelectorAll('input[type="text"]'))
        expect(inputs.map((i) => [i.getAttribute('value'), i.getAttribute('data-act-input')])).toEqual([
            ['Alpha', M.setName], ['Alpha desc', M.setDescription], ['ns', M.setNamespace],
        ])
        expect(host.querySelector('input[type="checkbox"]')!.hasAttribute('checked')).toBe(true)
        expect(host.querySelector('textarea')!.textContent).toBe('toggle')
        expect(host.querySelectorAll('button.help').length).toBe(2)
    })
    it('로어북 쪽: 목록이 배열일 때만 그리고, 단추 넷', async () => {
        const { host } = await open(1, mod('a', 'Alpha', { lorebook: [] }))
        expect(host.querySelector('i')!.textContent).toBe('[Lore]')
        expect(Array.from(host.querySelectorAll('div.text-textcolor2.mt-2.flex button')).map((b) => b.getAttribute('data-act'))).toEqual([M.addLorebook, M.exportLoreBook, M.addLorebookFolder, M.importLoreBook])
        const none = await open(1, mod('a', 'Alpha'))
        expect(none.host.querySelector('i')).toBeNull()
    })
    it('정규식 쪽: 배경 HTML 칸, 목록 자리, 단추 셋', async () => {
        const { host } = await open(2, mod('a', 'Alpha', { regex: [], backgroundEmbedding: '<b>bg</b>' }))
        const area = host.querySelector('textarea')!
        expect(area.textContent).toBe('<b>bg</b>')
        expect(area.getAttribute('placeholder')).toBe(en.backgroundHTML)
        expect(host.querySelector('i')!.textContent).toBe('[Regex]')
        expect(Array.from(host.querySelectorAll('div.gap-2 button')).map((b) => b.getAttribute('data-act'))).toEqual([M.addRegex, M.exportRegex, M.importRegex])
    })
    it('트리거 쪽: 목록 자리와 낮은 수준 접근 체크', async () => {
        const { host } = await open(3, mod('a', 'Alpha', { trigger: [], lowLevelAccess: true }))
        expect(host.querySelector('i')!.textContent).toBe('[Trigger]')
        expect(host.querySelector('input[type="checkbox"]')!.hasAttribute('checked')).toBe(true)
    })
    it('에셋 쪽: 줄마다 이름 칸과 지우기, 비면 noData, 미리보기는 설정이 켜졌을 때만', async () => {
        const assets: [string, string, string][] = [['a.png', 'assets/a.png', 'png'], ['b.mp3', 'assets/b.mp3', 'mp3'], ['c.mp4', 'assets/c.mp4', ''], ['d', 'assets/d.webp', 'webp']]
        const t = view({ modules: [mod('a', 'Alpha', { assets })], useAdditionalAssetsPreview: true }, -1)
        moduleMenuLocalState(t.session.local).submenu.set(5)
        const preview = await render(t, ModuleMenu, { currentModule: t.db.modules[0], ...lists })
        expect(preview.host.querySelectorAll('tbody tr').length).toBe(5)
        expect(Array.from(preview.host.querySelectorAll('td')).map((td) => [td.querySelector('img,audio,video')?.tagName ?? null, td.querySelector('input')!.getAttribute('value')])).toEqual([
            ['IMG', 'a.png'], ['AUDIO', 'b.mp3'], ['VIDEO', 'c.mp4'], ['IMG', 'd'],
        ])
        expect(preview.host.querySelector('audio')!.hasAttribute('loop')).toBe(true)
        expect(preview.host.querySelector('img')!.getAttribute('src')).toContain('assets/a.png')
        expect(JSON.parse(preview.host.querySelectorAll('td input')[1].getAttribute('data-args-input')!)).toEqual({ id: 'a', index: 1 })
        const empty = await open(5, mod('a', 'Alpha', { assets: [] }))
        expect(empty.host.querySelector('td[colspan="3"]')!.textContent).toBe(en.noData)
        const off = await open(5, mod('a', 'Alpha', { assets: [['a.png', 'assets/a.png', 'png']] }))
        expect(off.host.querySelector('img')).toBeNull()
    })
    it('목록(LoreBookList, RegexList, TriggerList)은 실제 화면이 모듈의 목록을 그린다', async () => {
        // 로어북 목록과 트리거 목록은 영역을 따로 두지 않아 던지지 않고 그리는 것만 본다. 정규식 목록은 영역이 있다.
        await expect(open(1, mod('a', 'Alpha', { lorebook: [] }), {})).resolves.toBeDefined()
        expect((await open(2, mod('a', 'Alpha', { regex: [] }), {})).host.innerHTML).toContain('<!--r:' + REGEX_LIST)
        await expect(open(3, mod('a', 'Alpha', { trigger: [] }), {})).resolves.toBeDefined()
    })
    it('영역을 다시 그릴 때는 목록의 같은 id 모듈을 다시 읽는다', async () => {
        const t = view({ modules: [mod('a', 'Alpha')] })
        const stale = mod('a', 'Old name')
        const { host } = await render(t, ModuleMenu, { currentModule: stale, ...lists })
        expect(host.querySelector('input')!.getAttribute('value')).toBe('Alpha')
        expect(MODULE_MENU).toBe('lib/Setting/Pages/Module/ModuleMenu.svelte')
        expect(MODULE_SETTINGS).toBe('lib/Setting/Pages/Module/ModuleSettings.svelte')
    })
})

describe('ModuleChatMenu', () => {
    const chars = [{ name: 'c', modules: ['m-b'], chatPage: 0, chats: [{ name: 'chat', modules: ['m-a'] }] }]
    const modules = [mod('m-a', 'Alpha'), mod('m-b', 'beta'), mod('m-c', 'Gamma', { mcp: { url: 'x' } }), mod('m-d', 'delta')]
    it('줄: 채팅에 켠 것 파랑, 캐릭터에 켠 것 보라, 전역으로 켠 것은 막힌 단추와 회색 이름', async () => {
        const t = view({ modules, enabledModules: ['m-d'], characters: chars }, 0)
        const { host } = await render(t, ModuleChatMenu, { close: { name: 'x/P.svelte#close' } })
        expect(host.querySelector('h2')!.textContent).toBe(en.modules)
        expect(host.querySelector('span.text-sm')!.textContent).toBe(en.chatModulesInfo)
        const rows = Array.from(host.querySelectorAll('.pl-3.py-3'))
        expect(rows.map((r) => r.querySelector('span')!.textContent)).toEqual(['Alpha', 'beta', 'delta', 'Gamma'])
        const buttons = rows.map((r) => r.querySelector('.justify-end button')!)
        expect(buttons.map((b) => b.className)).toEqual([
            'mr-2 cursor-pointer text-blue-500', 'mr-2 cursor-pointer text-violet-500', 'mr-2 text-textcolor2 cursor-not-allowed', 'text-textcolor2 hover:text-blue-400 mr-2 cursor-pointer',
        ])
        expect(buttons[2].getAttribute('aria-labelledby')).toBe('disabled')
        expect(buttons[2].hasAttribute('data-act')).toBe(false)
        expect(rows[2].querySelector('span')!.className).toBe('text-textcolor2')
        expect(rows[0].querySelector('span')!.className).toBe('')
        expect(buttons[0].getAttribute('data-act')).toBe(C.toggleChat)
        expect(buttons[0].getAttribute('data-act-contextmenu')).toBe(C.toggleCharacter)
        expect(buttons[0].hasAttribute('data-prevent-contextmenu')).toBe(true)
        expect(rows[3].querySelector('svg.lucide-waypoints')).not.toBeNull()
        const close = host.querySelector('.items-center.text-textcolor button')!
        expect(close.getAttribute('data-act')).toBe(C.close)
        expect(JSON.parse(close.getAttribute('data-args')!)).toEqual({ close: { name: 'x/P.svelte#close' } })
    })
    it('alertMode: 모든 줄에 고르기 단추가 있고 이름은 켜졌어도 같은 색이다', async () => {
        const t = view({ modules, enabledModules: ['m-d'], characters: chars }, 0)
        const { host } = await render(t, ModuleChatMenu, { alertMode: true, close: { name: 'x/P.svelte#close' } })
        const acts = Array.from(host.querySelectorAll('.pl-3.py-3 .justify-end button')).map((b) => b.getAttribute('data-act'))
        expect(acts).toEqual([C.pick, C.pick, C.pick, C.pick])
        expect(Array.from(host.querySelectorAll('.pl-3.py-3 > span')).map((s) => s.className)).toEqual(['', '', '', ''])
    })
    it('모듈이 없으면 안내 글, 고치기 단추', async () => {
        const t = view({ modules: [], characters: chars }, 0)
        const { host } = await render(t, ModuleChatMenu)
        expect(host.querySelector('.text-textcolor2.p-3')!.textContent).toBe(en.noModules)
        const edit = Array.from(host.querySelectorAll('button')).find((b) => b.textContent === en.edit)!
        expect(edit.getAttribute('data-act')).toBe(C.openSettings)
        expect(edit.className).toContain('grow-0')
    })
})
