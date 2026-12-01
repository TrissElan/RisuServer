// 원본: reference/src/lib/Mobile/MobileBody.svelte (55줄 전체)
//
// 위쪽 탭 줄(사이드바 메뉴가 열렸고 isLite 가 아닐 때), 그 아래 본문: 사이드바 메뉴(채팅 목록·캐릭터 설정·개발 도구) → 캐릭터 화면 → MobileGUIStack 0(RealmMain)·1(MobileCharacters)·2(Settings).
// 동작: src/app/actions/Mobile/MobileBodyActions.ts (setSideBar).
// 영역: 'lib/Mobile/MobileBody.svelte'. 캐릭터 목록(MobileCharacters)은 자기 영역을 가진다.
//
// 아직 옮겨지지 않은 자식(원본 import 이름 그대로): ChatScreen, RealmMain, Settings.
// 원본의 <SideChatList bind:chara={DBState.db.characters[$selectedCharID]} /> 의 인자는 현재 선택된 캐릭터이다({ chara } 로 넘긴다).
import { MOBILE_BODY, MOBILE_BODY_ACTION } from '../../app/actions/Mobile/MobileBodyActions'
import { act, classAttr, dep, html, icon } from '../core'
import type { Component } from '../core'
import { ChatScreen } from '../ChatScreens/ChatScreen'
import { Settings } from '../Setting/Settings'
import { CharConfig } from '../SideBars/CharConfig'
import { DevTool } from '../SideBars/DevTool'
import { SideChatList } from '../SideBars/SideChatList'
import { MainMenu } from '../UI/MainMenu'
import { MobileCharacters } from './MobileCharacters'

const RealmMain = MainMenu

export const MobileBody: Component = async (_props, ctx) => {
    return ctx.region(MOBILE_BODY, [
        dep.session('MobileSideBar'),
        dep.session('selectedCharID'),
        dep.session('MobileGUIStack'),
        dep.shared('isLite'),
    ], async (c) => {
        const stores = c.stores
        const sideBar = stores.MobileSideBar.get()
        const selectedCharID = stores.selectedCharID.get()
        const stack = stores.MobileGUIStack.get()

        // 원본 17-35행. 탭 줄은 자기 영역을 가진다(바뀌는 이유가 MobileSideBar 와 isLite 뿐이고, 아래 자식이 아직 옮겨지지 않아 던져도 따로 그릴 수 있다).
        const tabs = await c.region(`${MOBILE_BODY}/tabs`, [dep.session('MobileSideBar'), dep.shared('isLite')], async (t) => t.stores.MobileSideBar.get() > 0 && !t.stores.isLite.get()
            ? html`<div class="w-full px-2 py-1 text-textcolor2 border-b border-b-darkborderc bg-darkbg flex justify-start items-center gap-2"><button${classAttr('flex-1 border-r border-r-darkborderc', { 'text-textcolor': t.stores.MobileSideBar.get() === 1 })}${act({ name: MOBILE_BODY_ACTION.setSideBar, args: { value: 1 } })}>${t.language.Chat}</button><button${classAttr('flex-1 border-r border-r-darkborderc', { 'text-textcolor': t.stores.MobileSideBar.get() === 2 })}${act({ name: MOBILE_BODY_ACTION.setSideBar, args: { value: 2 } })}>${t.language.character}</button><button${classAttr('', { 'text-textcolor': t.stores.MobileSideBar.get() === 3 })}${act({ name: MOBILE_BODY_ACTION.setSideBar, args: { value: 3 } })}>${icon('WrenchIcon', { size: 18 })}</button></div>`
            : html``)

        // 원본 36-54행
        let inner
        if (sideBar > 0) {
            let side
            if (sideBar === 1) {
                side = await SideChatList({ chara: c.getDatabase()!.characters[selectedCharID] }, c)
            } else if (sideBar === 2) {
                side = await CharConfig({}, c)
            } else if (sideBar === 3) {
                side = await DevTool({}, c)
            } else {
                side = html``
            }
            inner = html`<div class="w-full flex flex-col p-2 mt-2 h-full">${side}</div>`
        } else if (selectedCharID !== -1) {
            inner = await ChatScreen({}, c)
        } else if (stack === 0) {
            inner = await RealmMain({}, c)
        } else if (stack === 1) {
            inner = await MobileCharacters({}, c)
        } else if (stack === 2) {
            inner = await Settings({}, c)
        } else {
            inner = html``
        }
        return html`${tabs}<div class="w-full flex-1 overflow-y-auto bg-bgcolor relative">${inner}</div>`
    })
}
