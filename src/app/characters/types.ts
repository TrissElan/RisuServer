// 캐릭터 다루기 사용 사례들이 함께 쓰는 타입.

// 저장된 그림 경로(예: "assets/<해시>.png")를 화면이 그림으로 쓸 주소로 바꾼다.
// 원본: reference/src/ts/globalApi.svelte.ts:117 (getFileSrc). 주소를 만드는 방식은 화면 계층이 정한다.
export type GetFileSrc = (loc: string) => Promise<string>
