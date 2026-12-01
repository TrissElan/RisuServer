// 원본: reference/src/lib/ChatScreens/PartialEditController.svelte
import { PARTIAL_EDIT_ACTION as A } from '../../../app/actions/ChatScreens/PartialEdit'
import type { PartialEditViewState } from '../../../app/actions/ChatScreens/PartialEdit'
import type { PartialEditControllerState } from '../../../app/chat'
import { act, classAttr, each, EMPTY, html, icon, styleAttr, when } from '../../core'
import type { Html, ViewContext } from '../../core'
import { PARTIAL_EDIT_SCOPE } from './shared'

// 원본: PartialEditController.svelte:644-689. 여러 후보 가운데 하나를 고르는 창.
export function renderMatchSelection(ctx: ViewContext, idx: number, state: PartialEditControllerState): Html {
    const matching = state.matchingState.get()
    if (matching.mode === null) return EMPTY
    const title = matching.mode === 'edit' ? ctx.language.partialEdit.selectMatch : ctx.language.partialEdit.selectDeleteMatch
    return html`<div class="partial-edit-overlay ${PARTIAL_EDIT_SCOPE}"${act({ name: A.cancelMatchSelection, args: { idx }, self: true })}><div class="partial-match-selection-modal ${PARTIAL_EDIT_SCOPE}"><div class="match-selection-header ${PARTIAL_EDIT_SCOPE}"><span class="match-selection-title ${PARTIAL_EDIT_SCOPE}">${title}</span> <span class="match-count ${PARTIAL_EDIT_SCOPE}">${matching.foundMatches.length} ${ctx.language.partialEdit.matchesFound}</span></div> <div class="match-list ${PARTIAL_EDIT_SCOPE}">${each(matching.foundMatches, (match, index) => {
        const selected = matching.sourceData.slice(match.start, match.end)
        return html`<div class="match-item ${PARTIAL_EDIT_SCOPE}"${act({ name: A.selectMatchAtIndex, args: { idx, index } })}><div class="match-meta ${PARTIAL_EDIT_SCOPE}"><span class="match-line ${PARTIAL_EDIT_SCOPE}">${ctx.language.partialEdit.lineNumber(match.lineNumber)}</span> <span${classAttr(`match-confidence ${PARTIAL_EDIT_SCOPE}`, {
            'high-confidence': match.confidence >= 0.95,
            'medium-confidence': match.confidence >= 0.7 && match.confidence < 0.95,
            'low-confidence': match.confidence < 0.7,
        })}>${(match.confidence * 100).toFixed(0)}%</span> <span class="match-method ${PARTIAL_EDIT_SCOPE}">${match.method}</span></div> ${when(match.contextBefore, () => html`<div class="match-context-before ${PARTIAL_EDIT_SCOPE}">${match.contextBefore}</div>`)} <div class="match-text ${PARTIAL_EDIT_SCOPE}">${selected.slice(0, 150)}${selected.length > 150 ? '...' : ''}</div> ${when(match.contextAfter, () => html`<div class="match-context-after ${PARTIAL_EDIT_SCOPE}">${match.contextAfter}</div>`)}</div>`
    })}</div> <div class="partial-edit-buttons ${PARTIAL_EDIT_SCOPE}"><button type="button" class="partial-edit-cancel-btn ${PARTIAL_EDIT_SCOPE}"${act({ name: A.cancelMatchSelection, args: { idx } })}>${icon('XIcon', { size: 14 })} <span>${ctx.language.cancel}</span></button></div></div></div>`
}

// 원본: PartialEditController.svelte:691-713. 원문에서 자리를 찾지 못한 창.
export function renderMatchFailed(ctx: ViewContext, idx: number, state: PartialEditControllerState): Html {
    if (!state.showMatchFailedModal.get()) return EMPTY
    return html`<div class="partial-edit-overlay ${PARTIAL_EDIT_SCOPE}"${act({ name: A.closeMatchFailedModal, args: { idx }, self: true })}><div class="partial-match-failed-modal ${PARTIAL_EDIT_SCOPE}"><div class="partial-match-failed-header ${PARTIAL_EDIT_SCOPE}"><span class="partial-match-failed-title ${PARTIAL_EDIT_SCOPE}">${ctx.language.partialEdit.matchFailedTitle}</span></div> <p class="partial-match-failed-message ${PARTIAL_EDIT_SCOPE}">${ctx.language.partialEdit.matchFailedMessage}</p> <div class="partial-edit-buttons ${PARTIAL_EDIT_SCOPE}"><button type="button" class="partial-edit-save-btn ${PARTIAL_EDIT_SCOPE}"${act({ name: A.closeMatchFailedModal, args: { idx } })}>${icon('CheckIcon', { size: 14 })} <span>${ctx.language.confirm}</span></button></div></div></div>`
}

// 원본: PartialEditController.svelte:715-756. 지우기 확인.
export function renderDeleteConfirmation(ctx: ViewContext, idx: number, state: PartialEditControllerState): Html {
    if (!state.isConfirmingDelete.get()) return EMPTY
    const matching = state.matchingState.get()
    const range = matching.selectedRange!
    const selected = matching.sourceData.slice(range.start, range.end)
    return html`<div class="partial-edit-overlay ${PARTIAL_EDIT_SCOPE}"${act({ name: A.handleCancelDelete, args: { idx }, self: true })}><div class="partial-delete-modal ${PARTIAL_EDIT_SCOPE}"><div class="partial-delete-header ${PARTIAL_EDIT_SCOPE}"><span class="partial-delete-title ${PARTIAL_EDIT_SCOPE}">${ctx.language.partialEdit.deleteModalTitle}</span> <div class="partial-match-meta ${PARTIAL_EDIT_SCOPE}"><span class="partial-match-hint ${PARTIAL_EDIT_SCOPE}">${ctx.language.partialEdit.matchFound(range.method)}</span> <span${classAttr(`partial-match-confidence ${PARTIAL_EDIT_SCOPE}`, { 'low-confidence': range.confidence < 0.7 })}>${(range.confidence * 100).toFixed(0)}%</span></div></div> <p class="partial-delete-message ${PARTIAL_EDIT_SCOPE}">${ctx.language.partialEdit.deleteConfirmMessage}</p> <div class="partial-delete-preview ${PARTIAL_EDIT_SCOPE}">${selected.slice(0, 200)}${selected.length > 200 ? '...' : ''}</div> <div class="partial-edit-buttons ${PARTIAL_EDIT_SCOPE}"><button type="button" class="partial-delete-confirm-btn ${PARTIAL_EDIT_SCOPE}"${act({ name: A.handleConfirmDelete, args: { idx } })}>${icon('CheckIcon', { size: 14 })} <span>${ctx.language.partialEdit.deleteYes}</span></button> <button type="button" class="partial-edit-cancel-btn ${PARTIAL_EDIT_SCOPE}"${act({ name: A.handleCancelDelete, args: { idx } })}>${icon('XIcon', { size: 14 })} <span>${ctx.language.partialEdit.deleteNo}</span></button></div></div></div>`
}

// 원본: PartialEditController.svelte:765-813. 부분 수정 창과 키 처리.
export function renderEditModal(ctx: ViewContext, idx: number, state: PartialEditControllerState, view: PartialEditViewState): Html {
    if (!state.isEditing.get()) return EMPTY
    const matching = state.matchingState.get()
    const range = matching.selectedRange!
    const db = ctx.getDatabase()!
    const zoom = db.zoomsize / 100
    const fontSize = `${0.875 * zoom}rem`
    const lineHeight = `${(db.lineHeight ?? 1.25) * zoom}rem`
    const textareaArgs = { idx }
    return html`<div class="partial-edit-overlay ${PARTIAL_EDIT_SCOPE}"${act({ name: A.handleCancel, args: textareaArgs, self: true })}><div class="partial-edit-modal ${PARTIAL_EDIT_SCOPE}"><div class="partial-edit-header ${PARTIAL_EDIT_SCOPE}"><span class="partial-edit-title ${PARTIAL_EDIT_SCOPE}">${ctx.language.partialEdit.editModalTitle}</span> <div class="partial-match-meta ${PARTIAL_EDIT_SCOPE}"><span class="partial-match-hint ${PARTIAL_EDIT_SCOPE}">${ctx.language.partialEdit.matchFound(range.method)}</span> <span${classAttr(`partial-match-confidence ${PARTIAL_EDIT_SCOPE}`, { 'low-confidence': range.confidence < 0.7 })}>${(range.confidence * 100).toFixed(0)}%</span></div></div> <textarea class="partial-edit-textarea ${PARTIAL_EDIT_SCOPE}"${styleAttr('', { 'font-size': fontSize, 'line-height': lineHeight, height: view.editHeight.get() })}${act({ name: A.handleKeydown, event: 'keydown', args: textareaArgs, keys: ['Escape', 'ctrl+Enter', 'meta+Enter'], fields: ['key', 'ctrlKey', 'metaKey'] })}${act({ name: A.adjustHeight, event: 'input', args: textareaArgs, value: 'self', measure: ['self'], delay: 0 })}${act({ name: A.adjustHeight, event: 'elresize', args: textareaArgs, measure: ['self'] })}${act({ name: '', event: 'render', client: 'focus' })}>${state.editText.get()}</textarea> <div class="partial-edit-buttons ${PARTIAL_EDIT_SCOPE}"${act({ name: '', event: 'render', client: 'scroll-into-view', clientArg: '{"behavior":"instant","block":"nearest"}' })}><button type="button" class="partial-edit-save-btn ${PARTIAL_EDIT_SCOPE}" title="${ctx.language.partialEdit.saveShortcut}"${act({ name: A.handleSave, args: textareaArgs })}>${icon('CheckIcon', { size: 14 })} <span>${ctx.language.partialEdit.save}</span></button> <button type="button" class="partial-edit-cancel-btn ${PARTIAL_EDIT_SCOPE}" title="${ctx.language.partialEdit.cancelShortcut}"${act({ name: A.handleCancel, args: textareaArgs })}>${icon('XIcon', { size: 14 })} <span>${ctx.language.partialEdit.cancel}</span></button></div></div></div>`
}
