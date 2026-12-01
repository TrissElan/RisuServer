// 원본: reference/src/lib/Setting/Wrappers/SettingSlider.svelte
// 값 읽기·쓰기는 SettingCheck.ts 머리 주석과 같다(SETTING_SLIDER_ACTION.set).
// customText 는 함수이면 지금 값으로 부른 결과, 아니면 그 글이다(원본 $derived).
import { av, EMPTY, html } from '../../core'
import { SETTING_SLIDER_ACTION } from '../../../app/actions/Setting/Wrappers/SettingSliderActions'
import { getLabel, getSettingValue } from '../../../app/setting/utils'
import { Help } from '../../Others/Help'
import { SliderInput } from '../../UI/GUI/SliderInput'
import type { SettingWrapper } from './wrapperProps'

export const SettingSlider: SettingWrapper = async ({ item, ctx }, c) => {
    const value = getSettingValue(item, ctx)
    const customText = typeof item.options?.customText === 'function'
        ? item.options.customText(value)
        : item.options?.customText
    const label = html`<span class="text-textcolor ${av(item.classes ?? '')}">${getLabel(item, c.language)} ${item.helpKey ? await Help({ key: item.helpKey as never }, c) : EMPTY}</span>`
    const slider = await SliderInput({
        marginBottom: true,
        min: item.options?.min,
        max: item.options?.max,
        step: item.options?.step,
        fixed: item.options?.fixed,
        multiple: item.options?.multiple,
        disableable: item.options?.disableable,
        customText,
        value,
        bind: { name: SETTING_SLIDER_ACTION.set, args: { id: item.id } },
    }, c)
    return html`${label} ${slider}`
}
