// 원본: reference/src/lib/Setting/Wrappers/SettingHeader.svelte
import { av, html } from '../../core'
import { getLabel } from '../../../app/setting/utils'
import type { SettingWrapper } from './wrapperProps'

export const SettingHeader: SettingWrapper = async ({ item }, c) => {
    const label = getLabel(item, c.language)
    if (item.options?.level === 'h2') {
        return html`<h2 class="mb-2 text-2xl font-bold mt-2 ${av(item.classes ?? '')}">${label}</h2>`
    }
    if (item.options?.level === 'warning') {
        return html`<span class="text-draculared text-xs mb-2 ${av(item.classes ?? '')}">${label}</span>`
    }
    return html`<span class="text-textcolor mt-4 mb-2 ${av(item.classes ?? '')}">${label}</span>`
}
