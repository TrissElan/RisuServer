// 원본: reference/src/lib/SideBars/BarIcon.svelte
// 원본의 {#await additionalStyle} 은 서버가 기다렸다가 then 쪽을 그린다. 그래서 additionalStyle 은 이미 정해진 글로 받는다
// (원본에서 Promise 를 넘기던 부모가 먼저 await 한다).
// 원본의 <style> 은 .ico 규칙이다. CSS 는 client/styles.css 가 원본 styles.css 와 함께 싣는다(이 파일은 마크업만 만든다).
import { act, html, styleAttr } from '../core'
import type { ActRef, Component, Html } from '../core'

export interface BarIconProps {
    // 원본의 onClick
    onClick?: ActRef
    additionalStyle?: string
    children?: Html
}

export const BarIcon: Component<BarIconProps> = async ({ onClick, additionalStyle = '', children }) => {
    return html`<button${onClick ? act({ ...onClick, event: 'click' }) : ''} class="ico"${styleAttr(additionalStyle)}>${children}</button>`
}
