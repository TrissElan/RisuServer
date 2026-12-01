// 설정 항목 Wrapper SettingCheck(원본 reference/src/lib/Setting/Wrappers/SettingCheck.svelte)의 동작.
//
// 원본 핸들러 → 동작
//   Check 의 bind:check={localValue} 와 write-back effect (16-30, 34행)   → set
// 입력이 오면 항목 데이터에서 항목(id)을 찾아, 값이 DB 의 현재 값과 다를 때만 setSettingValue 로 쓴다(원본 write-back effect 와 같다). 규칙은 ./settingWrapperModel.ts.
import type { ActionRegistry } from '../../../session/actions'
import { parseBoolean } from '../../core/args'
import { registerSettingValueAction, settingWrapperAction } from './settingWrapperModel'
import type { SettingActionDeps } from './settingWrapperModel'

export const SETTING_CHECK_ACTION = {
    set: settingWrapperAction('SettingCheck', 'set'),
} as const

export function registerSettingCheckActions(registry: ActionRegistry, deps: SettingActionDeps): void {
    registerSettingValueAction(registry, deps, 'SettingCheck', {
        handler: 'set',
        type: 'check',
        parseInput: parseBoolean,
    })
}
