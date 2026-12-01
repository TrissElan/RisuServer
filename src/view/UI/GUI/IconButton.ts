// 원본: reference/src/lib/UI/GUI/IconButton.svelte
//
// 쓰는 방법: onclick 은 부모의 동작 참조(원본의 onclick 콜백 자리). children 은 이미 그려진 Html(원본의 {@render children?.()}).
import { act, attr, classAttr, html, when } from '../../core'
import type { ActRef, Component, Html } from '../../core'

export interface IconButtonProps {
    children?: Html
    onclick: ActRef
    name?: string
    className?: string
    id?: string
}

export const IconButton: Component<IconButtonProps> = async (props) => {
    const { children, onclick, name, className, id } = props
    // 원본: class={{ "flex items-center hover:text-blue-500 transition-colors": true, [className]: !!className }}
    return html`<button${classAttr({ 'flex items-center hover:text-blue-500 transition-colors': true, [className as string]: !!className })}${attr('id', id)}${act({ ...onclick, event: 'click' })}>${children}${when(name, () => html`<span class="ml-1">${name}</span>`)}</button>`
}
