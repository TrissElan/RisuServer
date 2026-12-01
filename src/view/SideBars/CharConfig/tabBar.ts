// 원본: reference/src/lib/SideBars/CharConfig.svelte 249-277행 (탭 바)
//
// 원본의 iconButtonSize(42행)는 window.innerWidth > 360 ? 24 : 20 이다. 서버판은 ctx.clientInfo.screenWidth 로 같은 값을 낸다.
// 원본의 $CharConfigSubMenu 는 세션 스토어 CharConfigSubMenu 이다. 단추를 누르면 setSubmenu 동작이 그 값을 바꾼다.
// 원본의 <style> 은 .tabler·.char-grid 뿐이라 이 탭 바에는 범위 class 가 붙지 않는다(tools/gen-component-css.mjs --show 로 확인).
import type { character, groupChat } from '../../../domain/character'
import { act, classAttr, EMPTY, html, icon } from '../../core'
import type { Html, ViewContext } from '../../core'
import { CHAR_CONFIG_TAB_ACTION } from '../../../app/actions/SideBars/CharConfig/tabBarActions'

export function tabBar(ctx: ViewContext, licensed: string, char: character | groupChat): Html {
    if (licensed === 'private' || ctx.stores.MobileGUI.get()) {
        return EMPTY
    }
    const size = ctx.clientInfo.screenWidth > 360 ? 24 : 20
    const submenu = ctx.stores.CharConfigSubMenu.get()
    const cls = (index: number): string => index === 0
        ? (submenu === 0 ? 'text-textcolor ' : 'text-textcolor2')
        : (submenu === index ? 'text-textcolor' : 'text-textcolor2')
    const button = (index: number, iconName: string): Html =>
        html`<button${classAttr(cls(index))}${act({ name: CHAR_CONFIG_TAB_ACTION.setSubmenu, args: { index } })}>${icon(iconName, { size })}</button>`
    const characterOnly = char.type === 'character'
    return html`<div${classAttr('flex mb-2', { 'gap-2': size === 24, 'gap-1': size < 24 })}>${button(0, 'UserIcon')}${button(1, 'SmileIcon')}${button(3, 'BookIcon')}${characterOnly ? button(5, 'Volume2Icon') : EMPTY}${characterOnly ? button(4, 'Braces') : EMPTY}${button(2, 'ActivityIcon')}${characterOnly ? button(6, 'Share2Icon') : EMPTY}</div>`
}
