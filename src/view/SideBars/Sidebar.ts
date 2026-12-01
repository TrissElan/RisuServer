// 원본: reference/src/lib/SideBars/Sidebar.svelte
//
// 사이드바. 왼쪽의 좁은 단추 줄(menuSideBar 또는 햄버거+캐릭터 목록)과 오른쪽의 setting-area(환영·채팅 목록·탭)를 그린다.
// 동작은 src/app/actions/SideBars/SidebarActions.ts 에 있다(원본 핸들러와 동작의 대응표가 그 파일 머리에 있다).
//
// 옮긴 방식
// - 원본의 $state(sideBarMode, editMode, menuMode, devTool, charImages, IconRounded, openFolders, currentDrag)는
//   sidebarLocalState(ctx.local) 에 둔다. 화면은 그중 그리는 데 쓰는 값만 읽는다.
// - 원본 83-130행의 $effect(charImages·IconRounded 를 DB 에서 맞춘다)는 서버판에서 그릴 때 buildCharImages(db) 로 바로 계산한다
//   (Toggles 가 DB 를 바로 읽는 것과 같다). 그래서 화면은 charImages 지역 상태를 읽지 않는다.
// - 원본 81행의 sideBarClosing.set(false)는 화면이 아니라 동작(SIDEBAR_ACTION.open)이 한다. 사이드바가 열릴 때 부른다.
// - 원본 261-273행의 window 'scrollToActiveCharacter' 리스너는 규약의 이벤트 이름에 없다(보고의 남은 것).
//   그 일을 하던 scrollToActiveCharacter 동작은 남겨 두었다(폴더를 열고 elementOps 로 스크롤한다).
// - 원본 343-355행의 window dragend·drop·blur 리스너는 setting-area 요소에 docdragend·docdrop·winblur 로 단다.
// - 원본 937-952행의 다중 사용자 방 표시는 AGENTS.md '제외하는 기능 > 다중 사용자 방' 이라 그리지 않는다.
// - QuickSettingsGui·PluginDefinedIcon 은 이 작업 범위 밖의 자식이라 notMoved 로 둔다.
// - CharConfig 는 다른 작업자가 만든 화면을 그대로 부른다(content.ts). 그 화면의 open 은 showCharacter 동작이 부른다.
import { SIDEBAR, SIDEBAR_ACTION as A, buildCharImages, sidebarLocalState } from '../../app/actions/SideBars/SidebarActions'
import { act, acts, classAttr, dep, EMPTY, html, icon, regionId } from '../core'
import type { Component, Html, ViewContext } from '../core'
import { renderCharacters } from './Sidebar/characters'
import { renderContent } from './Sidebar/content'
import { SCOPE } from './Sidebar/env'
import type { SidebarEnv, SidebarProps } from './Sidebar/env'
import { renderMenuItems, renderMenuSidebar } from './Sidebar/menu'

export type { SidebarProps } from './Sidebar/env'

// 이 화면이 다시 그려지는 조건. 원본이 그리는 동안 읽는 스토어·지역 상태·DB 이다.
const DEPS = [
    dep.db,
    dep.local(SIDEBAR),
    dep.session('selectedCharID'),
    dep.session('settingsOpen'),
    dep.session('PlaygroundStore'),
    dep.session('botMakerMode'),
    dep.session('sideBarClosing'),
    dep.session('DynamicGUI'),
    dep.session('QuickSettings'),
    dep.shared('sideBarSize'),
    dep.shared('additionalHamburgerMenu'),
]

// 원본: reference/src/lib/SideBars/Sidebar.svelte
export const Sidebar: Component<SidebarProps> = async (props, ctx) => {
    return ctx.region(regionId(SIDEBAR), DEPS, (c) => renderSidebar(props, c))
}

async function renderSidebar(props: SidebarProps, ctx: ViewContext): Promise<Html> {
    const db = ctx.getDatabase()!
    const state = sidebarLocalState(ctx.local)
    const env: SidebarEnv = {
        ctx,
        db,
        props,
        charImages: buildCharImages(db),
        openFolders: state.openFolders,
        selectedCharID: ctx.stores.selectedCharID.get(),
        settingsOpen: ctx.stores.settingsOpen.get(),
        PlaygroundStore: ctx.stores.PlaygroundStore.get(),
        botMakerMode: ctx.stores.botMakerMode.get(),
        sideBarClosing: ctx.stores.sideBarClosing.get(),
        DynamicGUI: ctx.stores.DynamicGUI.get(),
        sideBarSize: ctx.stores.sideBarSize.get(),
        additionalHamburgerMenu: ctx.stores.additionalHamburgerMenu,
        menuMode: state.menuMode.get(),
        devTool: state.devTool.get(),
        sideBarMode: state.sideBarMode.get(),
        editMode: state.editMode.get(),
        IconRounded: db.roundIcons,
        hidden: props.hidden ?? false,
    }
    // 원본 398-893행: menuSideBar 이면 네 단추, 아니면 햄버거+캐릭터 목록.
    const sidebar = db.menuSideBar ? await renderMenuSidebar(env) : await renderNormalSidebar(env)
    // 원본 894-982행: setting-area 는 언제나 그린다.
    const settingArea = await renderSettingArea(env)
    // 원본 984-1001행: DynamicGUI 일 때만 어두운 덮개.
    const overlay = env.DynamicGUI ? renderOverlay(env) : EMPTY
    return html`${sidebar}${settingArea}${overlay}`
}

// 원본 470-892행: 햄버거 단추(위/아래), 캐릭터 목록, 햄버거 메뉴.
async function renderNormalSidebar(env: SidebarEnv): Promise<Html> {
    const { ctx, db, menuMode, sideBarClosing, hidden, editMode } = env
    const hamburgerTop = !db.hamburgerButtonBottom
    const hamburgerBottom = db.hamburgerButtonBottom
    const topButton = hamburgerTop
        ? html`<button class="flex h-8 min-h-8 w-14 min-w-14 cursor-pointer text-white mt-2 items-center justify-center rounded-md bg-textcolor2 transition-colors hover:bg-blue-500"${act({ name: A.toggleMenu })}>${icon('ListIcon')}</button>`
        : EMPTY
    const topMenu = hamburgerTop
        ? html`<div class="mt-2 border-b border-b-selected w-full relative text-white ">${menuMode === 1 ? html`<div class="absolute w-20 min-w-20 flex border-b-selected border-b bg-bgcolor flex-col items-center pt-2 rounded-b-md z-20 pb-2">${await renderMenuItems(env)}</div>` : EMPTY}</div>`
        : EMPTY
    const bottomMenu = hamburgerBottom
        ? html`<div class="border-t border-t-selected w-full relative text-white ">${menuMode === 1 ? html`<div class="absolute bottom-full w-20 min-w-20 flex border-t-selected border-t bg-bgcolor flex-col items-center pt-2 rounded-t-md z-20 pb-2">${await renderMenuItems(env)}</div>` : EMPTY}</div>`
        : EMPTY
    const bottomButton = hamburgerBottom
        ? html`<button class="flex h-8 min-h-8 w-14 min-w-14 cursor-pointer text-white mb-2 mt-2 items-center justify-center rounded-md bg-textcolor2 transition-colors hover:bg-blue-500"${act({ name: A.toggleMenu })}>${icon('ListIcon')}</button>`
        : EMPTY
    const characters = await renderCharacters(env)
    return html`<div${classAttr('h-full w-20 min-w-20 flex-col items-center bg-bgcolor text-textcolor shadow-lg relative rs-sidebar ' + SCOPE, {
        editMode,
        'risu-sub-sidebar': sideBarClosing,
        'risu-sub-sidebar-close': sideBarClosing,
        hidden,
        flex: !hidden,
    })}>${topButton}${topMenu}<div class="flex grow w-full flex-col items-center overflow-x-hidden overflow-y-auto pr-0">${characters}</div>${bottomMenu}${bottomButton}</div>`
}

// 원본 894-982행: setting-area. 닫기 단추, 내용, 닫는 애니메이션 끝, 문서·창의 끌기 끝.
async function renderSettingArea(env: SidebarEnv): Promise<Html> {
    const { ctx, sideBarClosing, DynamicGUI, sideBarSize, hidden } = env
    const content = await renderContent(env)
    return html`<div${classAttr('setting-area h-full flex-col overflow-y-auto overflow-x-hidden bg-darkbg py-6 text-textcolor max-h-full ' + SCOPE, {
        'risu-sidebar': !sideBarClosing,
        'w-96': sideBarSize === 0,
        'w-110': sideBarSize === 1,
        'w-124': sideBarSize === 2,
        'w-138': sideBarSize === 3,
        'risu-sidebar-close': sideBarClosing,
        'min-w-96': !DynamicGUI && sideBarSize === 0,
        'min-w-110': !DynamicGUI && sideBarSize === 1,
        'min-w-124': !DynamicGUI && sideBarSize === 2,
        'min-w-138': !DynamicGUI && sideBarSize === 3,
        'px-2': DynamicGUI,
        'px-4': !DynamicGUI,
        'dynamic-sidebar': DynamicGUI,
        hidden,
        flex: !hidden,
    })}${acts(
        { name: A.animationEnd, event: 'animationend' },
        { name: A.clearDrag, event: 'docdragend' },
        { name: A.clearDrag, event: 'docdrop' },
        { name: A.clearDrag, event: 'winblur' },
    )}>
        <button class="flex w-full justify-end text-textcolor"${act({ name: A.closeSidebar })}><!-- <button class="border-none bg-transparent p-0 text-textcolor"><X /></button> --></button>
        ${content}
    </div>`
}

// 원본 984-1001행: DynamicGUI 의 어두운 덮개. 누르거나 Enter 로 닫는다.
function renderOverlay(env: SidebarEnv): Html {
    const { sideBarClosing, hidden } = env
    return html`<div role="button" tabindex="0"${classAttr('grow h-full min-w-12 ' + SCOPE, {
        hidden,
        'sidebar-dark-animation': !sideBarClosing,
        'sidebar-dark-close-animation': sideBarClosing,
    })}${acts(
        { name: A.closeSidebar },
        { name: '', event: 'keydown', keys: ['Enter'], client: 'click' },
    )}></div>`
}
