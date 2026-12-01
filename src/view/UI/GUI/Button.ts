// 원본: reference/src/lib/UI/GUI/Button.svelte
import { act, attr, classAttr, html } from '../../core'
import type { ActRef, Component, Html } from '../../core'

export interface ButtonProps {
    selected?: boolean
    styled?: 'primary' | 'danger' | 'outlined'
    className?: string
    size?: 'sm' | 'md' | 'lg'
    disabled?: boolean
    // 원본의 {@render children?.()}
    children?: Html
    // 원본의 onclick. 동작 참조로 받는다.
    onclick?: ActRef
}

export const Button: Component<ButtonProps> = async (props) => {
    const { selected = false, styled = 'primary', className = '', size = 'md', disabled = false, children, onclick } = props
    const base = (
        styled === 'primary' ? ((selected ? 'bg-bg-selected' : 'bg-darkbutton') + ' hover:bg-selected focus:ring-selected border-darkborderc')
        : styled === 'outlined' ? 'bg-transparent hover:bg-darkbg focus:ring-selected border-darkborderc text-textcolor2'
        : ((selected ? 'bg-red-800' : 'bg-red-700') + ' hover:bg-red-500 focus:ring-red-600 border-red-600')
    ) + ' border text-textcolor rounded-md shadow-xs focus:outline-hidden focus:ring-2 transition-colors duration-200' + (className ? (' ' + className) : '')
    return html`<button${onclick ? act({ ...onclick, event: 'click' }) : ''}${attr('disabled', disabled, true)}${classAttr(base, {
        'opacity-50': disabled,
        'cursor-not-allowed': disabled,
        'px-4': size == 'md',
        'px-2': size == 'sm',
        'px-6': size == 'lg',
        'py-2': size == 'md',
        'py-1': size == 'sm',
        'py-3': size == 'lg',
        'text-md': size == 'md',
        'text-sm': size == 'sm',
        'text-lg': size == 'lg',
    })}>${children}</button>`
}
