// HypaV3 기억 방식을 채팅 보내기가 인자로 받을 때 쓰는 함수 타입.
import type { Chat, OpenAIChat } from '../../domain/chat'
import type { character, groupChat } from '../../domain/character'
import type { SerializableHypaV3Data } from '../../domain/memory'
import type { ChatTokenizer } from './tokenizer'

// 원본: reference/src/ts/process/memory/hypav3.ts:98-103, 122
// 실제 구현: src/engine/memory/hypav3/hypaMemoryV3.ts 의 hypaMemoryV3(env, chats, currentTokens, maxContextTokens, room, tokenizer). 원본의 char 는 구현이 받지 않는다.
export type HypaMemoryV3 = (
    chats: OpenAIChat[],
    currentTokens: number,
    maxContextTokens: number,
    room: Chat,
    char: character | groupChat,
    tokenizer: ChatTokenizer,
) => Promise<{ currentTokens: number, chats: OpenAIChat[], error?: string, memory?: SerializableHypaV3Data }>
