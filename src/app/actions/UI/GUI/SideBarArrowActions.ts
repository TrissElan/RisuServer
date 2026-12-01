// 사이드바 여닫이 화살표(원본 reference/src/lib/UI/GUI/SideBarArrow.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   닫기 단추 onclick={() => {sideBarClosing.set(true)}} (9행)                                  → close
//   열기 단추 onclick={() => {sideBarClosing.set(false); sideBarStore.set(true)}} (13-15행)      → open
// 인자 없이 세션의 스토어를 고친다.
import { parseNone } from '../../core/args'
import type { ActionRegistry } from '../../../session/actions'

export const SIDE_BAR_ARROW_ACTION = {
    close: 'lib/UI/GUI/SideBarArrow.svelte#close',
    open: 'lib/UI/GUI/SideBarArrow.svelte#open',
} as const

export function registerSideBarArrowActions(registry: ActionRegistry): void {
    registry.register<null, null>({
        name: SIDE_BAR_ARROW_ACTION.close,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session }) {
            session.stores.sideBarClosing.set(true)
        },
    })

    registry.register<null, null>({
        name: SIDE_BAR_ARROW_ACTION.open,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session }) {
            session.stores.sideBarClosing.set(false)
            session.stores.sideBarStore.set(true)
        },
    })
}
