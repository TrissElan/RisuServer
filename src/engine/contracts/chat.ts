// 채팅 보내기(sendChat)를 다른 영역(트리거, Lua, 플러그인, 화면)이 부를 때 쓰는 함수 타입.
// 구현은 src/engine/chat/sendChat 에 있고, 연결하는 쪽이 설정(DB)·스토어·바깥 함수들을 묶어 이 타입으로 넘긴다.
// 채팅 보내기가 다른 영역에서 받아 쓰는 함수 타입도 둔다.

// 원본: reference/src/ts/process/index.svelte.ts:99-106 (sendChat 의 두 번째 인자. 철자 chatAdditonalTokens 도 원본 그대로)
export interface SendChatArg {
    chatAdditonalTokens?: number
    signal?: AbortSignal
    continue?: boolean
    usedContinueTokens?: number
    preview?: boolean
    previewPrompt?: boolean
}

// 원본: reference/src/ts/process/index.svelte.ts:99-106 (chatProcessIndex 기본값 -1, arg 기본값 {}. 반환 Promise<boolean>)
// 실제 구현: src/engine/chat/sendChat/sendChat.ts 의 sendChat(chatProcessIndex, arg, deps) 에 deps 를 묶은 것
export type SendChat = (chatProcessIndex?: number, arg?: SendChatArg) => Promise<boolean>
