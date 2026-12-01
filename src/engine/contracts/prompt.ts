// 프롬프트 재료를 만드는 데 채팅 보내기가 인자로 받는 함수 타입.
import type { OpenAIChat } from '../../domain/chat'
import type { character } from '../../domain/character'

// 원본: reference/src/ts/process/exampleMessages.ts:5 (exampleMessage)
// 실제 구현: src/engine/prompt/exampleMessages.ts 의 exampleMessage(ctx, char, userName)
export type ExampleMessage = (char: character, userName: string) => OpenAIChat[]

// 원본: reference/src/ts/parser/chatML.ts:3 (parseChatML). <|im_start|> 로 시작하지 않으면 null
// 실제 구현: src/engine/prompt/chatML.ts 의 parseChatML(ctx, data)
export type ParseChatML = (data: string) => OpenAIChat[] | null
