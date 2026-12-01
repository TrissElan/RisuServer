// 세션 하나의 ScreenRefresh 구현. 원본이 ReloadGUIPointer·ReloadChatPointer 를 올리던 방식 그대로이다.
// ReloadGUIPointer 가 올라갈 때 ReloadChatPointer 를 {} 로 비우고 스크립트 캐시를 비우는 구독(원본 stores.svelte.ts:184-187)은
// createSessionStores 가 건다.
import type { ScreenRefresh } from '../../ports/screenRefresh'
import type { SessionStore } from './store'

export interface SessionScreenRefreshDeps {
    ReloadGUIPointer: SessionStore<number>
    ReloadChatPointer: SessionStore<Record<number, number>>
}

export function createSessionScreenRefresh(deps: SessionScreenRefreshDeps): ScreenRefresh {
    return {
        // 원본: reference/src/ts/stores.svelte.ts:41 (ReloadGUIPointer.set(get(ReloadGUIPointer)+1))
        reloadGui() {
            deps.ReloadGUIPointer.set(deps.ReloadGUIPointer.get() + 1)
        },
        // 원본: reference/src/ts/stores.svelte.ts:42 (ReloadChatPointer.update(v => { v[index] = (v[index] ?? 0) + 1; return v }))
        reloadChatAt(index: string | number) {
            const v = deps.ReloadChatPointer.get() as Record<string | number, number>
            v[index] = (v[index] ?? 0) + 1
            deps.ReloadChatPointer.set(v)
        },
    }
}
