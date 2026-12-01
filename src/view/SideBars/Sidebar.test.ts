// 원본 reference/src/lib/SideBars/Sidebar.svelte 의 화면 시험.
// 기대값은 원본 마크업과 핸들러를 읽어 구했다. 원본과 같은 모양인지는 parity/viewSideBarSidebar*.test.ts 가 원본을 mount 해 견준다.
import { describe, expect, it } from 'vitest'
import { SIDEBAR_ACTION as A, sidebarLocalState } from '../../app/actions/SideBars/SidebarActions'
import { makeChar, makeDb } from '../../app/characters/characters.testkit'
import type { folder } from '../../domain/character'
import type { Database } from '../../domain/database'
import type { ActRef } from '../core'
import { createTestView } from '../core/view.testkit'
import { Sidebar } from './Sidebar'

function makeFolder(over: Partial<folder> = {}): folder {
    return { name: 'F', data: [], color: '', id: 'f1', ...over }
}

// SideChatList·Toggles 가 읽는 필드까지 채운 DB.
function db(over: Partial<Database> = {}): Database {
    return makeDb({
        characters: [],
        characterOrder: [],
        roundIcons: false,
        menuSideBar: false,
        hamburgerButtonBottom: false,
        showFolderName: false,
        enableDevTools: false,
        customPromptTemplateToggle: '',
        globalChatVariables: {},
        jailbreak: '',
        jailbreakToggle: false,
        hypaV3: false,
        hypaV3Presets: [],
        hypaV3PresetId: 0,
        modules: [],
        enabledModules: [],
        moduleIntergration: '',
        customSidebarItems: [],
        ...over,
    } as Partial<Database>)
}

interface RenderOptions {
    selected?: number
    hidden?: boolean
    openGrid?: ActRef
    setup?: (t: ReturnType<typeof createTestView>) => void
}

async function render(over: Partial<Database> = {}, opts: RenderOptions = {}) {
    const t = createTestView({ db: db(over) })
    t.session.stores.selectedCharID.set(opts.selected ?? -1)
    opts.setup?.(t)
    const html = (await Sidebar({ openGrid: opts.openGrid ?? { name: 'test#openGrid' }, hidden: opts.hidden ?? false }, t.ctx)).html
    return { t, html }
}

const SCOPE = 'svelte-zs8qjn'

describe('Sidebar: 그리는 모습', () => {
    it('캐릭터를 고르지 않았으면 환영 글과 빈 목록, 더하기 단추를 그린다(원본 930-934, 811-827행)', async () => {
        const { html } = await render()
        expect(html).toContain('Welcome to RisuAI!')
        expect(html).toContain('Select a bot to start chatting')
        expect(html).toContain('rs-sidebar')
        expect(html).toContain('setting-area')
        expect(html).toContain(SCOPE)
        expect(html).toContain('d="M12 6v6m0 0v6m0-6h6m-6 0H6"')
    })

    it('menuSideBar 이면 네 단추를 그리고 햄버거·캐릭터 목록을 그리지 않는다(원본 398-469행)', async () => {
        const { html } = await render({ menuSideBar: true })
        expect(html).toContain('>Home<')
        expect(html).toContain('>Settings<')
        expect(html).toContain('>Character<')
        expect(html).toContain('>Playground<')
        expect(html).not.toContain('lucide-list')
        expect(html).not.toContain('data-char-id')
        expect(html).not.toContain('d="M12 6v6m0 0v6m0-6h6m-6 0H6"')
    })

    it('햄버거가 위에 있으면 위 단추와 위 메뉴 자리를 그린다(원본 479-541행)', async () => {
        const { html } = await render()
        expect(html).toContain('lucide-list')
        expect(html).toContain('border-b border-b-selected')
        expect(html).not.toContain('border-t border-t-selected')
    })

    it('햄버거가 아래에 있으면 아래 단추와 아래 메뉴 자리를 그린다(원본 829-891행)', async () => {
        const { html } = await render({ hamburgerButtonBottom: true })
        expect(html).toContain('lucide-list')
        expect(html).toContain('border-t border-t-selected')
        expect(html).not.toContain('border-b border-b-selected')
    })

    it('menuMode 가 1 이면 햄버거 메뉴를 그린다(원본 487-538행)', async () => {
        const { html } = await render({}, { setup: (t) => sidebarLocalState(t.session.local).menuMode.set(1) })
        expect(html).toContain('absolute w-20 min-w-20 flex border-b-selected border-b bg-bgcolor flex-col items-center pt-2 rounded-b-md z-20 pb-2')
        expect(html).toContain('lucide-settings')
        expect(html).toContain('lucide-house')
        expect(html).toContain('lucide-shell')
        expect(html).toContain('lucide-layout-grid')
    })

    it('캐릭터와 폴더를 그리고 고른 캐릭터에 활성 표시를 단다(원본 563-690행)', async () => {
        const { html } = await render({
            characters: [makeChar({ chaId: 'a', name: 'Alice' }), makeChar({ chaId: 'b', name: 'Bob' })],
            characterOrder: ['a', 'b', makeFolder({ id: 'f1', name: 'Folder', data: [] })],
        }, { selected: 0 })
        expect(html).toContain('data-char-id="a"')
        expect(html).toContain('data-char-id="b"')
        expect(html).toContain('lucide-folder')
        // 활성 표시: isActive 면 bg-white h-[20px]!
        expect(html).toContain('bg-white h-[20px]!')
    })

    it('펼친 폴더의 안쪽과 배경색을 그린다(원본 691-789행)', async () => {
        const { html } = await render({
            characters: [makeChar({ chaId: 'a', name: 'Alice' }), makeChar({ chaId: 'b', name: 'Bob' })],
            characterOrder: [makeFolder({ id: 'f1', name: 'Folder', color: 'red', data: ['b'] })],
        }, { setup: (t) => sidebarLocalState(t.session.local).openFolders.push('f1') })
        expect(html).toContain('bg-red-700/20')
        expect(html).toContain('lucide-folder-open')
        expect(html).toContain('data-char-id="b"')
    })

    it('showFolderName 이면 폴더 이름을 그린다(원본 676-679행)', async () => {
        const { html } = await render({
            characters: [makeChar({ chaId: 'a' })],
            characterOrder: [makeFolder({ id: 'f1', name: 'My Folder', data: ['a'] })],
            showFolderName: true,
        })
        expect(html).toContain('hyphens-auto truncate font-bold')
        expect(html).toContain('My Folder')
    })

    it('roundIcons 면 둥근 아이콘을 그린다(원본 596, 603행)', async () => {
        const { html } = await render({
            characters: [makeChar({ chaId: 'a' })],
            characterOrder: ['a'],
            roundIcons: true,
        })
        expect(html).toContain('rounded-full')
    })

    it('DynamicGUI 면 어두운 덮개를 그린다(원본 984-1001행)', async () => {
        const { html } = await render({}, { setup: (t) => t.session.stores.DynamicGUI.set(true) })
        expect(html).toContain('sidebar-dark-animation')
        expect(html).toContain('grow h-full min-w-12')
    })

    it('sideBarSize 에 따라 setting-area 너비 class 를 단다(원본 897-905행)', async () => {
        for (const [size, cls] of [[0, 'w-96'], [1, 'w-110'], [2, 'w-124'], [3, 'w-138']] as const) {
            const { html } = await render({}, { setup: (t) => t.session.stores.sideBarSize.set(size) })
            expect(html).toContain(cls)
        }
    })

    it('hidden 이면 hidden class 를 달고 flex 를 달지 않는다(원본 404-405, 909-910행)', async () => {
        const { html } = await render({}, { hidden: true })
        expect(html).toContain('rs-sidebar svelte-zs8qjn hidden')
        expect(html).not.toContain('rs-sidebar svelte-zs8qjn flex')
    })

    it('닫는 중이면 닫힘 class 를 단다(원본 402-403, 896-901행)', async () => {
        const { html } = await render({}, { setup: (t) => { t.session.stores.sideBarClosing.set(true); t.session.stores.DynamicGUI.set(true) } })
        expect(html).toContain('risu-sub-sidebar-close')
        expect(html).toContain('risu-sidebar-close')
        expect(html).toContain('sidebar-dark-close-animation')
    })

    it('enableDevTools 면 개발도구 탭을 그린다(원본 963-969행)', async () => {
        const { html } = await render({
            characters: [makeChar({ chaId: 'a', name: 'Alice' })],
            characterOrder: ['a'],
            enableDevTools: true,
        }, { selected: 0 })
        expect(html).toContain('lucide-wrench')
    })

    it('플레이그라운드 캐릭터면 채팅 목록을 그린다(원본 935-936행)', async () => {
        const { html } = await render({
            characters: [makeChar({ chaId: '§playground', name: 'Playground' })],
            characterOrder: ['a'],
        }, { selected: 0 })
        expect(html).toContain('New Chat')
    })
})

describe('Sidebar: 동작 표시', () => {
    it('홈·설정·캐릭터·플레이그라운드 단추에 동작을 단다(원본 414-464행)', async () => {
        const { html } = await render({ menuSideBar: true })
        expect(html).toContain(`data-act="${A.home}"`)
        expect(html).toContain(`data-act="${A.toggleSettings}"`)
        expect(html).toContain(`data-act="${A.openGrid}"`)
        expect(html).toContain(`data-act="${A.playground}"`)
    })

    it('openGrid 동작에 부모의 동작 참조를 인자로 싣는다(원본 445-449행)', async () => {
        const { html } = await render({ menuSideBar: true }, { openGrid: { name: 'app#openGrid' } })
        expect(html).toContain('data-args="{&quot;openGrid&quot;:{&quot;name&quot;:&quot;app#openGrid&quot;}}"')
    })

    it('캐릭터 항목에 changeChar(click·Enter)와 끌기 동작을 단다(원본 567-590행)', async () => {
        const { html } = await render({
            characters: [makeChar({ chaId: 'a', name: 'Alice' })],
            characterOrder: ['a'],
        })
        expect(html).toContain(`data-act="${A.changeChar}"`)
        expect(html).toContain(`data-act-keydown="${A.changeChar}"`)
        expect(html).toContain(`data-act-dragstart="${A.dragStart}"`)
        expect(html).toContain(`data-act-dragend="${A.clearDrag}"`)
        expect(html).toContain(`data-act-drop="${A.drop}"`)
        expect(html).toContain('data-dragtype-dragover="application/x-risu-sidebar-drag"')
    })

    it('폴더 항목에 toggleFolder·folderMenu 와 폴더 안 drop 동작을 단다(원본 604-785행)', async () => {
        const { html } = await render({
            characters: [makeChar({ chaId: 'a' })],
            characterOrder: [makeFolder({ id: 'f1', data: ['a'] })],
        }, { setup: (t) => sidebarLocalState(t.session.local).openFolders.push('f1') })
        expect(html).toContain(`data-act="${A.toggleFolder}"`)
        expect(html).toContain(`data-act-contextmenu="${A.folderMenu}"`)
        // 원본 604-606행: 폴더 우클릭은 preventDefault 로 브라우저 메뉴를 막는다.
        expect(html).toContain('data-prevent-contextmenu')
        expect(html).toContain(`data-act-drop="${A.dropFolderTop}"`)
        expect(html).toContain(`data-act-drop="${A.dropFolderAfter}"`)
    })

    it('맨 위·항목 아래 빈 자리에 dropTop·dropAfter 를 단다(원본 543-562, 790-809행)', async () => {
        const { html } = await render({
            characters: [makeChar({ chaId: 'a' })],
            characterOrder: ['a'],
        })
        expect(html).toContain(`data-act-drop="${A.dropTop}"`)
        expect(html).toContain(`data-act-drop="${A.dropAfter}"`)
        // 원본 805행은 inserter(drag,{index:ind+1}) 이다. 화면은 ind 를 보내고 동작이 +1 한다.
        // 그래서 첫 항목(0번) 아래 빈 자리가 보내는 값은 0 이어야 한다(1 이면 동작이 2 로 옮긴다).
        expect(html).toContain(`data-act-drop="${A.dropAfter}" data-args-drop="{&quot;index&quot;:0}"`)
    })

    it('더하기 단추에 addCharacter 를 단다(원본 813-815행)', async () => {
        const { html } = await render()
        expect(html).toContain(`data-act="${A.addCharacter}"`)
    })

    it('닫기 단추·덮개·애니메이션 끝·문서 끌기 끝에 동작을 단다(원본 911-925, 985-995, 343-355행)', async () => {
        const { html } = await render({}, { setup: (t) => t.session.stores.DynamicGUI.set(true) })
        expect(html).toContain(`data-act="${A.closeSidebar}"`)
        expect(html).toContain(`data-act-animationend="${A.animationEnd}"`)
        expect(html).toContain(`data-act-docdragend="${A.clearDrag}"`)
        expect(html).toContain(`data-act-docdrop="${A.clearDrag}"`)
        expect(html).toContain(`data-act-winblur="${A.clearDrag}"`)
    })

    it('탭 단추에 showChat·showCharacter·showDevTool 을 단다(원본 955-968행)', async () => {
        const { html } = await render({
            characters: [makeChar({ chaId: 'a', name: 'Alice' })],
            characterOrder: ['a'],
            enableDevTools: true,
        }, { selected: 0 })
        expect(html).toContain(`data-act="${A.showChat}"`)
        expect(html).toContain(`data-act="${A.showCharacter}"`)
        expect(html).toContain(`data-act="${A.showDevTool}"`)
    })

    it('덮개의 Enter 는 click verb 로 누른 것으로 한다(원본 991-995행)', async () => {
        const { html } = await render({}, { setup: (t) => t.session.stores.DynamicGUI.set(true) })
        expect(html).toContain('data-key-keydown="Enter"')
        expect(html).toContain('data-client-keydown="click"')
    })
})
