// 원본: reference/src/lib/Setting/Wrappers/SettingSegmented.svelte
//
// 값 쓰기: 다른 Wrapper 와 달리 값을 DB 의 item.bindKey 칸에 바로 묶는다(SETTING_SEGMENTED_ACTION.set. 동작 머리 주석).
//
// 부수 효과 한 곳(원본 24-34행 $effect): 고른 값이 조건(option.condition)으로 사라지면 가장 가까운 숫자(값이 숫자일 때) 또는 마지막 선택지로 바꿔 setSettingValue 로 쓴다.
//   서버판은 그리는 중에 DB 를 쓰지 않는다. 그리는 모습만 원본과 같게 바뀐 값이 골라진 것으로 그린다.
//   쪽이 열려 있는 동안 DB 에 쓰는 일은 효과(attachSettingOptionEffects. src/app/actions/Setting/Wrappers/SettingOptionEffects.ts)가 같은 판정(src/app/setting/optionReset.ts)으로 한다.
import { av, EMPTY, html } from '../../core'
import { SETTING_SEGMENTED_ACTION } from '../../../app/actions/Setting/Wrappers/SettingSegmentedActions'
import { processSegmentOptions, resolveSegmentedValue } from '../../../app/setting/optionReset'
import { getLabel } from '../../../app/setting/utils'
import { Help } from '../../Others/Help'
import { SegmentedControl } from '../../UI/GUI/SegmentedControl'
import type { SettingWrapper } from './wrapperProps'

export const SettingSegmented: SettingWrapper = async ({ item, ctx }, c) => {
    const label = html`<span class="text-textcolor ${av(item.classes ?? '')}">${getLabel(item, c.language)} ${item.showExperimental ? await Help({ key: 'experimental' }, c) : EMPTY} ${item.helpKey ? await Help({ key: item.helpKey as never, unrecommended: item.helpUnrecommended ?? false }, c) : EMPTY}</span>`
    const control = await SegmentedControl({
        value: resolveSegmentedValue(item, ctx, c.language),
        options: processSegmentOptions(item, ctx, c.language),
        bind: { name: SETTING_SEGMENTED_ACTION.set, args: { id: item.id } },
    }, c)
    return html`${label} ${control}`
}
