// 원본: reference/src/lib/Setting/Pages/Display/CustomBackgroundToggle.svelte (전체)
// 사용자 지정 배경 체크 칸. 동작은 src/app/actions/Setting/Pages/Display/CustomBackgroundToggleActions.ts 에 있다(그림 고르기는 브라우저 파일 수단).
import { CUSTOM_BACKGROUND_TOGGLE, CUSTOM_BACKGROUND_TOGGLE_ACTION as A } from '../../../../app/actions/Setting/Pages/Display/CustomBackgroundToggleActions'
import { dep, html, regionId } from '../../../core'
import type { Component } from '../../../core'
import { CheckInput } from '../../../UI/GUI/CheckInput'

export const CustomBackgroundToggle: Component = async (_props, ctx) => {
    return ctx.region(regionId(CUSTOM_BACKGROUND_TOGGLE), [dep.dbField('customBackground')], async (c) => {
        const db = c.getDatabase()!
        const check = await CheckInput({ check: db.customBackground !== '', onChange: { name: A.toggle }, name: c.language.useCustomBackground }, c)
        return html`<div class="flex items-center mt-2">${check}</div>`
    })
}
