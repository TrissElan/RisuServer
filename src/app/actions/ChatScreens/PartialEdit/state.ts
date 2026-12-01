// 원본: reference/src/lib/ChatScreens/PartialEditController.svelte
import { PARTIAL_EDIT_CONTROLLER } from '../../../chat/state'
import type { LocalStateAccess } from '../../../session/localState'
import type { PartialEditRect } from './geometry'

export const PARTIAL_EDIT_COMPONENT = PARTIAL_EDIT_CONTROLLER

// 원본이 document.body 에 만들어 두는 단추와 현재 블록의 서버 쪽 표현.
export interface PartialEditBlockControl {
    html: string
    innerHTML: string
    rect: PartialEditRect
    visible: boolean
    // 원본 currentHoveredBlock 이 남아 있는지. hideBlockButton 은 요소는 display:none 으로 남기고 이 값만 지운다.
    active: boolean
}

// 원본이 document.body 에 만들어 두는 드래그 단추와 currentDragSelectedText 의 서버 쪽 표현.
export interface PartialEditDragControl {
    text: string
    rect: PartialEditRect
    visible: boolean
}

export function partialEditViewState(local: LocalStateAccess, idx: number) {
    const item = String(idx)
    return {
        blockButton: local.store<PartialEditBlockControl | null>(PARTIAL_EDIT_COMPONENT, 'blockButton', () => null, item),
        dragButton: local.store<PartialEditDragControl | null>(PARTIAL_EDIT_COMPONENT, 'dragButton', () => null, item),
        isInViewport: local.store(PARTIAL_EDIT_COMPONENT, 'isInViewport', () => false, item),
        // 원본은 adjustHeight 가 DOM 에 직접 쓴다. 서버는 같은 결과를 textarea 의 style 로 그린다.
        editHeight: local.store(PARTIAL_EDIT_COMPONENT, 'editHeight', () => '60px', item),
    }
}

export type PartialEditViewState = ReturnType<typeof partialEditViewState>

// 원본: PartialEditController.svelte:189-194. 요소를 지우지 않고 숨긴다.
export function hideBlockButton(state: PartialEditViewState): void {
    const current = state.blockButton.get()
    if (current) {
        state.blockButton.set({ ...current, visible: false, active: false })
    }
}

// 원본: PartialEditController.svelte:219-224. 요소를 지우지 않고 숨기고 고른 글을 지운다.
export function hideDragButton(state: PartialEditViewState): void {
    const current = state.dragButton.get()
    if (current) {
        state.dragButton.set({ ...current, text: '', visible: false })
    }
}
