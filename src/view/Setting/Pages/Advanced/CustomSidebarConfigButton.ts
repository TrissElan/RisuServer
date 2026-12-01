// 원본: reference/src/lib/Setting/Pages/Advanced/CustomSidebarConfigButton.svelte (전체)
// 사용자 지정 사이드바 설정 창을 여는 단추. 동작은 src/app/actions/Setting/Pages/Advanced/CustomSidebarConfigButtonActions.ts 에 있다.
import { CUSTOM_SIDEBAR_CONFIG_BUTTON_ACTION as A } from '../../../../app/actions/Setting/Pages/Advanced/CustomSidebarConfigButtonActions'
import { html } from '../../../core'
import type { Component } from '../../../core'
import { Button } from '../../../UI/GUI/Button'

export const CustomSidebarConfigButton: Component = async (_props, ctx) => {
    return Button({ onclick: { name: A.open }, children: html`${ctx.language.customSidebarConfig}` }, ctx)
}
