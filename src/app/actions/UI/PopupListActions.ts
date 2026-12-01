// 떠 있는 창(원본 reference/src/lib/UI/PopupList.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   document 의 click 리스너 close (26-28행, 30-37행: popupStore.children = null)   → close
// 원본은 문서 어디를 눌러도 닫힌다(mount 직후 sleep(0) 뒤에 단다). 서버판 view 는 창의 data-act-docclick 으로 같게 한다(창이 화면에 있는 동안 문서 어디의 click 이든 이 동작을 보낸다).
// 창이 그려지기 전의 click 은 오지 않으므로 창을 연 단추의 click 으로 바로 닫히지 않는다(원본의 sleep(0)과 같은 효과).
// 창이 떠 있을 때 메뉴 단추(PopupButton)를 누르면 단추의 click 은 data-stop 으로 멈춰 이 동작이 오지 않는다. 원본은 close 가 먼저 돌고 단추의 일이 뒤에 도는데(단추의 sleep(0)),
// 서버판은 단추의 요청이 먼저 가므로 close 가 뒤에 오면 방금 연 창을 닫아 버린다. 단추의 toggle 이 원본의 '먼저 close, 그다음 toggle' 결과를 그대로 낸다.
// popupStore.openId 는 원본도 건드리지 않는다.
import { parseNone } from '../core/args'
import type { ActionRegistry } from '../../session/actions'

export const POPUP_LIST = 'lib/UI/PopupList.svelte'

export const POPUP_LIST_ACTION = {
    close: `${POPUP_LIST}#close`,
} as const

export function registerPopupListActions(registry: ActionRegistry): void {
    registry.register<null, null>({
        name: POPUP_LIST_ACTION.close,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            session.stores.popupStore.children = null
        },
    })
}
