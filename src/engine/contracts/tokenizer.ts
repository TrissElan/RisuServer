import type { MultiModal, OpenAIChat } from '../../domain/chat'
import type { TokenIds } from '../../ports/tokenizer'

// 원본: reference/src/ts/tokenizer.ts:394-397
export type TokenCounter = (text: string) => Promise<number>

export type { TokenIds }

// 원본: reference/src/ts/tokenizer.ts:486-489
export type TokenEncoder = (text: string) => Promise<TokenIds>

// 원본: reference/src/ts/tokenizer.ts:399-406
export type AccurateTokenCounter = (text: string, consistantChar?: boolean) => Promise<number>

// 원본: reference/src/ts/tokenizer.ts:491
export type StrongBan = (data: string, bias: { [key: number]: number }) => Promise<{ [key: number]: number }>

// 원본: reference/src/ts/tokenizer.ts:409-484
export interface ChatTokenizer {
    tokenizeChat(data: OpenAIChat, args?: { countThoughts?: boolean }): Promise<number>
    tokenizeChats(data: OpenAIChat[]): Promise<number>
    tokenizeMultiModal(data: MultiModal): number
}

// 원본: reference/src/ts/process/index.svelte.ts:342 (new ChatTokenizer)
export type CreateChatTokenizer = (chatAdditionalTokens: number, useName: 'name' | 'noName') => ChatTokenizer
