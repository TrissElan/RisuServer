// 사용자 화면에서 주소를 여는 곳(구현 없음). 원본이 브라우저 창을 열던 자리에 쓴다.
export interface UrlOpener {
    // 원본: reference/src/ts/globalApi.svelte.ts:1329-1336 (openURL. Node 서버판은 window.open(url, "_blank"))
    openURL(url: string): void
}
