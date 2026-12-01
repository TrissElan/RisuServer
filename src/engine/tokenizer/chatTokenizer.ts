import { LLMFlags } from '../../domain/llm'
import type { MultiModal, OpenAIChat } from '../../domain/chat'
import type { ChatTokenizer, TokenEncoder } from '../contracts/tokenizer'
import type { TokenizerModelInfo, TokenizerSettings } from './types'

export interface ChatTokenizerDeps {
    encode: TokenEncoder
    getSettings(): Pick<TokenizerSettings, 'aiModel' | 'gptVisionQuality'>
    getModelInfo(id: string): Pick<TokenizerModelInfo, 'flags'>
}

// 원본: reference/src/ts/tokenizer.ts:409-484 (ChatTokenizer 클래스)
export function createChatTokenizer(deps: ChatTokenizerDeps, chatAdditionalTokens: number, useName: 'name' | 'noName'): ChatTokenizer {
    const { encode } = deps

    // 원본: reference/src/ts/tokenizer.ts:445-482
    function tokenizeMultiModal(data: MultiModal): number {
        const db = deps.getSettings()
        // 원본: reference/src/ts/process/files/inlays.ts:259-262 supportsInlayImage
        if (!deps.getModelInfo(db.aiModel).flags.includes(LLMFlags.hasImageInput)) {
            return chatAdditionalTokens
        }
        if (db.gptVisionQuality === 'low') {
            return 87
        }

        let encoded = chatAdditionalTokens
        let height = data.height ?? 0
        let width = data.width ?? 0

        if (height === width) {
            if (height > 768) {
                height = 768
                width = 768
            }
        }
        else if (height > width) {
            if (width > 768) {
                // 원본 결함 그대로: width 를 먼저 768 로 바꾼 뒤 비율을 계산하므로 비율이 1 이고 height 는 그대로다.
                width = 768
                height = height * (768 / width)
            }
        }
        else {
            if (height > 768) {
                // 원본 결함 그대로: height 를 먼저 768 로 바꾼 뒤 비율을 계산하므로 비율이 1 이고 width 는 그대로다.
                height = 768
                width = width * (768 / height)
            }
        }

        const chunkSize = Math.ceil(width / 512) * Math.ceil(height / 512)
        encoded += chunkSize * 2
        encoded += 85

        return encoded
    }

    // 원본: reference/src/ts/tokenizer.ts:418-436
    async function tokenizeChat(data: OpenAIChat, args: { countThoughts?: boolean } = {}): Promise<number> {
        let encoded = (await encode(data.content)).length + chatAdditionalTokens
        if (data.name && useName === 'name') {
            encoded += (await encode(data.name)).length + 1
        }
        if (data.multimodals && data.multimodals.length > 0) {
            for (const multimodal of data.multimodals) {
                encoded += tokenizeMultiModal(multimodal)
            }
        }
        if (data.thoughts && data.thoughts.length > 0 && args.countThoughts) {
            for (const thought of data.thoughts) {
                encoded += (await encode(thought)).length + 1
            }
        }
        return encoded
    }

    // 원본: reference/src/ts/tokenizer.ts:437-443
    async function tokenizeChats(data: OpenAIChat[]): Promise<number> {
        let encoded = 0
        for (const chat of data) {
            encoded += await tokenizeChat(chat)
        }
        return encoded
    }

    return { tokenizeChat, tokenizeChats, tokenizeMultiModal }
}
