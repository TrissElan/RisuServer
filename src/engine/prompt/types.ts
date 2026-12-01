// 프롬프트 문자열화와 템플릿이 바깥에서 받는 함수의 타입.
import type { RisuChatParser } from '../contracts/cbs'

// 원본: reference/src/ts/parser/parser.svelte.ts 의 risuChatParser (CBS 해석).
// 이 폴더는 CBS 해석기를 가져오지 않고 연결하는 쪽이 RisuChatParser 를 넘겨 준다.
export interface ChatParserContext {
    chatParser: RisuChatParser
}
