// TriggerV2List 의 열린 상태(원본 reference/src/lib/SideBars/Scripts/TriggerV2List.svelte 2325-2464행).
//
// Portal(원본 2326) 안에 겹침 div(2329-2344), 문맥 메뉴(2345-2449), 컨테이너(2450-2464)를 그린다.
// 컨테이너 안은 menuMode 로 가른다: 0 = 목록(listMode), 1 = 분류(categoryMode), 2·3 = 편집 칸(editMode).
//
// 원본의 onclick/oncontextmenu 가운데 상태를 고치지 않고 멈추기·기본 동작 막기만 하는 자리는 name:'' 동작으로 둔다(규약).
// 겹침·컨테이너·문맥 메뉴의 상태 변경은 Wave 2 동작(handleOverlayClick·handleOverlayContextMenu·handleGlobalClick·dismissContextMenu)이 한다.
import { TRIGGER_V2_LIST_ACTION as A } from '../../../../app/actions/SideBars/Scripts/TriggerV2ListActions'
import type { TriggerV2ListLocator, TriggerV2ListState } from '../../../../app/actions/SideBars/Scripts/TriggerV2List/state'
import type { triggerscript } from '../../../../domain/script'
import { act, classAttr, EMPTY, html, styleAttr } from '../../../core'
import type { Html, ViewContext } from '../../../core'
import { portalId } from '../../../core/clientElements'
import { Portal } from '../../../UI/GUI/Portal'
import { renderCategoryMode } from './categoryMode'
import { renderEditMode } from './editMode'
import { renderListMode } from './listMode'

// 원본 handleKeydown(2045-2158행)이 방향키·Ctrl+C·Ctrl+V 에 e.preventDefault() 를 하는 조건. 목록 모드에서 트리거를 고른 때(selectMode 0),
// 또는 이펙트를 고른 때(selectMode 1, 고른 번호가 있을 때)다. 이 조건은 서버가 아는 상태로 정해지므로 화면이 그릴 때 정한다.
// Delete 는 조건이 다르고 같은 요소에 달 수 없어 listMode.ts 의 이펙트 목록에 따로 단다.
function keydownPrevents(state: TriggerV2ListState): boolean {
    if (state.selectedIndex <= 0 || state.menuMode !== 0) {
        return false
    }
    return state.selectMode === 0 || (state.selectMode === 1 && state.selectedEffectIndex !== -1)
}

export async function renderOpen(
    locator: TriggerV2ListLocator,
    value: triggerscript[],
    state: TriggerV2ListState,
    lowLevelAble: boolean,
    isMobile: boolean,
    ctx: ViewContext,
): Promise<Html> {
    const language = ctx.language
    const args = { locator, lowLevelAble }
    const selected = value[state.selectedIndex]
    const effects = selected?.effect ?? []

    // 문맥 메뉴(원본 2345-2449)
    let contextMenu: Html = EMPTY
    if (state.contextMenu) {
        const parts: Html[] = []
        if (state.selectedTriggerIndices.length > 1 && state.selectMode === 0) {
            parts.push(html`<div class="text-textcolor2 text-xs border-b border-darkborderc pb-2 mb-2">${state.selectedTriggerIndices.length} selected</div>`)
        }
        if (state.selectMode === 1) {
            const effect = effects[state.selectedEffectIndex]
            if (state.selectedEffectIndex !== -1 && effect && effect.type !== 'v2EndIndent') {
                // 편집은 Wave 3 이 등록한다(지금은 이름만 단다).
                parts.push(html`<button class="text-textcolor2 hover:text-textcolor"${act({ name: A.editEffect, args, stop: true })}>${language.edit}</button>`)
                parts.push(html`<button class="text-textcolor2 hover:text-textcolor"${act({ name: A.copyEffect, args, stop: true })}>${language.copy}</button>`)
                parts.push(html`<button class="text-textcolor2 hover:text-textcolor"${act({ name: A.deleteEffect, args, stop: true })}>${language.remove}</button>`)
            }
            parts.push(html`<button class="text-textcolor2 hover:text-textcolor"${act({ name: A.pasteEffect, args, stop: true })}>${language.paste}</button>`)
        } else if (state.selectMode === 0) {
            parts.push(html`<button class="text-textcolor2 hover:text-textcolor"${act({ name: A.copyTrigger, args, stop: true })}>${language.copy}</button>`)
            parts.push(html`<button class="text-textcolor2 hover:text-textcolor"${act({ name: A.pasteTrigger, args, stop: true })}>${language.paste}</button>`)
            parts.push(html`<button class="text-textcolor2 hover:text-textcolor"${act({ name: A.deleteTrigger, args, stop: true })}>${language.remove}</button>`)
        }
        contextMenu = html`<div class="absolute flex-col gap-2 w-28 p-2 flex bg-darkbg border border-darkborderc rounded-md z-50"${styleAttr(state.contextMenuLoc.style)}${act({ name: '', stop: true })}${act({ name: '', event: 'contextmenu', prevent: true, stop: true })}>${parts}</div>`
    }

    // 컨테이너(원본 2450-2464)
    let body: Html = EMPTY
    if (state.menuMode === 0) {
        body = await renderListMode(locator, value, state, lowLevelAble, isMobile, ctx)
    } else if (state.menuMode === 1) {
        body = await renderCategoryMode(locator, value, state, lowLevelAble, ctx)
    } else if (state.menuMode === 2 || state.menuMode === 3) {
        body = await renderEditMode(locator, value, state, lowLevelAble, ctx)
    }
    const container = html`<div${classAttr('max-w-full p-2 border border-darkborderc bg-bgcolor flex max-h-full flex-col-reverse md:flex-row overflow-y-auto md:overflow-y-visible', {
        'w-7xl': state.menuMode === 0,
        'w-3xl': state.menuMode !== 0,
        'h-full': state.menuMode !== 2,
    })}${act({ name: A.dismissContextMenu, args })}${act({ name: '', event: 'contextmenu', prevent: true })}>${body}</div>`

    // 겹침(원본 2329-2344). 바깥을 누르면 문맥 메뉴를 닫고, 목록 모드면 트리거 선택을 푼다.
    const overlay = html`<div class="text-textcolor absolute top-0 bottom-0 bg-black/50 max-w-full w-full h-full z-40 flex justify-center items-center"${act({ name: A.handleOverlayClick, args, self: true })}${act({ name: A.handleOverlayContextMenu, args, event: 'contextmenu', self: true, prevent: true })}${act({ name: A.handleGlobalClick, args, event: 'docclick' })}${act({ name: A.handleKeydown, args, event: 'dockeydown', keys: ['ArrowUp', 'ArrowDown', 'ctrl+c', 'ctrl+v'], fields: ['key', 'ctrlKey', 'shiftKey', 'altKey', 'metaKey'], prevent: keydownPrevents(state) })}>${contextMenu}${container}</div>`

    return Portal({ id: portalId('lib/SideBars/Scripts/TriggerV2List.svelte', 'open'), children: overlay }, ctx)
}
