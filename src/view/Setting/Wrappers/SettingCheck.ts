// 원본: reference/src/lib/Setting/Wrappers/SettingCheck.svelte
//
// 값 읽기·쓰기: 원본은 지역 값(localValue)을 DB 에서 읽어 오고(effect), 사용자가 바꾸면 DB 와 다를 때만 setSettingValue 로 썼다.
// 서버판은 DB 값을 그대로 그리고, 체크가 바뀌면 SETTING_CHECK_ACTION.set 이 항목 번호(id)와 새 값을 받아 같은 일을 한다.
// 원본의 Check 는 `bind:check` 값이 undefined 이면 자식의 기본값(false)을 부모 값에 되써 넣는다. 서버판은 DB 를 쓰지 않고 체크 안 됨으로 그린다.
import { av, EMPTY, html } from '../../core'
import { SETTING_CHECK_ACTION } from '../../../app/actions/Setting/Wrappers/SettingCheckActions'
import { getLabel, getSettingValue } from '../../../app/setting/utils'
import { Help } from '../../Others/Help'
import { CheckInput } from '../../UI/GUI/CheckInput'
import type { SettingWrapper } from './wrapperProps'

export const SettingCheck: SettingWrapper = async ({ item, ctx }, c) => {
    const children = html`${item.showExperimental ? await Help({ key: 'experimental' }, c) : EMPTY} ${item.helpKey ? await Help({ key: item.helpKey as never, unrecommended: item.helpUnrecommended ?? false }, c) : EMPTY}`
    const check = await CheckInput({
        check: getSettingValue(item, ctx),
        name: getLabel(item, c.language),
        bind: { name: SETTING_CHECK_ACTION.set, args: { id: item.id } },
        children,
    }, c)
    return html`<div class="flex items-center ${av(item.classes ?? 'mt-2')}">${check}</div>`
}
