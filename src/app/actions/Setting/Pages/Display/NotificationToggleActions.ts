// 알림 켜기(원본 reference/src/lib/Setting/Pages/Display/NotificationToggle.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   Check 의 bind:check={DBState.db.notification} (12행)  → set (입력 true/false)
//   Check 의 onChange (13-28행)                            → change (CheckInput 이 체크 여부를 입력으로 준다. 쓰지 않는다)
// 원본 Check 는 bind 로 값을 넣은 뒤 onChange 를 부른다(CheckInput 이 같은 change 이벤트에서 두 동작을 이 순서로 부른다).
// change 의 권한 확인과 요청(navigator.permissions.query, Notification.requestPermission)은 브라우저에서만 되는 일이다. deps.notificationPermission 이 한다.
//   원본 순서: 권한을 묻는다(지원하지 않아 던지면 'denied' 로 본다) → 꺼져 있으면 끝 → 'denied' 이면 요청하고, 요청 결과가 'denied' 이면 permissionDenied 오류를 알리고 notification 을 끈다.
import type { ActionRegistry } from '../../../../session/actions'
import { parseBoolean, parseNone } from '../../../core/args'
import type { DisplayActionDeps } from './displayActionDeps'

export const NOTIFICATION_TOGGLE = 'lib/Setting/Pages/Display/NotificationToggle.svelte'

export const NOTIFICATION_TOGGLE_ACTION = {
    set: `${NOTIFICATION_TOGGLE}#set`,
    change: `${NOTIFICATION_TOGGLE}#change`,
} as const

export function registerNotificationToggleActions(registry: ActionRegistry, deps: DisplayActionDeps): void {
    const A = NOTIFICATION_TOGGLE_ACTION
    registry.register<null, boolean>({
        name: A.set,
        parseArgs: parseNone,
        parseInput: parseBoolean,
        run({ input, notifyDatabaseChanged }) {
            deps.getDatabase().notification = input
            notifyDatabaseChanged('notification')
        },
    })

    registry.register<null, boolean>({
        name: A.change,
        parseArgs: parseNone,
        parseInput: parseBoolean,
        async run({ session, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            let state: 'granted' | 'denied' | 'prompt' = 'denied'
            try {
                state = await deps.notificationPermission.query(session)
            } catch {
                // 원본: Some browsers do not support the Permissions API.
            }
            if (!db.notification) {
                return
            }
            if (state === 'denied') {
                const permission = await deps.notificationPermission.request(session)
                if (permission === 'denied') {
                    session.dialog.alertError(deps.getLanguage().permissionDenied)
                    db.notification = false
                    notifyDatabaseChanged('notification')
                }
            }
        },
    })
}
