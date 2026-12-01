// 원본: reference/src/lib/Setting/Pages/CustomGUISettingMenu.svelte (전체)
//
// 사용자 지정 GUI 를 짜는 화면. 동작과 지역 상태(tree, menuOpen, subMenu, selectedContatiner)는 src/app/actions/Setting/Pages/Display/CustomGUISettingMenuActions.ts 에 있다.
// 옮긴 방식
// - 원본은 바탕 div 를 bind:this 로 잡고 renderTree/renderMainTree 가 DOM 을 만들어 넣었다. 서버판은 같은 DOM 모양의 HTML 을 그린다:
//   칸마다 <이름 class="트리의 class + 고른 칸/아닌 칸 class" x-tree="사슬">자식 칸들 <p class="...">type</p></이름> (type 이 'custom' 이면 class 만 단 요소와 자식뿐이다).
// - 칸의 mouseup(왼쪽 단추 고르기, 오른쪽 단추 지우기. preventDefault·stopPropagation)과 contextmenu(preventDefault·stopPropagation)는 요소의 동작 표시로 단다.
// - prop oncontextmenu 는 옮기지 않았다: 원본 App.svelte:222 가 `<CustomGUISettingMenu />` 로 prop 없이 부른다(바탕 div 의 contextmenu 는 preventDefault 만 한다).
// - 원본은 tree 를 바꿀 때마다 renderMainTree 로 DOM 을 새로 만들었다. 서버판은 지역 상태가 바뀌면 영역을 다시 그린다.
import {
    builtComponentTrees, builtContainerTrees, CUSTOM_GUI_SETTING_MENU, CUSTOM_GUI_SETTING_MENU_ACTION as A, customGuiSettingMenuLocalState,
} from '../../../app/actions/Setting/Pages/Display/CustomGUISettingMenuActions'
import type { CustomTree } from '../../../app/actions/Setting/Pages/Display/CustomGUISettingMenuActions'
import { acts, attr, classAttr, dep, EMPTY, Html, html, regionId } from '../../core'
import type { Component } from '../../core'

const TAG = /^[a-z][a-z0-9-]*$/

// 원본 CustomGUISettingMenu.svelte:71-118 (renderTree)
function renderTree(node: CustomTree, chain: string, selected: string): Html {
    if (!TAG.test(node.name)) {
        throw new Error(`요소 이름이 틀렸다: ${node.name}`)
    }
    const children = node.children.map((child, i) => renderTree(child, chain + '.' + i, selected))
    if (node.type === 'custom') {
        return new Html(`<${node.name}${classAttr(node.class.join(' ')).html}>${html`${children}`.html}</${node.name}>`)
    }
    const on = chain === selected
    const classes = [...new Set([...node.class, ...(on
        ? ['bg-blue-200/50', 'border-2', 'border-blue-400', 'relative', 'p-4', 'z-20']
        : ['bg-gray-200/50', 'border-2', 'border-gray-400', 'relative', 'p-4', 'z-20'])])].join(' ')
    const text = html`<p${classAttr(on ? 'absolute top-0 left-0 bg-blue-200 p-1 text-black' : 'absolute top-0 left-0 bg-white p-1 text-black')}>${node.type}</p>`
    const events = acts(
        { name: A.mouseupNode, event: 'mouseup', args: { chain }, fields: ['button'], prevent: true, stop: true },
        { name: '', event: 'contextmenu', prevent: true, stop: true },
    )
    return new Html(`<${node.name}${classAttr(classes).html}${attr('x-tree', chain).html}${events.html}>${html`${children}`.html}${text.html}</${node.name}>`)
}

export const CustomGUISettingMenu: Component = async (_props, ctx) => {
    return ctx.region(regionId(CUSTOM_GUI_SETTING_MENU), [dep.local(CUSTOM_GUI_SETTING_MENU)], async (c) => {
        const state = customGuiSettingMenuLocalState(c.local)
        const selected = state.selectedContatiner.get()
        const subMenu = state.subMenu.get()
        const tree = state.tree.nodes.map((node, i) => renderTree(node, i.toString(), selected))
        const root = html`<div${classAttr('w-full h-full relative flex p-4 border', { 'border-blue-500': selected === 'root' })} role="option" tabindex="0"${acts({ name: A.selectRoot }, { name: '', event: 'contextmenu', prevent: true })}>${tree}</div>`
        if (!state.menuOpen.get()) {
            return html`${root}<button class="absolute top-0 right-0 z-20 p-2 border bg-white rounded-sm"${acts({ name: A.toggleMenu })}>Menu</button>`
        }
        const tab = (index: 0 | 1 | 2, label: string) =>
            html`<button${classAttr('mr-2 p-2 border border-black rounded-sm', { 'text-gray-500': subMenu !== index })}${acts({ name: A.setSubMenu, args: { index } })}>${label}</button>`
        let body: Html = EMPTY
        if (subMenu === 0) {
            body = html`${builtComponentTrees.map((component, index) => html`<button class="p-2 border border-black rounded-sm"${acts({ name: A.addTree, args: { kind: 'component', index } })}>${component.type}</button>`)}`
        } else if (subMenu === 1) {
            body = html`${builtContainerTrees.map((container, index) => html`<button class="p-2 border border-black rounded-sm"${acts({ name: A.addTree, args: { kind: 'container', index } })}>${container.type}</button>`)}`
        } else if (subMenu === 2) {
            body = html`<p>Left click to select, Right click to delete</p><p>Press a component/container in the menu to add it to the selected container</p>`
        }
        return html`${root}<div class="w-138 max-w-full h-full bg-white text-black border-l border-l-black p-4 flex flex-col gap-2 z-20"><div class="flex">${tab(0, 'Component')}${tab(1, 'Container')}${tab(2, 'Help')}</div><div class="border-b border-b-gray-200"></div>${body}</div>`
    })
}
