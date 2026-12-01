// 설정 항목 Wrapper SettingColor(원본 reference/src/lib/Setting/Wrappers/SettingColor.svelte)의 동작.
//
// 원본 핸들러 → 동작
//   ColorInput 의 bind:value={localValue} 와 write-back effect (13-27, 34행)   → set
// 입력은 색 글('#rrggbb' 등) 또는 null(options.nullable 인 항목에서 색을 지울 때)이다.
// 입력이 오면 항목 데이터에서 항목(id)을 찾아, 값이 DB 의 현재 값과 다를 때만 setSettingValue 로 쓴다. 규칙은 ./settingWrapperModel.ts.
// ColorInput 은 색을 바꾸면 '#rrggbb'(투명도가 있었으면 붙여), 비우는 단추를 누르면 null 을 부모의 bind 동작에 준다(src/app/actions/UI/GUI/ColorInputActions.ts).
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import { registerSettingValueAction, settingWrapperAction } from './settingWrapperModel'
import type { SettingActionDeps } from './settingWrapperModel'

export const SETTING_COLOR_ACTION = {
    set: settingWrapperAction('SettingColor', 'set'),
} as const

const HEX_COLOR = /^#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?$/

function parseColor(raw: unknown): string | null {
    if (raw === null) {
        return null
    }
    if (typeof raw !== 'string') {
        throw new ActionInputError('색이 글이 아니다')
    }
    if (!HEX_COLOR.test(raw)) {
        throw new ActionInputError('색이 #rrggbb 또는 #rrggbbaa 모양이 아니다')
    }
    return raw
}

export function registerSettingColorActions(registry: ActionRegistry, deps: SettingActionDeps): void {
    registerSettingValueAction(registry, deps, 'SettingColor', {
        handler: 'set',
        type: 'color',
        parseInput: parseColor,
        check(item, input) {
            if (input === null && item.options?.nullable !== true) {
                throw new ActionInputError('비울 수 없는 색 항목이다')
            }
        },
    })
}
