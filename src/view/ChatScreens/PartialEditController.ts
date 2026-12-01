// 원본: reference/src/lib/ChatScreens/PartialEditController.svelte
import { partialEditViewState } from '../../app/actions/ChatScreens/PartialEdit'
import { partialEditState } from '../../app/chat'
import { messageOriginOf, sameMessageOrigin } from '../../app/chat/state'
import { dep, html, regionId } from '../core'
import type { Component } from '../core'
import { renderPartialEditButtons } from './PartialEdit/buttons'
import { renderDeleteConfirmation, renderEditModal, renderMatchFailed, renderMatchSelection } from './PartialEdit/modals'
import { PARTIAL_EDIT_COMPONENT } from './PartialEdit/shared'
import type { PartialEditControllerProps } from './PartialEdit/types'

export type { PartialEditControllerProps } from './PartialEdit/types'

export const PartialEditController: Component<PartialEditControllerProps> = async (props, ctx) => {
    const idx = props.chatIndex
    const translatedView = props.translatedView ?? false
    const firstMessage = props.firstMessage ?? false
    return ctx.region(regionId(PARTIAL_EDIT_COMPONENT, idx), [dep.local(PARTIAL_EDIT_COMPONENT), dep.session('selectedCharID'), dep.db], async (c) => {
        const state = partialEditState(c.local, idx)
        const view = partialEditViewState(c.local, idx)
        const buttons = renderPartialEditButtons(c, idx, translatedView, firstMessage, view)
        // 창은 부분 수정을 시작한 메시지에만 보인다. 채팅을 바꾸거나 메시지가 지워져 가리키는 글이 달라졌으면 창을 그리지 않는다(원본: 컴포넌트가 다시 만들어진다).
        const live = sameMessageOrigin(state.origin.get(), messageOriginOf(c.getDatabase()!, c.stores.selectedCharID.get(), idx))
        if (!live) {
            return html`${buttons}`
        }
        // 원본 마크업 순서: 실패 창, 삭제 확인, 후보 선택, 수정 창. body 단추는 원본도 별도 body 자식이다.
        return html`${buttons}${renderMatchFailed(c, idx, state)}${renderDeleteConfirmation(c, idx, state)}${renderMatchSelection(c, idx, state)}${renderEditModal(c, idx, state, view)}`
    })
}
