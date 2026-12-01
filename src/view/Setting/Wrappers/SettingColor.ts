// 원본: reference/src/lib/Setting/Wrappers/SettingColor.svelte
// 값 읽기·쓰기는 SettingCheck.ts 머리 주석과 같다(SETTING_COLOR_ACTION.set).
// ColorInput(src/view/UI/GUI/ColorInput.ts)이 그린다. 비울 수 있는 항목의 빈 값 색(nullColor)은 넘기지 않는다(원본 항목 데이터에 color 항목이 없어 정할 기본색이 없다).
import { av, html } from '../../core'
import { SETTING_COLOR_ACTION } from '../../../app/actions/Setting/Wrappers/SettingColorActions'
import { getLabel, getSettingValue } from '../../../app/setting/utils'
import { ColorInput } from '../../UI/GUI/ColorInput'
import type { SettingWrapper } from './wrapperProps'

export const SettingColor: SettingWrapper = async ({ item, ctx }, c) => {
    const input = await ColorInput({
        value: getSettingValue(item, ctx),
        nullable: item.options?.nullable ?? false,
        bind: { name: SETTING_COLOR_ACTION.set, args: { id: item.id } },
    }, c)
    return html`<div class="flex items-center ${av(item.classes ?? 'mt-2')}">${input}<span class="ml-2">${getLabel(item, c.language)}</span></div>`
}
