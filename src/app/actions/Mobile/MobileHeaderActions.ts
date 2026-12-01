// 모바일 화면 머리(원본 reference/src/lib/Mobile/MobileHeader.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   메뉴에서 돌아가는 단추 onclick={() => { MobileSideBar.set(0) }} (12-14행)        → closeSideBar
//   캐릭터 화면에서 돌아가는 단추 onclick={() => { selectedCharID.set(-1) }} (19-21행) → closeChar
//   메뉴 단추 onclick={() => { MobileSideBar.set(1) }} (28-30행)                     → openSideBar
//   설정 하위 메뉴에서 돌아가는 단추 onclick={() => { SettingsMenuIndex.set(-1) }} (36-38행) → closeSettingsMenu
//   검색 칸의 bind:value={$MobileSearch} (43행)                                        → setSearch (입력 글을 스토어에 넣는다)
// 모두 세션의 화면 스토어만 고친다(DB 를 고치지 않는다).
import { parseNone, parseText } from '../core/args'
import type { ActionRegistry } from '../../session/actions'

export const MOBILE_HEADER = 'lib/Mobile/MobileHeader.svelte'

export const MOBILE_HEADER_ACTION = {
    closeSideBar: `${MOBILE_HEADER}#closeSideBar`,
    closeChar: `${MOBILE_HEADER}#closeChar`,
    openSideBar: `${MOBILE_HEADER}#openSideBar`,
    closeSettingsMenu: `${MOBILE_HEADER}#closeSettingsMenu`,
    setSearch: `${MOBILE_HEADER}#setSearch`,
} as const

export function registerMobileHeaderActions(registry: ActionRegistry): void {
    registry.register<null, null>({
        name: MOBILE_HEADER_ACTION.closeSideBar, parseArgs: parseNone, parseInput: parseNone, touchesDatabase: false,
        run({ session }) {
            session.stores.MobileSideBar.set(0)
        },
    })
    registry.register<null, null>({
        name: MOBILE_HEADER_ACTION.closeChar, parseArgs: parseNone, parseInput: parseNone, touchesDatabase: false,
        run({ session }) {
            session.stores.selectedCharID.set(-1)
        },
    })
    registry.register<null, null>({
        name: MOBILE_HEADER_ACTION.openSideBar, parseArgs: parseNone, parseInput: parseNone, touchesDatabase: false,
        run({ session }) {
            session.stores.MobileSideBar.set(1)
        },
    })
    registry.register<null, null>({
        name: MOBILE_HEADER_ACTION.closeSettingsMenu, parseArgs: parseNone, parseInput: parseNone, touchesDatabase: false,
        run({ session }) {
            session.stores.SettingsMenuIndex.set(-1)
        },
    })
    registry.register<null, string>({
        name: MOBILE_HEADER_ACTION.setSearch, parseArgs: parseNone, parseInput: parseText, touchesDatabase: false,
        run({ session, input }) {
            session.stores.MobileSearch.set(input)
        },
    })
}
