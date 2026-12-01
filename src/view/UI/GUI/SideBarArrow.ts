// 원본: reference/src/lib/UI/GUI/SideBarArrow.svelte
//
// 원본이 읽는 스토어 MobileGUI, sideBarStore, DynamicGUI 가 바뀌면 이 영역만 다시 그린다. 두 단추의 핸들러는 동작이다
// (src/app/actions/UI/GUI/SideBarArrowActions.ts).
import { SIDE_BAR_ARROW_ACTION } from '../../../app/actions/UI/GUI/SideBarArrowActions'
import { act, dep, EMPTY, html, icon } from '../../core'
import type { Component } from '../../core'

const SIDE_BAR_ARROW = 'lib/UI/GUI/SideBarArrow.svelte'

export const SideBarArrow: Component = async (_props, ctx) => {
    return ctx.region(SIDE_BAR_ARROW, [dep.session('MobileGUI'), dep.session('sideBarStore'), dep.session('DynamicGUI')], async (c) => {
        if (c.stores.MobileGUI.get()) {
            return EMPTY
        }
        if (c.stores.sideBarStore.get() && !c.stores.DynamicGUI.get()) {
            return html`<button${act({ name: SIDE_BAR_ARROW_ACTION.close })} class="absolute top-3 left-0 h-12 w-12 border-r border-b border-t border-transparent  rounded-r-md bg-darkbg hover:border-neutral-200 transition-colors flex items-center justify-center text-textcolor z-20">${icon('ArrowLeft')}</button>`
        }
        return html`<button${act({ name: SIDE_BAR_ARROW_ACTION.open })} class="absolute top-3 left-0 h-12 w-12 border-r border-b border-t border-borderc rounded-r-md bg-darkbg hover:border-neutral-200 transition-colors flex items-center justify-center text-textcolor opacity-50 hover:opacity-90 z-20">${icon('ArrowRight')}</button>`
    })
}
