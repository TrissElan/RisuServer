// 사용자 지정 배경 켜기(원본 reference/src/lib/Setting/Pages/Display/CustomBackgroundToggle.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   Check 의 onChange(check) (9-23행)  → toggle (입력 true/false)
// 켜면 먼저 '-' 를 넣고(그림을 고르는 동안), 그림을 고르지 않으면 ''(꺼짐)으로 되돌린다. 고르면 saveImage(= saveAsset)로 저장한 경로를 넣는다.
// 값이 바뀔 때마다 알려, 고르는 동안의 모습(켜진 칸)도 화면에 나온다. 파일 고르기는 브라우저의 일이라 SettingEnv(deps.getEnv)가 한다.
import type { ActionRegistry } from '../../../../session/actions'
import { parseBoolean, parseNone } from '../../../core/args'
import type { DisplayActionDeps } from './displayActionDeps'

export const CUSTOM_BACKGROUND_TOGGLE = 'lib/Setting/Pages/Display/CustomBackgroundToggle.svelte'

export const CUSTOM_BACKGROUND_TOGGLE_ACTION = {
    toggle: `${CUSTOM_BACKGROUND_TOGGLE}#toggle`,
} as const

export function registerCustomBackgroundToggleActions(registry: ActionRegistry, deps: DisplayActionDeps): void {
    registry.register<null, boolean>({
        name: CUSTOM_BACKGROUND_TOGGLE_ACTION.toggle,
        parseArgs: parseNone,
        parseInput: parseBoolean,
        async run({ session, input, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            if (input) {
                db.customBackground = '-'
                notifyDatabaseChanged('customBackground')
                const d = (await deps.getEnv(session).pickFiles(['png', 'webp', 'gif']))[0]
                if (!d) {
                    db.customBackground = ''
                    notifyDatabaseChanged('customBackground')
                    return
                }
                const img = await deps.assets.saveAsset(d.data)
                db.customBackground = img
            } else {
                db.customBackground = ''
            }
            notifyDatabaseChanged('customBackground')
        },
    })
}
