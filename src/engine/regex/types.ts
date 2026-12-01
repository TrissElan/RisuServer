// 정규식 스크립트 적용이 바깥에서 받는 값과 함수의 타입.
import type { Chat } from '../../domain/chat'
import type { character, groupChat } from '../../domain/character'
import type { customscript } from '../../domain/script'
import type { simpleCharacterArgument } from '../../domain/simpleCharacter'
import type { Clock } from '../../ports/clock'
import type { Logger } from '../../ports/logger'
import type { RisuChatParser } from '../contracts/cbs'
import type { SimilarityIndexFactory } from '../contracts/similarity'

// 원본: reference/src/ts/process/scripts.ts:18-18
export type ScriptMode = 'editinput'|'editoutput'|'editprocess'|'editdisplay'

// 원본: reference/src/ts/process/scripts.ts:99-99 (processScriptFull 의 char 인자 타입)
export type RegexTargetCharacter = character | groupChat | simpleCharacterArgument

// 원본: reference/src/ts/stores.svelte.ts:29-29 (CharEmotion 스토어가 담는 값)
export type EmotionState = {[key:string]: [string, string, number][]}

// 원본: reference/src/ts/stores.svelte.ts:29-29 (CharEmotion 스토어의 get / set 에 해당)
export interface EmotionStore {
    // get(CharEmotion). 돌려준 객체와 그 안의 배열은 원본처럼 제자리에서 고쳐진다.
    get(): EmotionState
    // CharEmotion.set(값)
    set(value: EmotionState): void
}

// 원본: reference/src/ts/process/scriptings.ts:1478-1478 (runLuaEditTrigger)
export type LuaEditTrigger = (char: RegexTargetCharacter, mode: ScriptMode, content: string, meta: { index: number }) => Promise<string>

// 원본: reference/src/ts/process/triggers.ts:1058-1068 (runTrigger 를 'display' 모드로 부르는 경우)
export type DisplayTriggerRunner = (
    char: character,
    arg: { chat: Chat, displayMode: true, displayData: string }
) => Promise<{ displayData?: string } | null | undefined>

// 원본: reference/src/ts/plugins/plugins.svelte.ts:449-449 (EditFunction)
export type ScriptEditFunction = (content: string) => string | null | undefined | Promise<string | null | undefined>

// 원본: reference/src/ts/storage/database.svelte.ts (getDatabase() 중 이 폴더가 읽는 필드)
export interface RegexDatabaseSettings {
    presetRegex?: customscript[]
    dynamicAssets: boolean
    dynamicAssetsEditDisplay: boolean
}

// 원본: reference/src/ts/process/scripts.ts:99-387 (processScriptFull 이 전역에서 읽던 것과 부수 효과)
export interface RegexScriptContext {
    // getDatabase() 의 일부
    database: RegexDatabaseSettings
    // getCurrentCharacter() / selectedCharID 가 가리키는 캐릭터
    currentCharacter: character | groupChat
    // getCurrentChat()
    currentChat: Chat
    // getModuleRegexScripts()
    getModuleRegexScripts(): customscript[]
    // getModuleAssets()
    getModuleAssets(): [string, string, string][]
    // CharEmotion 스토어
    emotions: EmotionStore
    // @@inject: selchar.chats[selchar.chatPage].message[chatID].data = data
    overwriteMessageData(chatID: number, data: string): void
    // Date.now()
    clock: Clock
    // console.error
    logger: Logger
    // risuChatParser
    parseCbs: RisuChatParser
    // runLuaEditTrigger
    runLuaEditTrigger: LuaEditTrigger
    // runTrigger(char, 'display', ...)
    runDisplayTrigger: DisplayTriggerRunner
    // pluginV2[mode] 의 함수들(v3 플러그인의 addRisuScriptHandler 도 같은 저장소에 등록된다)
    getScriptHandlers(mode: ScriptMode): Iterable<ScriptEditFunction>
    // new HypaProcesser() + addText(후보)
    createSimilarityIndex: SimilarityIndexFactory
}
