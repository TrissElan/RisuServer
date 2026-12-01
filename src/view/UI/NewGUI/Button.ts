// 원본: reference/src/lib/UI/NewGUI/Button.svelte
// 색(color)이 primary 나 danger 가 아니거나 크기(size)가 다섯 가지가 아니면 원본처럼 아무것도 그리지 않는다.
// 원본에는 이벤트 핸들러가 없다(단추를 눌러도 아무 일도 없다).
import { html } from '../../core'
import type { Component, Html } from '../../core'

export interface NewGuiButtonProps {
    size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl'
    color?: 'primary' | 'secondary' | 'danger'
    children?: Html
}

const PRIMARY: Record<string, string> = {
    xs: 'rounded-xs bg-primary-600 px-2 py-1 text-xs font-semibold text-neutral-0 shadow-2xs hover:bg-primary-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600',
    sm: 'rounded-sm bg-primary-600 px-2 py-1 text-sm font-semibold text-neutral-50 shadow-xs hover:bg-primary-500 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600',
    md: 'rounded-md bg-primary-600 px-2.5 py-1.5 text-sm font-semibold text-neutral-50 shadow-xs hover:bg-primary-500 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600',
    lg: 'rounded-md bg-primary-600 px-3 py-2 text-sm font-semibold text-neutral-50 shadow-xs hover:bg-primary-500 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600',
    xl: 'rounded-md bg-primary-600 px-3.5 py-2.5 text-sm font-semibold text-neutral-50 shadow-xs hover:bg-primary-500 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600',
}

const DANGER: Record<string, string> = {
    xs: 'rounded-xs bg-danger-600 px-2 py-1 text-xs font-semibold text-neutral-0 shadow-2xs hover:bg-danger-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger-600',
    sm: 'rounded-sm bg-danger-600 px-2 py-1 text-sm font-semibold text-neutral-50 shadow-xs hover:bg-danger-500 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger-600',
    md: 'rounded-md bg-danger-600 px-2.5 py-1.5 text-sm font-semibold text-neutral-50 shadow-xs hover:bg-danger-500 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger-600',
    lg: 'rounded-md bg-danger-600 px-3 py-2 text-sm font-semibold text-neutral-50 shadow-xs hover:bg-danger-500 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger-600',
    xl: 'rounded-md bg-danger-600 px-3.5 py-2.5 text-sm font-semibold text-neutral-50 shadow-xs hover:bg-danger-500 focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger-600',
}

export const NewGuiButton: Component<NewGuiButtonProps> = async ({ size = 'md', color, children }) => {
    const table = color === 'primary' ? PRIMARY : color === 'danger' ? DANGER : null
    const cls = table ? table[size] : undefined
    if (cls === undefined) {
        return html``
    }
    return html`<button type="button" class="${cls}">${children}</button>`
}
