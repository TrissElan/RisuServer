// 모바일 화면 바닥 단추 줄(원본 reference/src/lib/Mobile/MobileFooter.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   RisuRealm·캐릭터·설정 단추 onclick={() => { MobileGUIStack.set(0|1|2) }} (13-15, 19-21, 25-27행) → setGUIStack (인자 value: 0, 1, 2)
//   캐릭터 설정 하위 메뉴 단추 onclick={() => { CharConfigSubMenu.set(0..5) }} (37-96행)                → setCharConfigSubMenu (인자 value: 0..5)
import { ActionInputError } from '../../session/actions'
import { parseNone } from '../core/args'
import type { ActionRegistry } from '../../session/actions'

export const MOBILE_FOOTER = 'lib/Mobile/MobileFooter.svelte'

export const MOBILE_FOOTER_ACTION = {
    setGUIStack: `${MOBILE_FOOTER}#setGUIStack`,
    setCharConfigSubMenu: `${MOBILE_FOOTER}#setCharConfigSubMenu`,
} as const

function parseValueArgs(max: number): (raw: unknown) => { value: number } {
    return (raw) => {
        const value = (raw as { value?: unknown } | null)?.value
        if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > max) {
            throw new ActionInputError(`value 는 0 이상 ${max} 이하의 정수여야 한다`)
        }
        return { value }
    }
}

export function registerMobileFooterActions(registry: ActionRegistry): void {
    registry.register<{ value: number }, null>({
        name: MOBILE_FOOTER_ACTION.setGUIStack, parseArgs: parseValueArgs(2), parseInput: parseNone, touchesDatabase: false,
        run({ session, args }) {
            session.stores.MobileGUIStack.set(args.value)
        },
    })
    registry.register<{ value: number }, null>({
        name: MOBILE_FOOTER_ACTION.setCharConfigSubMenu, parseArgs: parseValueArgs(5), parseInput: parseNone, touchesDatabase: false,
        run({ session, args }) {
            session.stores.CharConfigSubMenu.set(args.value)
        },
    })
}
