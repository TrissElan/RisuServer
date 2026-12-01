// 설정 항목 Wrapper SettingSlider(원본 reference/src/lib/Setting/Wrappers/SettingSlider.svelte)의 동작.
//
// 원본 핸들러 → 동작
//   SliderInput 의 bind:value={localValue} 와 write-back effect (14-28, 52행)   → set
// 입력이 오면 항목 데이터에서 항목(id)을 찾아, 값이 DB 의 현재 값과 다를 때만 setSettingValue 로 쓴다(원본 write-back effect 와 같다). 규칙은 ./settingWrapperModel.ts.
import type { ActionRegistry } from '../../../session/actions'
import { parseNullableNumber } from '../../core/args'
import { registerSettingValueAction, settingWrapperAction } from './settingWrapperModel'
import type { SettingActionDeps } from './settingWrapperModel'

export const SETTING_SLIDER_ACTION = {
    set: settingWrapperAction('SettingSlider', 'set'),
} as const

export function registerSettingSliderActions(registry: ActionRegistry, deps: SettingActionDeps): void {
    registerSettingValueAction(registry, deps, 'SettingSlider', {
        handler: 'set',
        type: 'slider',
        parseInput: (raw) => parseNullableNumber(raw, 'value'),
    })
}
