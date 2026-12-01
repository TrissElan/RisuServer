// 보일 때 그리는 옮겨 그리기(원본 reference/src/lib/UI/GUI/LazyPortal.svelte)의 이벤트 핸들러에 해당하는 동작과 지역 상태.
//
// 원본 핸들러 → 동작
//   IntersectionObserver 콜백 (22-31행: intersectionRatio > 0.5 이면 seen = true 로 하고 관찰을 멈춘다)   → seen
// 한 번 본 뒤에는 되돌리지 않는다(원본도 seen 을 다시 거짓으로 하지 않는다). 칸마다 다른 id(서버만 쓰는 prop)를 지역 상태의 항목 식별자로 쓴다.
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import type { LocalStateAccess } from '../../../session/localState'
import { isRecord, parseNone } from '../../core/args'

export const LAZY_PORTAL = 'lib/UI/GUI/LazyPortal.svelte'

export const LAZY_PORTAL_ACTION = {
    seen: `${LAZY_PORTAL}#seen`,
} as const

// 원본 LazyPortal.svelte:18 의 $state seen
export function lazyPortalLocalState(local: LocalStateAccess, instance: string) {
    return {
        seen: local.store(LAZY_PORTAL, 'seen', () => false, instance),
    }
}

export function registerLazyPortalActions(registry: ActionRegistry): void {
    registry.register<{ instance: string }, null>({
        name: LAZY_PORTAL_ACTION.seen,
        parseArgs(raw) {
            if (!isRecord(raw) || typeof raw.instance !== 'string') {
                throw new ActionInputError('인자가 틀렸다')
            }
            return { instance: raw.instance }
        },
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session, args }) {
            lazyPortalLocalState(session.local, args.instance).seen.set(true)
        },
    })
}
