// 원본: reference/src/lib/Mobile/MobileFooter.svelte (71줄 전체)
//
// 두 블록: 캐릭터를 고르지 않았으면 아래 단추 줄(RisuRealm, 캐릭터, 설정), 캐릭터를 골랐고 MobileSideBar 가 2 이면 캐릭터 설정 하위 메뉴 줄.
// 동작: src/app/actions/Mobile/MobileFooterActions.ts (setGUIStack, setCharConfigSubMenu).
// 영역: 'lib/Mobile/MobileFooter.svelte'.
import { MOBILE_FOOTER, MOBILE_FOOTER_ACTION } from '../../app/actions/Mobile/MobileFooterActions'
import { act, classAttr, dep, each, html, icon } from '../core'
import type { Component } from '../core'

// 원본 12-28행 단추 하나(w-20)
function stackButton(value: number, current: number, iconName: string, label: string) {
    return html`<button${classAttr('flex justify-center items-center flex-col gap-2 w-20', { 'text-textcolor': current === value })}${act({ name: MOBILE_FOOTER_ACTION.setGUIStack, args: { value } })}>${icon(iconName, { size: 24 })}<span class="text-xs">${label}</span></button>`
}

export const MobileFooter: Component = async (_props, ctx) => {
    return ctx.region(MOBILE_FOOTER, [
        dep.session('selectedCharID'),
        dep.session('MobileGUIStack'),
        dep.session('MobileSideBar'),
        dep.session('CharConfigSubMenu'),
    ], async (c) => {
        const stores = c.stores
        const selectedCharID = stores.selectedCharID.get()
        const stack = stores.MobileGUIStack.get()
        const sub = stores.CharConfigSubMenu.get()
        const language = c.language

        const main = selectedCharID === -1
            ? html`<div class="w-full p-4 text-lg border-t border-t-darkborderc bg-darkbg flex items-center justify-center text-textcolor2">${stackButton(0, stack, 'GlobeIcon', 'RisuRealm')}${stackButton(1, stack, 'HouseIcon', language.character)}${stackButton(2, stack, 'SettingsIcon', language.settings)}</div>`
            : html``

        // 원본 33-97행. 순서와 값: 기본 정보 0, 캐릭터 표시 1, 로어북 3, TTS 5, 스크립트 4, 고급 2
        const subItems: [number, string, string][] = [
            [0, 'UserIcon', language.basicInfo],
            [1, 'SmileIcon', language.characterDisplay],
            [3, 'BookIcon', language.loreBook],
            [5, 'Volume2Icon', 'TTS'],
            [4, 'Braces', language.scripts],
            [2, 'ActivityIcon', language.advanced],
        ]
        const subMenu = selectedCharID !== -1 && stores.MobileSideBar.get() === 2
            ? html`<div class="w-full p-4 text-lg border-t border-t-darkborderc bg-darkbg flex items-center justify-center text-textcolor2 truncate">${each(subItems, ([value, iconName, label]) => html`<button${classAttr('flex justify-center items-center flex-col gap-2 w-16 max-w-16', { 'text-textcolor': sub === value })}${act({ name: MOBILE_FOOTER_ACTION.setCharConfigSubMenu, args: { value } })}>${icon(iconName, { size: 24 })}<span class="text-xs truncate max-w-16">${label}</span></button>`)}</div>`
            : html``

        return html`${main}${subMenu}`
    })
}
