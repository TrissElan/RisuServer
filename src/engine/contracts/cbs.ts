import type { character, groupChat } from '../../domain/character'
import type { Database } from '../../domain/database'

// 원본: reference/src/ts/parser/parser.svelte.ts:1035-1038
export type CbsConditions = { firstmsg?: boolean; chatRole?: string }

// 원본: reference/src/ts/parser/parser.svelte.ts:1599-1613 (chara 에 null 을 허용하는 것은 현재 cbs 구현을 따른 것)
export type RisuChatParserArg = {
    chatID?: number
    db?: Database
    chara?: string | character | groupChat | null
    rmVar?: boolean
    var?: { [key: string]: string } | null
    tokenizeAccurate?: boolean
    consistantChar?: boolean
    visualize?: boolean
    role?: string
    runVar?: boolean
    functions?: Map<string, { data: string, arg: string[] }>
    callStack?: number
    cbsConditions?: CbsConditions
}

// 원본: reference/src/ts/parser/parser.svelte.ts:1599-1613 (risuChatParser)
export type RisuChatParser = (text: string, arg?: RisuChatParserArg) => string
