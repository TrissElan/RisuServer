// v3 API 표(makeRisuaiAPIV3)가 바깥에서 받는 것 전부.
// 원본 reference/src/ts/plugins/apiV3/v3.svelte.ts 와 plugins.svelte.ts 의 getV2PluginAPIs 가 전역(DBState.db, svelte 스토어, alert, language, Date.now,
// v4, localforage, 다른 process 파일의 함수, 브라우저 DOM)에서 읽고 쓰던 것을 한곳에 모았다.
// 다른 engine 폴더의 기능은 src/engine/contracts 의 함수 타입으로 받는다. 연결하는 쪽(src/app, src/main.ts)이 실제 구현을 묶어 넘긴다.
import type { Database } from '../../../domain/database'
import type { loreBook } from '../../../domain/lorebook'
import type { RisuPlugin } from '../../../domain/plugin'
import type { ChatPanelDef, MenuDef } from '../../../domain/pluginUi'
import type { BlobStore } from '../../../ports/blobStore'
import type { Clock } from '../../../ports/clock'
import type { BodyInterceptor, FetchLogEntry, HttpClient } from '../../../ports/http'
import type { IdGenerator } from '../../../ports/id'
import type { Logger } from '../../../ports/logger'
import type { PluginUi } from '../../../ports/pluginUi'
import type { RandomSource } from '../../../ports/random'
import type { Store } from '../../../ports/store'
import type { UserDialog } from '../../../ports/userDialog'
import type { LanguageTable } from '../../../shared/lang'
import type { RisuChatParser } from '../../contracts/cbs'
import type { InlayCreateFromData, InlayReadAsset } from '../../contracts/inlay'
import type { RequestChatData, MCPTool } from '../../contracts/llmRequest'
import type { SendChat } from '../../contracts/chat'
import type { SanitizeHtml } from '../../contracts/render'
import type { ProcessScriptFull } from '../../contracts/script'
import type { GetLLMCache, SearchLLMCache } from '../../contracts/translate'
import type { TTSHookRegistry } from '../../contracts/tts'
import type { RPCToolCallContent } from '../../contracts/tools'
import type { PluginPermissionAsker } from '../permission/pluginPermission'
import type { PluginRegistry } from '../registry/pluginRegistry'
import type { ColorScheme } from '../../../domain/colorscheme'

// 플러그인이 addProvider 로 등록하는 모델 한 개의 모양. src/engine/llm 의 LLMModel 과 같은 모양이다(이 폴더는 llm 을 가져다 쓸 수 없다).
// 원본: reference/src/ts/model/types.ts:118-132
export interface PluginProviderModel {
    id: string
    name: string
    shortName?: string
    fullName?: string
    internalID?: string
    provider: number
    flags: number[]
    format: number
    parameters: string[]
    tokenizer: number
    recommended?: boolean
    keyIdentifier?: string
    endpoint?: string
}

// 원본: reference/src/ts/stores.svelte.ts 의 스토어 중 플러그인 API 가 읽고 고치는 것. 이름은 원본 그대로이다.
// 메뉴·버튼·패널·본문 가로채기 목록은 원본에서 제자리에서 push, splice 로 고치는 배열이었다. 같은 배열을 받아 같은 방식으로 고친다.
// 이 목록들은 세션 상태이고 브라우저를 거치지 않는다(브라우저가 죽어도 등록은 유지된다). 화면(view)이 이 배열을 읽어 그린다.
export interface PluginApiStores {
    // 원본: stores.svelte.ts 의 additionalSettingsMenu
    additionalSettingsMenu: MenuDef[]
    // 원본: additionalFloatingActionButtons
    additionalFloatingActionButtons: MenuDef[]
    // 원본: additionalHamburgerMenu
    additionalHamburgerMenu: MenuDef[]
    // 원본: additionalChatMenu
    additionalChatMenu: MenuDef[]
    // 원본: bodyIntercepterStore (reference/src/ts/stores.svelte.ts:145-148)
    bodyIntercepterStore: BodyInterceptor[]
    // 원본: chatPanelStore
    chatPanelStore: ChatPanelDef[]
    // 원본: selectedCharID (지금 선택된 캐릭터의 번호)
    selectedCharID: Store<number>
    // 원본: reference/src/ts/process/index.svelte.ts:92 (doingChat)
    doingChat: Store<boolean>
}

// 원본: reference/src/ts/gui/colorscheme.ts 의 changeColorScheme, updateColorScheme, updateTextThemeAndCSS.
// 색과 글자 테마를 화면에 적용하는 일이다. 서버는 DB 값을 바꾸고 이 함수로 적용을 알린다.
export interface PluginThemeApplier {
    // 원본: reference/src/ts/gui/colorscheme.ts 의 changeColorScheme(name)
    changeColorScheme(name: string): void
    // 원본: updateColorScheme()
    updateColorScheme(): void
    // 원본: updateTextThemeAndCSS()
    updateTextThemeAndCSS(): void
}

// 원본: reference/src/ts/process/mcp/pluginmcp.ts:10-17, 36-41 (registerMCPModule 의 첫 인자)
export interface PluginMcpIdentityArg {
    identifier: string
    name: string
    version: string
    description: string
}

// 원본: reference/src/ts/process/mcp/pluginmcp.ts:36-58
export interface PluginMcpRegistrar {
    registerMCPModule(
        arg: PluginMcpIdentityArg,
        getToolList: () => Promise<MCPTool[]>,
        callTool: (toolName: string, content: any) => Promise<RPCToolCallContent[]>,
    ): Promise<void>
    unregisterMCPModule(identifier: string): Promise<void>
    // 원본: reference/src/ts/process/mcp/pluginmcp.ts:4 (registeredCustomPluginMCPs.get). 끝날 때 남의 등록인지 가리는 데만 쓴다.
    get?(identifier: string): unknown
}

// 원본: reference/src/ts/process/modules.ts 의 getModuleLorebooks (지금 선택된 캐릭터·채팅의 켜진 모듈 로어북)
export type GetModuleLorebooks = () => loreBook[]

// 원본: reference/src/ts/model/modellist.ts:775 (getModelInfo 중 플러그인 API 가 읽는 id)
export type GetModelId = (modelId: string) => { id: string }

// 플러그인 저장소(원본 pluginStorage = src/ts/process/coldstorage.svelte.ts 의 PluginStorageStore).
// 모양은 src/engine/plugin/storage/pluginStorageStore.ts 의 PluginStorageStore 와 같다.
export interface PluginStorageLike {
    getItem(key: string): Promise<any>
    setItem(key: string, value: any): Promise<void>
    removeItem(key: string): Promise<void>
    clear(): Promise<void>
    keys(): Promise<string[]>
}

export interface PluginApiDeps {
    // 원본: getDatabase() 와 DBState.db. 같은 객체를 제자리에서 읽고 고친다.
    getDatabase(): Database
    // 원본: DBState.db = db (plugins.svelte.ts:765). 고친 DB 객체를 현재 DB 로 삼는다.
    setDBState(db: Database): void
    // 원본: setDatabase(db) (database.svelte.ts)
    setDatabase(db: Database): void
    // 원본: setDatabaseLite(db) (database.svelte.ts)
    setDatabaseLite(db: Database): void

    stores: PluginApiStores
    // 원본: alertNormal, alertConfirm, alertError
    dialog: UserDialog
    // 원본: language (src/lang). 쓰는 순간에 읽는다.
    getLanguage(): LanguageTable
    // 원본: globalFetch, fetchNative
    http: HttpClient
    // 원본: getFetchLogs() (reference/src/ts/globalApi.svelte.ts 의 fetchLog 배열). FetchLogRecorder 는 쓰기만 있어 읽는 함수를 따로 받는다.
    getFetchLogs(): readonly FetchLogEntry[]
    // 원본: console 중 남겨야 하는 것
    logger: Logger
    // 원본: Date.now()
    clock: Clock
    // 원본: uuid 의 v4()
    ids: IdGenerator
    // 원본: crypto.getRandomValues (키보드 이벤트 전달 지연)
    random: RandomSource
    // 원본: location.href (assertPluginUrlAllowed 가 상대 주소의 기준으로 쓴다). 브라우저가 접속한 주소이다.
    getPageUrl(): string

    // 원본: pluginV2, customProviderStore, customV3ProviderMetaStore, pluginChannel (모양은 registry/pluginRegistry.ts)
    registry: PluginRegistry<PluginProviderModel>
    // 원본: getPluginPermission 과 permissionSessionCache, permissionForage (permission/pluginPermission.ts)
    permissions: PluginPermissionAsker
    // 원본: pluginStorage
    pluginStorage: PluginStorageLike
    // 원본: SafeLocalStorage(localStorage), SafeLocalPluginStorage(localforage)
    blobStore: BlobStore
    // 원본: 브라우저 화면(DOM). 구현은 연결된 브라우저가 있을 때만 동작한다.
    ui: PluginUi
    // 원본: DOMPurify.sanitize (기본 인스턴스)
    sanitize: SanitizeHtml

    // 원본: loadPlugins()
    loadPlugins(): Promise<void>
    // 원본: handlePluginInstallViaPlugin(plugins) (manifest/installViaPlugin.ts 에 deps 를 묶은 것)
    installPlugin(plugins: RisuPlugin[]): Promise<RisuPlugin[]>
    // 원본: readImage(path) (reference/src/ts/globalApi.svelte.ts:211-224)
    readImage(path: string): Promise<Uint8Array>
    // 원본: saveAsset(data) (reference/src/ts/globalApi.svelte.ts:234-)
    saveAsset(data: Uint8Array): Promise<string>

    // 원본: getInlayAsset(id), createInlayFromData(data, name)
    getInlayAsset: InlayReadAsset
    createInlayFromData: InlayCreateFromData
    // 원본: getLLMCache(key), searchLLMCache(partialKey)
    getLLMCache: GetLLMCache
    searchLLMCache: SearchLLMCache
    // 원본: risuChatParser (지금 선택된 캐릭터·채팅을 읽는다)
    risuChatParser: RisuChatParser
    // 원본: processScriptFull
    processScriptFull: ProcessScriptFull
    // 원본: getModuleLorebooks()
    getModuleLorebooks: GetModuleLorebooks
    // 원본: registerTTSPreprocessor 등 (reference/src/ts/process/ttsHooks.ts)
    tts: TTSHookRegistry
    // 원본: changeColorScheme, updateColorScheme, updateTextThemeAndCSS
    theme: PluginThemeApplier
    // 원본: requestChatDataMain (reference/src/ts/process/request/request.ts:435). 채팅 보내기 쪽 requestChatData 가 아니라 공급자를 바로 부르는 쪽이다.
    requestChatDataMain: RequestChatData
    // 원본: sendChat (reference/src/ts/process/index.svelte.ts:99). 원본 이름은 processSendChat.
    sendChat: SendChat
    // 원본: getModelInfo(id).id
    getModelInfo: GetModelId
    // 원본: registerMCPModule, unregisterMCPModule
    mcp: PluginMcpRegistrar
}

export type { ColorScheme }
