import type { character, groupChat } from '../../domain/character'
import type { Chat } from '../../domain/chat'
import type { StrongBanCache } from '../../ports/strongBanCache'
import type { RisuChatParser } from '../contracts/cbs'
import type { AccurateTokenCounter, CreateChatTokenizer, StrongBan, TokenCounter, TokenEncoder } from '../contracts/tokenizer'
import { createChatTokenizer as makeChatTokenizer } from './chatTokenizer'
import { getCharToken, getChatToken } from './characterTokens'
import * as counting from './counting'
import { createEncoder } from './encode'
import type { Encoder } from './encode'
import { strongBan as strongBanImpl } from './strongBan'
import type { EncoderDeps } from './types'

// 연결하는 쪽이 원본의 부르는 자리를 이 객체의 함수로 바꾼다.
//   tokenize         <- process/lorebook.svelte.ts:6, scriptings.ts:17, triggers.ts:4, memory/supaMemory.ts:3,
//                       process/index.svelte.ts:5, UI(AlertComp, PopupEditor, PlaygroundTranslation)
//   tokenizeNum      <- index.svelte.ts:2064,2073, request/openAI/requests.ts:197, request/request.ts:564
//   strongBan        <- requests.ts:194
//   ChatTokenizer    <- index.svelte.ts:342 (useName 은 aiModel.startsWith('gpt') ? 'noName' : 'name'),
//                       memory 의 hypav3 (타입)
//   tokenizeAccurate <- process/prompt.ts:74,84, UI(BotSettings, CharConfig, LoreBookData)
//   getCharToken     <- OtherBotSettings, DevTool
//   getChatToken     <- DevTool
//   encodeWithTokenizer, tokenizerList <- PlaygroundTokenizer, BotSettings

export interface TokenizerEngineDeps extends EncoderDeps {
    // 원본: reference/src/ts/tokenizer.ts:400-403 의 risuChatParser. 연결하는 쪽이 지금 선택된 캐릭터·채팅·DB 로 묶어 넘긴다.
    parse: RisuChatParser
    strongBanCache: StrongBanCache
    // ClientInfo.language
    getLanguage(): string
}

export interface TokenizerEngine {
    encode: Encoder['encode']
    encodeWithTokenizer: Encoder['encodeWithTokenizer']
    tokenize: TokenCounter
    tokenizeNum: TokenEncoder
    tokenizerChar: (char: { name: string; firstMessage: string; desc: string }) => Promise<number>
    tokenizeAccurate: AccurateTokenCounter
    createChatTokenizer: CreateChatTokenizer
    strongBan: StrongBan
    getCharToken(char: character | groupChat): Promise<{ persistant: number; dynamic: number }>
    getChatToken(chat: Chat): Promise<number>
}

// 원본: reference/src/ts/tokenizer.ts:47-595. encoder 하나를 모든 함수가 같이 쓴다(캐시·불러온 토크나이저 공유).
export function createTokenizerEngine(deps: TokenizerEngineDeps): TokenizerEngine {
    const encoder = createEncoder(deps)
    const encode: TokenEncoder = (text) => encoder.encode(text)

    const tokenize: TokenCounter = (data) => counting.tokenize(encode, data) // 394-397
    const tokenizeNum: TokenEncoder = (data) => counting.tokenizeNum(encode, data) // 486-489
    const createChatTokenizer: CreateChatTokenizer = (chatAdditionalTokens, useName) =>
        makeChatTokenizer({ encode, getSettings: deps.getSettings, getModelInfo: deps.getModelInfo }, chatAdditionalTokens, useName) // 409-484

    return {
        encode: encoder.encode,
        encodeWithTokenizer: encoder.encodeWithTokenizer,
        tokenize,
        tokenizeNum,
        tokenizerChar: (char) => counting.tokenizerChar(encode, char), // 389-392
        tokenizeAccurate: (data, consistantChar) => counting.tokenizeAccurate(encode, deps.parse, data, consistantChar), // 399-406
        createChatTokenizer,
        strongBan: (data, bias) => strongBanImpl({ tokenizeNum, cache: deps.strongBanCache, language: deps.getLanguage() }, data, bias), // 491-542
        getCharToken: (char) => getCharToken(tokenize, char), // 544-578
        getChatToken: (chat) => getChatToken(createChatTokenizer, chat), // 580-595
    }
}
