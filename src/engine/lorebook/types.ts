// 로어북 활성화 판정이 바깥에서 받는 값과 돌려주는 값의 타입.
import type { character, groupChat } from '../../domain/character'
import type { Chat } from '../../domain/chat'
import type { loreBook } from '../../domain/lorebook'
import type { ClientInfo } from '../../ports/clientInfo'
import type { RandomSource } from '../../ports/random'
import type { RisuChatParser } from '../contracts/cbs'
import type { FindCharacterById } from '../contracts/character'
import type { TokenCounter } from '../contracts/tokenizer'

// 원본: reference/src/ts/process/lorebook.svelte.ts:84-85 (DBState.db.loreBookDepth, loreBookToken), :125 (DBState.db.username)
export interface LorebookDbSettings {
    // 원본 DBState.db.loreBookDepth. 캐릭터의 loreSettings.scanDepth 가 없을 때 쓴다
    loreBookDepth: number
    // 원본 DBState.db.loreBookToken. 캐릭터의 loreSettings.tokenBudget 이 없을 때 쓴다
    loreBookToken: number
    // 원본 DBState.db.username
    username: string
}

// 원본에서 getChatVar(key) 에 해당한다 (reference/src/ts/parser/chatVar.svelte.ts:6-26).
export type LorebookGetChatVar = (key: string) => string

// 원본에서 setChatVar(key, value) 에 해당한다 (reference/src/ts/parser/chatVar.svelte.ts:28-40).
// 원본은 값이 바뀌었는지(boolean)를 돌려주지만 로어북 판정은 돌려받은 값을 쓰지 않는다.
export type LorebookSetChatVar = (key: string, value: string) => unknown

// 원본: reference/src/ts/process/lorebook.svelte.ts:75-85 (selectedCharID, DBState.db, getModuleLorebooks() 로 읽던 것들)
export interface LorebookContext {
    // 원본 DBState.db.characters[selectedID]
    character: character | groupChat
    // 원본 char.chats[char.chatPage]. character.chats 안의 채팅이어야 한다
    chat: Chat
    // 원본 DBState.db 의 로어북 관련 설정
    db: LorebookDbSettings
    // 원본 getModuleLorebooks() 의 결과
    moduleLorebooks: loreBook[]
    // 원본 findCharacterbyId(id) (reference/src/ts/process/lorebook.svelte.ts:132). 못 찾으면 'Unknown Character' 빈 캐릭터를 돌려준다
    findCharacterById: FindCharacterById
    // 원본 risuChatParser(content, {chara: char}) (reference/src/ts/process/lorebook.svelte.ts:581)
    parseCbs: RisuChatParser
    // 원본 tokenize(text) (reference/src/ts/process/lorebook.svelte.ts:581)
    tokenize: TokenCounter
    getChatVar: LorebookGetChatVar
    setChatVar: LorebookSetChatVar
    // 원본 Math.random()
    random: RandomSource
    // 원본에서 브라우저 언어로 소문자로 바꾸던 것의 언어(reference/src/ts/process/lorebook.svelte.ts:182-213)
    clientInfo: ClientInfo
}

// 원본: reference/src/ts/process/lorebook.svelte.ts:94-98
export interface LorebookMatchLogItem {
    prompt: string
    source: string
    activated: string
}

// 원본: reference/src/ts/process/lorebook.svelte.ts:247-252
export interface LorebookInject {
    operation: 'append' | 'prepend' | 'replace'
    location: string
    param: string
    lore: boolean
}

// 원본: reference/src/ts/process/lorebook.svelte.ts:238-253
export interface ActiveLore {
    depth: number
    pos: string
    prompt: string
    role: 'system' | 'user' | 'assistant'
    order: number
    tokens: number
    priority: number
    source: string
    inject: LorebookInject | null
}

// 원본: reference/src/ts/process/lorebook.svelte.ts:666-669
export interface LorebookResult {
    actives: ActiveLore[]
    matchLog: LorebookMatchLogItem[]
}
