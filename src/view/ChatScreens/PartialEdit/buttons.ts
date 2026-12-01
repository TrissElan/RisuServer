// 원본: reference/src/lib/ChatScreens/PartialEditController.svelte
import { PARTIAL_EDIT_ACTION as A, blockButtonStyle, dragButtonStyle } from '../../../app/actions/ChatScreens/PartialEdit'
import type { PartialEditViewState } from '../../../app/actions/ChatScreens/PartialEdit'
import { act, EMPTY, html, styleAttr } from '../../core'
import type { Html, ViewContext } from '../../core'
import { portal, portalId } from '../../core/clientElements'
import { PARTIAL_EDIT_COMPONENT } from './shared'

// 원본: PartialEditController.svelte:106-154. 동적으로 만들던 수정·삭제 단추 한 쌍.
function buttonPair(
    ctx: ViewContext,
    idx: number,
    translatedView: boolean,
    firstMessage: boolean,
    editAction: string,
    deleteAction: string,
): Html {
    const args = { idx, translatedView, firstMessage }
    return html`<button type="button" class="partial-edit-btn partial-edit-btn-edit" title="${ctx.language.partialEdit.editButtonTooltip}"${act({ name: editAction, args, prevent: true, stop: true })}><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg></button> <button type="button" class="partial-edit-btn partial-edit-btn-delete" title="${ctx.language.partialEdit.deleteButtonTooltip}"${act({ name: deleteAction, args, prevent: true, stop: true })}><svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg></button>`
}

// 원본: PartialEditController.svelte:156-224. document.body 의 두 wrapper 는 서버 portal 로 옮긴다.
export function renderPartialEditButtons(
    ctx: ViewContext,
    idx: number,
    translatedView: boolean,
    firstMessage: boolean,
    state: PartialEditViewState,
): Html {
    const block = state.blockButton.get()
    const drag = state.dragButton.get()
    const blockHtml = block
        ? portal(portalId(PARTIAL_EDIT_COMPONENT, idx, 'block'), html`<div class="partial-edit-btn-wrapper"${styleAttr('', blockButtonStyle(block.rect, block.visible))}>${buttonPair(ctx, idx, translatedView, firstMessage, A.startBlockEdit, A.startBlockDelete)}</div>`)
        : EMPTY
    const dragHtml = drag
        ? portal(portalId(PARTIAL_EDIT_COMPONENT, idx, 'drag'), html`<div class="partial-edit-btn-wrapper partial-edit-drag-btn-wrapper"${styleAttr('', dragButtonStyle(drag.rect, drag.visible))}>${buttonPair(ctx, idx, translatedView, firstMessage, A.startDragEdit, A.startDragDelete)}</div>`)
        : EMPTY
    return html`${blockHtml}${dragHtml}`
}
