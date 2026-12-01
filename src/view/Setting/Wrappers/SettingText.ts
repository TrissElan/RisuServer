// 원본: reference/src/lib/Setting/Wrappers/SettingText.svelte
// 값 읽기·쓰기는 SettingCheck.ts 머리 주석과 같다(SETTING_TEXT_ACTION.set).
import { av, EMPTY, html } from '../../core'
import { SETTING_TEXT_ACTION } from '../../../app/actions/Setting/Wrappers/SettingTextActions'
import { getLabel, getSettingValue } from '../../../app/setting/utils'
import { Help } from '../../Others/Help'
import { TextInput } from '../../UI/GUI/TextInput'
import type { SettingWrapper } from './wrapperProps'

export const SettingText: SettingWrapper = async ({ item, ctx }, c) => {
    const label = html`<span class="text-textcolor ${av(item.classes ?? '')}">${getLabel(item, c.language)} ${item.helpKey ? await Help({ key: item.helpKey as never }, c) : EMPTY}</span>`
    const input = await TextInput({
        marginBottom: true,
        size: 'sm',
        value: getSettingValue(item, ctx),
        bind: { name: SETTING_TEXT_ACTION.set, args: { id: item.id } },
        placeholder: item.options?.placeholder,
        hideText: item.options?.hideText,
    }, c)
    return html`${label} ${input}`
}
