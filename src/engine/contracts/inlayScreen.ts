// 채팅 글 속 감정·그림 표식을 바꾸는 처리를 채팅 보내기가 인자로 받을 때 쓰는 함수 타입.
import type { character } from '../../domain/character'

// 원본: reference/src/ts/process/inlayScreen.ts:7-50 (runInlayScreen)
// 실제 구현: src/engine/inlay/inlayScreen.ts 의 runInlayScreen(deps, char, data)
export type RunInlayScreen = (char: character, data: string) => { text: string, promise?: Promise<string> }
