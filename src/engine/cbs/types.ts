// CBS 해석기가 쓰는 타입과, 해석에 필요한 바깥 값을 담는 컨텍스트.
import type { Database } from '../../domain/database'
import type { character } from '../../domain/character'
import type { loreBook } from '../../domain/lorebook'
import type { RisuModule } from '../../domain/module'
import type { Clock } from '../../ports/clock'
import type { RandomSource } from '../../ports/random'
import type { ClientInfo } from '../../ports/clientInfo'
import type { CbsConditions } from '../contracts/cbs'
import type { FindCharacterById } from '../contracts/character'

// 원본: reference/src/ts/model/modellist.ts 의 LLMModel 중 CBS 가 읽는 필드(id, name, shortName, internalID, format, provider, tokenizer, flags)
export interface CbsModelInfo {
    id: string
    name?: string
    shortName?: string
    internalID?: string
    format: number
    provider: number
    tokenizer: number
    flags: number[]
}

// CBS 해석에 필요한 바깥 값. 원본이 DBState.db, selectedCharID, CurrentTriggerIdStore, getUserName() 등을 직접 읽던 자리에 쓴다.
export interface CbsContext {
    // 원본의 getDatabase() / DBState.db
    db: Database
    // 원본의 get(selectedCharID). 지금 선택된 캐릭터의 위치. 선택된 채팅은 db.characters[selectedCharID].chats[chatPage]
    selectedCharID: number
    // 원본의 Date.now() / new Date()
    clock: Clock
    // 원본의 Math.random()
    random: RandomSource
    // 원본의 window.innerWidth/innerHeight, navigator.language, 브라우저 시간대
    clientInfo: ClientInfo
    // 원본의 get(CurrentTriggerIdStore). 실행 중인 트리거 식별자. 없으면 null
    currentTriggerId: string | null
    // 원본의 appVer (database.svelte.ts)
    appVer: string
    // 원본의 util.ts getUserName()
    getUserName(): string
    // 원본의 util.ts getPersonaPrompt()
    getPersonaPrompt(): string
    // 원본의 process/modules.ts getModules()
    getModules(): RisuModule[]
    // 원본의 process/modules.ts getModuleLorebooks()
    getModuleLorebooks(): loreBook[]
    // 원본의 model/modellist.ts getModelInfo()
    getModelInfo(model: string): CbsModelInfo
    // 원본의 util.ts findCharacterbyId (reference/src/ts/util.ts:242-254). 연결하는 쪽이 src/domain/characterLookup.ts 의 것을 넘긴다
    findCharacterById: FindCharacterById
}

// 원본: reference/src/ts/cbs.ts:53-72
export type matcherArg = {
    chatID: number,
    db: Database,
    chara: character | string | null,
    rmVar: boolean,
    var?: { [key: string]: string } | null
    tokenizeAccurate?: boolean
    consistantChar?: boolean
    displaying?: boolean
    role?: string
    runVar?: boolean
    funcName?: string
    text?: string,
    recursiveCount?: number
    lowLevelAccess?: boolean
    cbsConditions: CbsConditions
    triggerId?: string
    callStack?: number
    getNested?: () => string[]
    setNestedRoot?: (val: string) => void
}

// 원본: reference/src/ts/cbs.ts:75-78
export type RegisterCallback = (str: string, matcherArg: matcherArg, args: string[], vars: { [key: string]: string } | null) => {
    text: string,
    var: { [key: string]: string }
} | string | null

// registerFunction 에 넘기는 항목. 원본: reference/src/ts/cbs.ts:81-92
export type CbsFunctionEntry = {
    name: string,
    callback: RegisterCallback | 'doc_only',
    alias: string[]
    description: string
    deprecated?: {
        message: string,
        since?: string,
        replacement?: string
    }
    internalOnly?: boolean
}

// 원본: reference/src/ts/cbs.ts:80-116
// 원본에 없던 필드(now, random, clientInfo, getCurrentTriggerId)는 Date/Math.random/window/navigator/스토어를 직접 읽던 자리를 대신한다.
export type CBSRegisterArg = {
    registerFunction: (arg: CbsFunctionEntry) => void | Promise<void>,
    getDatabase: () => Database,
    getUserName: () => string,
    getPersonaPrompt: () => string,
    risuChatParser: (text: string, arg: matcherArg) => string,
    makeArray: (arr: unknown[]) => string,
    safeStructuredClone: <T>(obj: T) => T,
    parseArray: (str: string) => unknown[],
    parseDict: (str: string) => { [key: string]: unknown },
    getChatVar: (key: string) => string,
    setChatVar: (key: string, value: string) => void,
    getGlobalChatVar: (key: string) => string,
    calcString: (str: string) => number,
    dateTimeFormat: (format: string, timestamp?: number) => string,
    getModules: () => RisuModule[],
    getModuleLorebooks: () => loreBook[],
    pickHashRand: (seed: number, hash: string) => number,
    getSelectedCharID: () => number,
    getModelInfo: (model: string) => CbsModelInfo
    callInternalFunction: (args: string[]) => string,
    isTauri: boolean,
    isNodeServer: boolean,
    isMobile: boolean,
    appVer: string,
    now: () => number,
    random: () => number,
    clientInfo: ClientInfo,
    getCurrentTriggerId: () => string | null,
}
