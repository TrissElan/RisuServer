// 원본: reference/src/lib/Mobile/MobileHeader.svelte (45줄 전체)
//
// 분기 순서(원본 9-42행): 캐릭터를 골랐고 사이드바 메뉴가 열림 → 캐릭터를 골랐음 → 설정 화면에서 하위 메뉴가 열림 → 캐릭터 목록 화면(검색 칸) → 그 밖.
// 동작: src/app/actions/Mobile/MobileHeaderActions.ts. 검색 칸의 bind:value={$MobileSearch} 는 input 이벤트가 글을 MobileSearch 스토어에 넣는 동작(setSearch)이다.
// 영역: 'lib/Mobile/MobileHeader.svelte'. 바뀌는 이유는 아래 deps 의 스토어와 DB 의 캐릭터 목록(이름)이다.
import { MOBILE_HEADER, MOBILE_HEADER_ACTION } from '../../app/actions/Mobile/MobileHeaderActions'
import { act, attr, dep, html, icon } from '../core'
import type { Component } from '../core'

export const MobileHeader: Component = async (_props, ctx) => {
    return ctx.region(MOBILE_HEADER, [
        dep.session('selectedCharID'),
        dep.session('MobileSideBar'),
        dep.session('MobileGUIStack'),
        dep.session('SettingsMenuIndex'),
        dep.session('MobileSearch'),
        dep.dbField('characters'),
    ], async (c) => {
        const stores = c.stores
        const selectedCharID = stores.selectedCharID.get()
        let inner
        if (selectedCharID !== -1 && stores.MobileSideBar.get() > 0) {
            inner = html`<button${act({ name: MOBILE_HEADER_ACTION.closeSideBar })}>${icon('ArrowLeft')}</button><span class="font-bold text-lg w-2/3 truncate">${c.language.menu}</span>`
        } else if (selectedCharID !== -1) {
            const name = c.getDatabase()!.characters[selectedCharID].name
            inner = html`<button${act({ name: MOBILE_HEADER_ACTION.closeChar })}>${icon('ArrowLeft')}</button><span class="font-bold text-lg w-2/3 truncate">${name}</span><div class="flex-1 flex justify-end"><button${act({ name: MOBILE_HEADER_ACTION.openSideBar })}>${icon('MenuIcon')}</button></div>`
        } else if (stores.MobileGUIStack.get() === 2 && stores.SettingsMenuIndex.get() > -1) {
            inner = html`<button${act({ name: MOBILE_HEADER_ACTION.closeSettingsMenu })}>${icon('ArrowLeft')}</button><span class="font-bold text-lg">Risuai</span>`
        } else if (stores.MobileGUIStack.get() === 1) {
            inner = html`<div class="flex items-stretch w-2xl max-w-full"><input${attr('placeholder', c.language.search + '...')}${attr('value', stores.MobileSearch.get())}${act({ name: MOBILE_HEADER_ACTION.setSearch, event: 'input', value: 'self' })} class="peer focus:border-textcolor transition-colors outline-hidden text-textcolor p-2 min-w-0 border bg-transparent rounded-md input-text text-xl grow mx-4 border-darkborderc resize-none overflow-y-hidden overflow-x-hidden max-w-full"></div>`
        } else {
            inner = html`<span class="font-bold text-lg">Risuai</span>`
        }
        return html`<div class="w-full px-4 h-16 border-b border-b-darkborderc bg-darkbg flex justify-start items-center gap-2">${inner}</div>`
    })
}
