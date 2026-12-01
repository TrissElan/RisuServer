// 설정 항목 Wrapper SettingButton(원본 reference/src/lib/Setting/Wrappers/SettingButton.svelte)의 동작.
//
// 원본 핸들러 → 동작
//   Button 의 onclick={item.options?.onClick} (14행)   → click
// 눌리면 항목 데이터의 options.onClick 을 부른다(원본은 인자 없이 불렀다. 서버판은 바깥 일 묶음 SettingEnv 를 받는다).
// onClick 이 없는 항목은 눌러도 아무 일도 없다(원본에서 onclick 이 undefined). 부르는 동안 DB 를 고칠 수 있으므로 끝난 뒤 DB 바뀜을 알린다.
import type { ActionRegistry } from '../../../session/actions'
import { parseNone } from '../../core/args'
import { findSettingItem, settingItemArgsParser, settingWrapperAction } from './settingWrapperModel'
import type { SettingActionDeps, SettingItemArgs } from './settingWrapperModel'

export const SETTING_BUTTON_ACTION = {
    click: settingWrapperAction('SettingButton', 'click'),
} as const

export function registerSettingButtonActions(registry: ActionRegistry, deps: SettingActionDeps): void {
    registry.register<SettingItemArgs, null>({
        name: SETTING_BUTTON_ACTION.click,
        parseArgs: settingItemArgsParser(deps, 'button'),
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const onClick = findSettingItem(deps, args.id, 'button').options?.onClick
            if (!onClick) {
                return
            }
            try {
                await onClick(deps.getEnv(session))
            } finally {
                notifyDatabaseChanged()
            }
        },
    })
}
