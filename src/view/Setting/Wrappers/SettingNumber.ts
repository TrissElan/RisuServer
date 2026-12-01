// 원본: reference/src/lib/Setting/Wrappers/SettingNumber.svelte
// 값 읽기·쓰기는 SettingCheck.ts 머리 주석과 같다(SETTING_NUMBER_ACTION.set).
// 원본도 options.inputClassName, marginBottom 은 읽지 않는다(marginBottom 은 항상 true).
import { av, EMPTY, html } from '../../core'
import { SETTING_NUMBER_ACTION } from '../../../app/actions/Setting/Wrappers/SettingNumberActions'
import { getLabel, getSettingValue } from '../../../app/setting/utils'
import { Help } from '../../Others/Help'
import { NumberInput } from '../../UI/GUI/NumberInput'
import type { SettingWrapper } from './wrapperProps'

export const SettingNumber: SettingWrapper = async ({ item, ctx }, c) => {
    const label = html`<span class="text-textcolor ${av(item.classes ?? '')}">${getLabel(item, c.language)} ${item.helpKey ? await Help({ key: item.helpKey as never }, c) : EMPTY}</span>`
    const input = await NumberInput({
        marginBottom: true,
        size: 'sm',
        min: item.options?.min,
        max: item.options?.max,
        value: getSettingValue(item, ctx),
        bind: { name: SETTING_NUMBER_ACTION.set, args: { id: item.id } },
    }, c)
    return html`${label} ${input}`
}
