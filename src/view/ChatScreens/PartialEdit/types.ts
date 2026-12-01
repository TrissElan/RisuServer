// 원본: reference/src/lib/ChatScreens/PartialEditController.svelte
export interface PartialEditControllerProps {
    messageData: string
    chatIndex: number
    // 원본의 HTMLElement 자리. 서버는 DOM 요소를 들지 않고, 브라우저가 잰 값으로 만든 세션 상태를 읽는다.
    bodyRoot?: null
    blockEditEnabled?: boolean
    dragEditEnabled?: boolean
    translatedView?: boolean
    // 서버만 쓰는 값. 번역 캐시 열쇠의 CBS 조건(firstmsg)에 필요하다(Chat.svelte 가 넘기는 firstMessage).
    firstMessage?: boolean
}
