// 설정 항목 Wrapper SettingSelect(원본 reference/src/lib/Setting/Wrappers/SettingSelect.svelte)의 동작.
//
// 원본 핸들러 → 동작
//   SelectInput 의 bind:value={localValue} 와 write-back effect (14-28, 45행)   → set
// 입력은 고른 option 의 값(글)이다. 서버는 그 값이 항목 데이터의 선택지(options.selectOptions)에 있는 값인지 확인한다(조건과 상관없이 데이터에 적힌 값). 없으면 DB 에 쓰지 않는다.
// 원본의 '고른 값이 조건 때문에 사라지면 마지막 선택지로 바꾸는 effect'(30-35, 36-42행)는 동작이 아니라 화면을 그릴 때의 일이다(src/view/Setting/Wrappers/SettingSelect.ts 머리 주석).
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import { parseText } from '../../core/args'
import { registerSettingValueAction, settingWrapperAction } from './settingWrapperModel'
import type { SettingActionDeps } from './settingWrapperModel'

export const SETTING_SELECT_ACTION = {
    set: settingWrapperAction('SettingSelect', 'set'),
} as const

export function registerSettingSelectActions(registry: ActionRegistry, deps: SettingActionDeps): void {
    registerSettingValueAction(registry, deps, 'SettingSelect', {
        handler: 'set',
        type: 'select',
        parseInput: parseText,
        check(item, input) {
            if (!(item.options?.selectOptions ?? []).some((option) => option.value === input)) {
                throw new ActionInputError('선택지에 없는 값이다')
            }
        },
    })
}
