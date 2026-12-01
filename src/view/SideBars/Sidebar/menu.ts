// 원본 Sidebar.svelte 의 햄버거 메뉴(479-541, 829-891행)와 menuSideBar(398-469행).
import { SIDEBAR_ACTION as A } from '../../../app/actions/SideBars/SidebarActions'
import { act, classAttr, html, icon } from '../../core'
import type { Html } from '../../core'
import { refArg } from '../../core/refArg'
import { PluginDefinedIcon } from '../../Others/PluginDefinedIcon'
import { BarIcon } from '../BarIcon'
import { SCOPE } from './env'
import type { SidebarEnv } from './env'

// 원본 487-538, 831-882행: 설정·홈·플레이그라운드·플러그인·그리드.
export async function renderMenuItems(env: SidebarEnv): Promise<Html> {
    const { ctx, props, additionalHamburgerMenu } = env
    const items: Html[] = []
    items.push(await BarIcon({ onClick: { name: A.toggleSettings }, children: icon('Settings') }, ctx))
    items.push(html`<div class="mt-2"></div>`)
    items.push(await BarIcon({ onClick: { name: A.home }, children: icon('HomeIcon') }, ctx))
    items.push(html`<div class="mt-2"></div>`)
    items.push(await BarIcon({ onClick: { name: A.togglePlayground }, children: icon('ShellIcon') }, ctx))
    for (let i = 0; i < additionalHamburgerMenu.length; i++) {
        const menu = additionalHamburgerMenu[i]
        items.push(html`<div class="mt-2"></div>`)
        // 원본: <PluginDefinedIcon ico={menu} /> (Sidebar.svelte:527)
        items.push(await BarIcon({ onClick: { name: A.pluginMenu, args: { index: i, id: menu.id } }, children: await PluginDefinedIcon({ ico: menu }, ctx) }, ctx))
    }
    items.push(html`<div class="mt-2"></div>`)
    items.push(await BarIcon({ onClick: { name: A.openGrid, args: { openGrid: refArg(props.openGrid) } }, children: icon('LayoutGridIcon') }, ctx))
    return html`${items}`
}

// 원본 398-469행: DBState.db.menuSideBar 가 참일 때의 네 단추.
export async function renderMenuSidebar(env: SidebarEnv): Promise<Html> {
    const { ctx, props, selectedCharID, PlaygroundStore, settingsOpen, sideBarClosing, hidden, editMode } = env
    return html`<div${classAttr('h-full w-20 min-w-20 flex-col items-center bg-bgcolor text-textcolor shadow-lg relative rs-sidebar ' + SCOPE, {
        editMode,
        'risu-sub-sidebar': sideBarClosing,
        'risu-sub-sidebar-close': sideBarClosing,
        hidden,
        flex: !hidden,
    })}>
        <button${classAttr('flex items-center justify-center py-2 flex-col gap-1 w-full mt-4', { 'text-textcolor2': !(selectedCharID < 0 && PlaygroundStore === 0 && !settingsOpen) })}${act({ name: A.home })}>${icon('HomeIcon')}<span class="text-xs">${ctx.language.home}</span></button>
        <button${classAttr('flex items-center justify-center py-2 flex-col gap-1 w-full', { 'text-textcolor2': !settingsOpen })}${act({ name: A.toggleSettings })}>${icon('Settings')}<span class="text-xs">${ctx.language.settings}</span></button>
        <button${classAttr('flex items-center justify-center py-2 flex-col gap-1 w-full', { 'text-textcolor2': !(selectedCharID >= 0) })}${act({ name: A.openGrid, args: { openGrid: refArg(props.openGrid) } })}>${icon('User2Icon')}<span class="text-xs">${ctx.language.character}</span></button>
        <button${classAttr('flex items-center justify-center py-2 flex-col gap-1 w-full', { 'text-textcolor2': !(selectedCharID < 0 && PlaygroundStore !== 0) })}${act({ name: A.playground })}>${icon('ShellIcon')}<span class="text-xs">${ctx.language.playground.playground}</span></button>
    </div>`
}
