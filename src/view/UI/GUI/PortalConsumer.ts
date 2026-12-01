// 원본: reference/src/lib/UI/GUI/PortalConsumer.svelte
//
// Portal·LazyPortal 이 다른 자리에 mount 하는 껍데기이다. children 이 있으면 그 내용을, 없으면 빈 자리 표시를 그린다.
// children 은 이미 그려진 Html(원본의 snippet). 빈 Html 도 '있는' 것으로 본다(원본은 snippet 함수가 있으면 참이다).
import { html } from '../../core'
import type { Component, Html } from '../../core'

export interface PortalConsumerProps {
    children?: Html
}

export const PortalConsumer: Component<PortalConsumerProps> = async ({ children }) => {
    if (children !== undefined) {
        return html`${children}`
    }
    return html`<div class="empty-portal"></div>`
}
