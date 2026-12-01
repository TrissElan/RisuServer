// CharConfig 의 탭 바(원본 reference/src/lib/SideBars/CharConfig.svelte 249-277행)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   탭 단추 일곱 onclick (251-274행: $CharConfigSubMenu = 0/1/3/5/4/2/6) → setSubmenu (인자 index)
//
// 원본은 $CharConfigSubMenu 스토어를 직접 바꿨다. 서버판은 세션의 CharConfigSubMenu 스토어를 바꾼다(화면 상태만 바꾼다).
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import type { Session } from '../../../session/session'
import { isRecord, parseNone } from '../../core/args'
import { CHAR_CONFIG } from './charConfigState'

export const CHAR_CONFIG_TAB_ACTION = {
    setSubmenu: `${CHAR_CONFIG}#setSubmenu`,
} as const

// 원본 251-274행의 탭 번호. 원본에 있는 번호만 받는다.
const SUBMENUS = [0, 1, 2, 3, 4, 5, 6] as const

interface SubmenuArgs {
    index: number
}

function parseSubmenuArgs(raw: unknown): SubmenuArgs {
    if (!isRecord(raw) || typeof raw.index !== 'number' || !(SUBMENUS as readonly number[]).includes(raw.index)) {
        throw new ActionInputError('탭 번호가 틀렸다')
    }
    return { index: raw.index }
}

export interface TabBarActionDeps {
    // TTS 탭(5)으로 들어올 때 음성 목록을 받는다(원본 768-809, 818-825, 1038-1056행). 다른 탭에서는 부르지 않는다.
    onEnterTts?: (session: Session) => Promise<void> | void
}

export function registerTabBarActions(registry: ActionRegistry, deps: TabBarActionDeps = {}): void {
    registry.register<SubmenuArgs, null>({
        name: CHAR_CONFIG_TAB_ACTION.setSubmenu,
        parseArgs: parseSubmenuArgs,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session, args }) {
            session.stores.CharConfigSubMenu.set(args.index)
            if (args.index === 5) {
                await deps.onEnterTts?.(session)
            }
        },
    })
}
