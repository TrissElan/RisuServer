// Lua 영역이 바깥에서 받는 것. 다른 engine 하위 폴더를 가져오지 않고, 받아야 하는 모양을 여기 정의한다.
import type { Chat, OpenAIChat } from '../../domain/chat'
import type { character } from '../../domain/character'
import type { Database } from '../../domain/database'
import type { loreBook } from '../../domain/lorebook'
import type { triggerscript } from '../../domain/script'
import type { Clock } from '../../ports/clock'
import type { IdGenerator } from '../../ports/id'
import type { Logger } from '../../ports/logger'
import type { HttpClient } from '../../ports/http'
import type { LuaLibrarySource } from '../../ports/luaLibrary'
import type { LuaEngineLike, LuaFactoryProvider } from '../../ports/luaRuntime'
import type { ScreenRefresh } from '../../ports/screenRefresh'
import type { UserDialog } from '../../ports/userDialog'
import type { RisuChatParser } from '../contracts/cbs'
import type { ImageGenerator } from '../contracts/imagegen'
import type { InlayReadAsset, InlayWriteFromBytes, InlayWriteFromSource } from '../contracts/inlay'
import type { RequestChatData } from '../contracts/llmRequest'
import type { SimilarityIndexFactory } from '../contracts/similarity'
import type { TokenCounter } from '../contracts/tokenizer'
import type { Mutex } from '../../shared/mutex'

// 런타임 수명 동안 고정되는 값.
export interface LuaRuntimeDeps {
    factories: LuaFactoryProvider
    libraries: LuaLibrarySource
    ids: IdGenerator
    clock: Clock
    logger: Logger
    // 원본: reference/src/ts/process/scriptings.ts:276-280 (setTimeout 으로 기다리기)
    sleep(ms: number): Promise<void>
}

// 원본: reference/src/ts/process/files/inlays.ts:83, 207-221 (writeInlayImage, getInlayAsset)
export interface LuaInlayStore {
    // 원본: reference/src/ts/process/scriptings.ts:427-431 (img.src = gen)
    writeFromSource: InlayWriteFromSource
    // 원본: reference/src/ts/process/scriptings.ts:450-456, 477-483 (Blob type image/<ext>)
    writeFromBytes: InlayWriteFromBytes
    // 원본: reference/src/ts/process/scriptings.ts:590 (getInlayAsset)
    get: InlayReadAsset
}

// 호출마다 받는 값. 원본이 전역 DB, 스토어, 다른 파일의 함수를 그 자리에서 읽던 것.
export interface LuaCallEnv {
    // 원본: DBState.db / getDatabase(). characters, maxContext 를 읽고 characters[i] 를 고친다
    db: Database
    // 원본: get(selectedCharID)
    selectedCharID: number
    // 원본: alertError, alertNormal, alertInput, alertSelect, alertConfirm
    dialog: UserDialog
    // 원본: reference/src/ts/process/scriptings.ts:396-403 (fetchNative). Lua 의 request 는 src/ports/http 의 HttpClient.fetchNative 를 그대로 받는다(Lua 전용 http 인터페이스는 두지 않는다)
    http: Pick<HttpClient, 'fetchNative'>
    // 원본: risuChatParser
    parseCbs: RisuChatParser
    // 원본: tokenizer.ts tokenize
    tokenize: TokenCounter
    // 원본: reference/src/ts/parser/chatVar.svelte.ts:6-26 (getChatVar. runScripted 기본값, scriptings.ts:67-68)
    defaultGetVar(key: string): string
    // 원본: reference/src/ts/parser/chatVar.svelte.ts:28-40
    defaultSetVar(key: string, value: string): boolean
    // 원본: reference/src/ts/parser/chatVar.svelte.ts:58-64
    getGlobalChatVar(key: string): string
    // 원본: reference/src/ts/util.ts:126-151
    getUserName(): string
    getUserIcon(): string
    getPersonaPrompt(): string
    // 원본: reference/src/ts/process/modules.ts:464-479
    getModuleTriggers(): triggerscript[]
    // 원본: reference/src/ts/process/modules.ts:435-447
    getModuleLorebooks(): loreBook[]
    // 원본: reference/src/ts/process/lorebook.svelte.ts loadLoreBookV3Prompt()
    loadLorebookPrompt(): Promise<{ actives: { prompt: string; role: string }[] }>
    // 원본: requestChatData (reference/src/ts/process/scriptings.ts:604, 650, 974)
    requestChatData: RequestChatData
    // 원본: generateAIImage (reference/src/ts/process/scriptings.ts:422)
    generateAIImage: ImageGenerator
    inlays: LuaInlayStore
    // 원본: reference/src/ts/globalApi.svelte.ts:211-223 (Node: forageStorage.getItem)
    readImage(path: string): Promise<Uint8Array>
    // 원본: new HypaProcesser(); addText(values); similaritySearch(query)
    createSimilarityIndex: SimilarityIndexFactory
    // 원본: ReloadGUIPointer +1, ReloadChatPointer[index] +1
    screen: ScreenRefresh
    // 원본은 $state 반응성으로 저장했다. 바꾼 직후 한 번 부른다.
    onMutated?(kind: 'chat' | 'character'): void
}

// 원본: reference/src/ts/process/scriptings.ts:28-47 (lua 갈래만)
export interface LuaEngineState {
    mutex: Mutex
    code?: string
    engine?: LuaEngineLike
    editListeners?: Set<string>
    chat?: Chat
    setVar?: (key: string, value: string) => boolean | void
    getVar?: (key: string) => string
    // 이번 호출의 환경. 전역을 그 자리에서 읽던 함수들이 읽는다.
    env?: LuaCallEnv
}

// 원본: reference/src/ts/process/scriptings.ts:22-24
export interface LuaAccessKeys {
    safe: Set<string>
    editDisplay: Set<string>
    lowLevel: Set<string>
}
