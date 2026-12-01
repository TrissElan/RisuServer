// 화면 갱신을 알리는 곳(구현 없음).
export interface ScreenRefresh {
    // 원본: reference/src/ts/stores.svelte.ts:41 (ReloadGUIPointer.set(get(ReloadGUIPointer)+1)).
    // 구독(stores.svelte.ts:183-186)이 채팅별 갱신 표시 ReloadChatPointer 를 {} 로 비우고 resetScriptCache() 를 부른다(구현하는 쪽이 정규식 스크립트 캐시도 비운다).
    reloadGui(): void
    // 원본: reference/src/ts/stores.svelte.ts:42 (ReloadChatPointer.update(v => { v[index] = (v[index] ?? 0) + 1 }))
    // 트리거는 문자열(reference/src/ts/process/triggers.ts:707-708), Lua 는 숫자(reference/src/ts/process/scriptings.ts:324-331)를 해석하지 않고 그대로 넘긴다.
    reloadChatAt(index: string | number): void
}
