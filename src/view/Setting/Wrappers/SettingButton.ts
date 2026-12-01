// 원본: reference/src/lib/Setting/Wrappers/SettingButton.svelte
// 눌렀을 때 일은 SETTING_BUTTON_ACTION.click 이 한다. 원본은 item.options.onClick 이 없으면 onclick 을 달지 않은 것과 같으므로 동작 참조를 주지 않는다.
import { html } from '../../core'
import { SETTING_BUTTON_ACTION } from '../../../app/actions/Setting/Wrappers/SettingButtonActions'
import { getLabel } from '../../../app/setting/utils'
import { Button } from '../../UI/GUI/Button'
import type { SettingWrapper } from './wrapperProps'

export const SettingButton: SettingWrapper = async ({ item }, c) => {
    return Button({
        className: item.classes ?? 'mt-4',
        onclick: item.options?.onClick ? { name: SETTING_BUTTON_ACTION.click, args: { id: item.id } } : undefined,
        children: html`${getLabel(item, c.language)}`,
    }, c)
}
