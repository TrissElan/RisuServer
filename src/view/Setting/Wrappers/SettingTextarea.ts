// 원본: reference/src/lib/Setting/Wrappers/SettingTextarea.svelte
// 값 읽기·쓰기는 SettingCheck.ts 머리 주석과 같다(SETTING_TEXTAREA_ACTION.set).
// TextAreaInput 의 instance(서버만 쓰는 prop. 입력 칸마다 달라야 하는 입력 횟수 세기용)에는 항목 번호를 준다.
import { av, EMPTY, html } from '../../core'
import { SETTING_TEXTAREA_ACTION } from '../../../app/actions/Setting/Wrappers/SettingTextareaActions'
import { getLabel, getSettingValue } from '../../../app/setting/utils'
import { Help } from '../../Others/Help'
import { TextAreaInput } from '../../UI/GUI/TextAreaInput'
import type { SettingWrapper } from './wrapperProps'

export const SettingTextarea: SettingWrapper = async ({ item, ctx }, c) => {
    const label = html`<span class="text-textcolor ${av(item.classes ?? '')}">${getLabel(item, c.language)} ${item.helpKey ? await Help({ key: item.helpKey as never }, c) : EMPTY}</span>`
    const input = await TextAreaInput({
        value: getSettingValue(item, ctx),
        bind: { name: SETTING_TEXTAREA_ACTION.set, args: { id: item.id } },
        placeholder: item.options?.placeholder,
        instance: item.id,
    }, c)
    return html`${label} ${input}`
}
