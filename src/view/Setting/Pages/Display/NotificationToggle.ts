// 원본: reference/src/lib/Setting/Pages/Display/NotificationToggle.svelte (전체)
// 알림 체크 칸. 동작은 src/app/actions/Setting/Pages/Display/NotificationToggleActions.ts 에 있다.
// bind:check 는 set, onChange 는 change 로 단다(CheckInput 이 같은 change 이벤트에서 bind 를 먼저 부르고 onChange 를 부른다).
// 브라우저 알림 권한 확인·요청은 브라우저에서만 되는 일이다(그 파일 머리 주석).
import { NOTIFICATION_TOGGLE, NOTIFICATION_TOGGLE_ACTION as A } from '../../../../app/actions/Setting/Pages/Display/NotificationToggleActions'
import { dep, html, regionId } from '../../../core'
import type { Component } from '../../../core'
import { CheckInput } from '../../../UI/GUI/CheckInput'

export const NotificationToggle: Component = async (_props, ctx) => {
    return ctx.region(regionId(NOTIFICATION_TOGGLE), [dep.dbField('notification')], async (c) => {
        const db = c.getDatabase()!
        const check = await CheckInput({ check: db.notification, bind: { name: A.set }, onChange: { name: A.change }, name: c.language.notification }, c)
        return html`<div class="flex items-center mt-2">${check}</div>`
    })
}
