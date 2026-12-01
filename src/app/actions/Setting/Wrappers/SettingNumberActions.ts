// 설정 항목 Wrapper SettingNumber(원본 reference/src/lib/Setting/Wrappers/SettingNumber.svelte)의 동작.
//
// 원본 핸들러 → 동작
//   NumberInput 의 bind:value={localValue} 와 write-back effect (14-28, 41행)   → set
// 입력 칸이 비면 null 이 온다(원본 NumberInput 의 bind:value 와 같다). 그대로 쓴다.
// 입력이 오면 항목 데이터에서 항목(id)을 찾아, 값이 DB 의 현재 값과 다를 때만 setSettingValue 로 쓴다(원본 write-back effect 와 같다). 규칙은 ./settingWrapperModel.ts.
import type { ActionRegistry } from '../../../session/actions'
import { parseNullableNumber } from '../../core/args'
import { registerSettingValueAction, settingWrapperAction } from './settingWrapperModel'
import type { SettingActionDeps } from './settingWrapperModel'

export const SETTING_NUMBER_ACTION = {
    set: settingWrapperAction('SettingNumber', 'set'),
} as const

export function registerSettingNumberActions(registry: ActionRegistry, deps: SettingActionDeps): void {
    registerSettingValueAction(registry, deps, 'SettingNumber', {
        handler: 'set',
        type: 'number',
        parseInput: (raw) => parseNullableNumber(raw, 'value'),
    })
}
