// 원본: reference/src/lib/Setting/Pages/Display/NullableTextColorToggle.svelte (전체)
//
// 글자 영역 색 켜기·끄기. 동작은 src/app/actions/Setting/Pages/Display/NullableTextColorToggleActions.ts 에 있다.
// props 는 설정 항목의 componentProps(field, labelKey, defaultColor)이다. 켤 때의 기본 색은 서버가 항목 데이터에서 찾으므로 동작 인자에는 field 만 싣는다.
import { NULLABLE_TEXT_COLOR_TOGGLE, NULLABLE_TEXT_COLOR_TOGGLE_ACTION as A } from '../../../../app/actions/Setting/Pages/Display/NullableTextColorToggleActions'
import { act, attr, dep, html, regionId } from '../../../core'
import type { Component } from '../../../core'
import { CheckInput } from '../../../UI/GUI/CheckInput'

export interface NullableTextColorToggleProps {
    field: 'textScreenColor' | 'textScreenBorder'
    labelKey: 'textBackgrounds' | 'textScreenBorder'
    defaultColor: string
}

export const NullableTextColorToggle: Component<NullableTextColorToggleProps> = async (props, ctx) => {
    const { field, labelKey } = props
    return ctx.region(regionId(NULLABLE_TEXT_COLOR_TOGGLE, field), [dep.dbField(field)], async (c) => {
        const currentValue = c.getDatabase()![field]
        const label = c.language[labelKey]
        if (currentValue) {
            const check = await CheckInput({ check: true, onChange: { name: A.clear, args: { field } }, name: label, hiddenName: true }, c)
            return html`<div class="flex items-center mt-2">${check}<input type="color" class="style2 text-sm mr-2"${attr('value', currentValue)}${act({ name: A.setColor, args: { field }, event: 'input', value: 'self' })}><span>${label}</span></div>`
        }
        const check = await CheckInput({ check: false, onChange: { name: A.enable, args: { field } }, name: label }, c)
        return html`<div class="flex items-center mt-2">${check}</div>`
    })
}
