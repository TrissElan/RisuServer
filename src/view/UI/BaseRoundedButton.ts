// 원본: reference/src/lib/UI/BaseRoundedButton.svelte
import { act, attr, av, html } from '../core'
import type { ActRef, Component, Html } from '../core'

export interface BaseRoundedButtonProps {
    isDisabled?: boolean
    // 원본의 onClick 콜백. 동작 참조로 받는다.
    onClick: ActRef
    children?: Html
}

export const BaseRoundedButton: Component<BaseRoundedButtonProps> = async ({ isDisabled = false, onClick, children }) => {
    return html`<button${attr('disabled', isDisabled, true)}${act({ ...onClick, event: 'click' })} class="flex h-[56px] w-[56px] cursor-pointer select-none items-center justify-center transition-colors rounded-full border border-textcolor2 text-gray-300 hover:border-gray-300 ${av(isDisabled ? 'cursor-not-allowed!' : '')}">${children}</button>`
}
