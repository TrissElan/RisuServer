// 플러그인 위험 알림창(원본 reference/src/lib/Others/PluginAlertModal.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작(이름은 '<원본 경로>#<핸들러>')
//   'Continue Anyway' 단추(open = false; errors = [])  → continueAnyway
//   'Do Not Install' 단추(open = false)                → doNotInstall
import type { ActionRegistry } from './actions'

export const PLUGIN_ALERT_MODAL = 'lib/Others/PluginAlertModal.svelte'

export const PLUGIN_ALERT_MODAL_ACTION = {
    continueAnyway: `${PLUGIN_ALERT_MODAL}#continueAnyway`,
    doNotInstall: `${PLUGIN_ALERT_MODAL}#doNotInstall`,
} as const

// 이 동작들을 레지스트리에 등록한다. 서버 전체에서 한 번(조립이 부른다).
export function registerPluginAlertModalActions(registry: ActionRegistry): void {
    // 원본: reference/src/lib/Others/PluginAlertModal.svelte:43-48
    registry.register({
        name: PLUGIN_ALERT_MODAL_ACTION.continueAnyway,
        touchesDatabase: false,
        parseArgs: () => null,
        run({ session }) {
            const store = session.stores.pluginAlertModalStore
            store.open = false
            store.errors = []
        },
    })

    // 원본: reference/src/lib/Others/PluginAlertModal.svelte:54-56
    registry.register({
        name: PLUGIN_ALERT_MODAL_ACTION.doNotInstall,
        touchesDatabase: false,
        parseArgs: () => null,
        run({ session }) {
            session.stores.pluginAlertModalStore.open = false
        },
    })
}
