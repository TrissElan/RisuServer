// 모바일 화면 본문(원본 reference/src/lib/Mobile/MobileBody.svelte)의 이벤트 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   위쪽 탭 단추 세 개의 onclick={() => { $MobileSideBar = 1 }} (20-22, 25-27, 30-32행) → setSideBar (인자 value: 1 채팅, 2 캐릭터, 3 개발 도구)
import { ActionInputError } from '../../session/actions'
import { parseNone } from '../core/args'
import { CHAR_CONFIG_ACTION } from '../SideBars/CharConfig'
import type { ActionRegistry } from '../../session/actions'

export const MOBILE_BODY = 'lib/Mobile/MobileBody.svelte'

export const MOBILE_BODY_ACTION = {
    setSideBar: `${MOBILE_BODY}#setSideBar`,
} as const

function parseSideBarArgs(raw: unknown): { value: 1 | 2 | 3 } {
    const value = (raw as { value?: unknown } | null)?.value
    if (value !== 1 && value !== 2 && value !== 3) {
        throw new ActionInputError('value 는 1, 2, 3 중 하나여야 한다')
    }
    return { value }
}

export function registerMobileBodyActions(registry: ActionRegistry): void {
    registry.register<{ value: 1 | 2 | 3 }, null>({
        name: MOBILE_BODY_ACTION.setSideBar, parseArgs: parseSideBarArgs, parseInput: parseNone, touchesDatabase: false,
        async run({ session, args }) {
            session.stores.MobileSideBar.set(args.value)
            // 원본 CharConfig.svelte 의 $effect.pre: 캐릭터 설정 탭(2)이 보이게 되면 open 을 부른다(TTS 기본값, 음성 목록)
            if (args.value !== 2 || !registry.has(CHAR_CONFIG_ACTION.open)) {
                return
            }
            const result = registry.start(session, CHAR_CONFIG_ACTION.open, null, null)
            if (result.status === 'started') {
                await result.done
            }
        },
    })
}
