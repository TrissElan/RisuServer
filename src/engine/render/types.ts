// 본문 렌더가 바깥에서 받는 값과 함수의 타입.
import type { character, groupChat } from '../../domain/character'
import type { Database } from '../../domain/database'
import type { simpleCharacterArgument } from '../../domain/simpleCharacter'
import type { ClientInfo } from '../../ports/clientInfo'
import type { Logger } from '../../ports/logger'
import type { CbsConditions, RisuChatParser } from '../contracts/cbs'
import type { FindCharacterById } from '../contracts/character'

// 원본: reference/src/ts/parser/parser.svelte.ts:55,80,158-205,487,532,623,1024 (DBState.db 중 이 폴더가 읽는 필드)
export type RenderSettings = Pick<Database, 'hideAllImages'|'customQuotes'|'customQuotesData'|'unformatQuotes'|'blockquoteStyling'|'assetWidth'|'legacyMediaFindings'|'assetMaxDifference'|'returnCSSError'>

// 원본: reference/src/ts/parser/parser.svelte.ts:394,728,736 (language.error, language.cot, language.toolCalled. 영어 값: reference/src/lang/en.ts:1254, 1104, 1574)
export interface RenderStrings {
    error: string
    cot: string
    toolCalled: string
}

// 원본: reference/src/ts/parser/parser.svelte.ts:743
export type RenderMode = 'normal'|'back'|'pretranslate'|'notrim'

// 원본: reference/src/ts/parser/parser.svelte.ts:742
export type RenderCharacter = character | simpleCharacterArgument | groupChat

// 원본: reference/src/ts/parser/parser.svelte.ts:759 (processScriptFull(char, data, 'editdisplay', chatID, cbsConditions). 연결하는 쪽이 regex 처리를 묶어 넘긴다)
export type DisplayScriptRunner = (char: RenderCharacter, data: string, chatID: number, cbsConditions: CbsConditions) => Promise<{ data: string }>

// 원본: reference/src/ts/process/files/inlays.ts:8-16, 224-240 (getInlayAssetBlob 이 돌려주는 값 중 쓰는 것)
export interface RenderInlayAsset {
    type: 'image'|'video'|'audio'|'signature'
    data?: unknown
}

// 원본: reference/src/ts/parser/parser.svelte.ts:679,682 (getInlayAssetBlob, URL.createObjectURL)
export interface InlaySource {
    get(id: string): Promise<RenderInlayAsset | null>
    createUrl(id: string, asset: RenderInlayAsset): string
}

// 원본: reference/src/ts/parser/parser.svelte.ts:447-450
export type AssetPaths = {[key:string]:{
    srcPaths:string[]
    ext?:string
}}

// 본문 렌더 한 번에 쓰이는 바깥 값과 함수. 연결하는 쪽이 만든다.
export interface RenderContext {
    // 원본: DBState.db (parser.svelte.ts:55,80,158-205,487,532,623,1024)
    settings: RenderSettings
    // 원본: language (parser.svelte.ts:394,728,736)
    strings: RenderStrings
    // 원본: toLocaleLowerCase() 가 따르는 브라우저 언어 (parser.svelte.ts:416,429,500,613,872)
    clientInfo: ClientInfo
    // 원본: console (parser.svelte.ts:179,923-924)
    logger: Logger
    // 원본: risuChatParser (parser.svelte.ts:803,1008)
    parseCbs: RisuChatParser
    // 원본: findCharacterbyId (parser.svelte.ts:749)
    findCharacterById: FindCharacterById
    // 원본: getCurrentCharacter() (parser.svelte.ts:589)
    currentCharacter: character | groupChat
    // 원본: getUserIcon() (parser.svelte.ts:596)
    getUserIcon(): string
    // 원본: getModuleAssets() (parser.svelte.ts:490)
    getModuleAssets(): [string, string, string][]
    // 원본: getFileSrc (parser.svelte.ts:442, 592, 596)
    getFileSrc(path: string): Promise<string>
    // 원본: getInlayAssetBlob, URL.createObjectURL (parser.svelte.ts:679,682)
    inlays: InlaySource
    // 원본: processScriptFull(…, 'editdisplay', …) (parser.svelte.ts:759)
    runDisplayScripts: DisplayScriptRunner
}
