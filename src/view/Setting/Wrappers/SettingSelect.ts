// 원본: reference/src/lib/Setting/Wrappers/SettingSelect.svelte
// 값 읽기·쓰기는 SettingCheck.ts 머리 주석과 같다(SETTING_SELECT_ACTION.set).
//
// 부수 효과 한 곳(원본 38-44행 $effect): 고른 값이 조건(option.condition)으로 사라지면 마지막 선택지의 값으로 바꿔 DB 에 쓴다.
//   서버판은 그리는 중에 DB 를 쓰지 않는다(규약 core/context.ts). 그리는 모습만 원본과 같게 마지막 선택지가 골라진 것으로 그린다.
//   쪽이 열려 있는 동안 DB 에 쓰는 일은 효과(attachSettingOptionEffects. src/app/actions/Setting/Wrappers/SettingOptionEffects.ts)가 같은 판정(src/app/setting/optionReset.ts)으로 한다.
// 제외 기능의 값(options.excludedValues. 예: 번역기 'bergamot')은 선택지에 없는 값이다. 원본 select 는 목록에 없는 값을 받으면 selectedIndex 를 -1 로 두어 빈 칸을 보인다
//   (svelte/src/internal/client/dom/elements/bindings/select.js:109-110). 서버판도 어떤 선택지에도 bound 를 주지 않는다. 서버 HTML 만으로는 브라우저가 첫 선택지를 보인다(보고의 unresolved).
import { av, EMPTY, html } from '../../core'
import { SETTING_SELECT_ACTION } from '../../../app/actions/Setting/Wrappers/SettingSelectActions'
import { resolveSelectValue, visibleSelectOptions } from '../../../app/setting/optionReset'
import { getLabel } from '../../../app/setting/utils'
import { Help } from '../../Others/Help'
import { OptionInput } from '../../UI/GUI/OptionInput'
import { SelectInput } from '../../UI/GUI/SelectInput'
import type { SettingWrapper } from './wrapperProps'

export const SettingSelect: SettingWrapper = async ({ item, ctx }, c) => {
    const options = visibleSelectOptions(item, ctx)
    const value = resolveSelectValue(item, ctx)
    const label = html`<span class="text-textcolor ${av(item.classes ?? 'mt-4')}">${getLabel(item, c.language)} ${item.helpKey ? await Help({ key: item.helpKey as never }, c) : EMPTY}</span>`
    const children = html`${await Promise.all(options.map((opt) => OptionInput({
        value: opt.value,
        // 제외 기능의 값은 어떤 선택지와도 같지 않으므로 bound 가 모두 거짓이다.
        bound: opt.value === value,
        children: html`${opt.labelKey ? (c.language as any)[opt.labelKey] : opt.label}`,
    }, c)))}`
    const select = await SelectInput({
        value,
        bind: { name: SETTING_SELECT_ACTION.set, args: { id: item.id } },
        children,
    }, c)
    return html`${label} ${select}`
}
