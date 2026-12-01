// 사용자 지정 사이드바 설정 단추(원본 reference/src/lib/Setting/Pages/Advanced/CustomSidebarConfigButton.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   Button 의 onclick (customSideBarConfigDialogStore.open = true. 7-10행)  → open
// 열린 창 상태는 세션의 화면 상태이다. DB 를 고치지 않는다.
import type { ActionRegistry } from '../../../../session/actions'
import { parseNone } from '../../../core/args'

export const CUSTOM_SIDEBAR_CONFIG_BUTTON = 'lib/Setting/Pages/Advanced/CustomSidebarConfigButton.svelte'

export const CUSTOM_SIDEBAR_CONFIG_BUTTON_ACTION = {
    open: `${CUSTOM_SIDEBAR_CONFIG_BUTTON}#open`,
} as const

export function registerCustomSidebarConfigButtonActions(registry: ActionRegistry): void {
    registry.register<null, null>({
        name: CUSTOM_SIDEBAR_CONFIG_BUTTON_ACTION.open,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            session.stores.customSideBarConfigDialogStore.open = true
        },
    })
}
