// 설정의 화면 쪽(원본 reference/src/lib/Setting/Pages/DisplaySettings.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   '테마' 단추 onclick (submenu = 0. 20-22행)            → setSubmenu (인자 index 0)
//   '크기와 속도' 단추 onclick (submenu = 1. 29-31행)      → setSubmenu (인자 index 1)
//   '그 밖' 단추 onclick (submenu = 2. 38-40행)            → setSubmenu (인자 index 2)
// submenu 는 이 컴포넌트의 $state(처음 값은 DBState.db.useLegacyGUI ? -1 : 0)이다. 서버판은 지역 상태이다. DB 를 고치지 않는다.
import type { Database } from '../../../../../domain/database'
import { ActionInputError } from '../../../../session/actions'
import type { ActionRegistry } from '../../../../session/actions'
import type { LocalStateAccess } from '../../../../session/localState'
import { isRecord, parseNone } from '../../../core/args'

export const DISPLAY_SETTINGS = 'lib/Setting/Pages/DisplaySettings.svelte'

export const DISPLAY_SETTINGS_ACTION = {
    setSubmenu: `${DISPLAY_SETTINGS}#setSubmenu`,
} as const

// 원본 DisplaySettings.svelte:12 의 $state submenu
export function displaySettingsLocalState(local: LocalStateAccess, db: Pick<Database, 'useLegacyGUI'>) {
    return {
        submenu: local.store<number>(DISPLAY_SETTINGS, 'submenu', () => (db.useLegacyGUI ? -1 : 0)),
    }
}

interface SubmenuArgs {
    index: 0 | 1 | 2
}

export function registerDisplaySettingsActions(registry: ActionRegistry, deps: { getDatabase: () => Database }): void {
    registry.register<SubmenuArgs, null>({
        name: DISPLAY_SETTINGS_ACTION.setSubmenu,
        parseArgs(raw) {
            if (!isRecord(raw) || (raw.index !== 0 && raw.index !== 1 && raw.index !== 2)) {
                throw new ActionInputError('index 가 0, 1, 2 가 아니다')
            }
            return { index: raw.index }
        },
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session, args }) {
            displaySettingsLocalState(session.local, deps.getDatabase()).submenu.set(args.index)
        },
    })
}
