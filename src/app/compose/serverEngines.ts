// 서버에 하나인 처리 로직. 세션(브라우저)과 상관없이 DB 하나, 저장소 하나, 플러그인 하나에 묶인 것들이다.
// 모델 목록, 플러그인 등록 보관소, 인레이 저장소, 채팅 보관, 플러그인 저장소, Claude 관찰자(하나만 만든다), 서버 전체 HttpClient.
import type { Database } from '../../domain/database'
import { createColdStorageStore } from '../../engine/coldstorage/store'
import type { ColdStorageStore } from '../../engine/coldstorage/types'
import { createInlayStore } from '../../engine/inlay/inlayStore'
import type { InlayStore } from '../../engine/inlay/inlayStore'
import { createModelCatalog } from '../../engine/llm/catalog/modelCatalog'
import type { ModelCatalog } from '../../engine/llm/catalog/modelCatalog'
import { createHordeRemote } from '../../engine/llm/catalog/remote/horde'
import type { HordeRemote } from '../../engine/llm/catalog/remote/horde'
import { createNanoGPTRemote } from '../../engine/llm/catalog/remote/nanogpt'
import type { NanoGPTRemote } from '../../engine/llm/catalog/remote/nanogpt'
import { createOllamaRemote } from '../../engine/llm/catalog/remote/ollama'
import type { OllamaRemote } from '../../engine/llm/catalog/remote/ollama'
import { createOpenRouterRemote } from '../../engine/llm/catalog/remote/openrouter'
import type { OpenRouterRemote } from '../../engine/llm/catalog/remote/openrouter'
import { createClaudeObserver } from '../../engine/llm/request/anthropic/claudeObserver'
import { createTTSHooks } from '../../engine/tts'
import { createLuaRuntime } from '../../engine/lua/runtime'
import type { LuaRuntime } from '../../engine/lua/runtime'
import { createPluginMcpRegistry } from '../../engine/tools/mcp/pluginTools'
import type { PluginMcpRegistry } from '../../engine/tools/mcp/pluginTools'
import type { PluginHooks } from '../../engine/contracts/plugin'
import { createPluginHooks } from '../../engine/plugin/registry/pluginHooks'
import { createPluginRegistry } from '../../engine/plugin/registry/pluginRegistry'
import type { PluginRegistry } from '../../engine/plugin/registry/pluginRegistry'
import type { PluginProviderModel } from '../../engine/plugin/api/deps'
import { PluginStorageStore } from '../../engine/plugin/storage/pluginStorageStore'
import type { LLMModel } from '../../engine/llm/catalog/types'
import type { HttpClient } from '../../ports/http'
import type { ServerContext } from './context'

export interface ServerEngines {
    // 서버 전체 HttpClient(브라우저 주소를 모르는 서버 스스로의 요청: 모델 목록, 플러그인 갱신 등)
    readonly http: HttpClient
    readonly catalog: ModelCatalog
    readonly registry: PluginRegistry<PluginProviderModel>
    readonly hooks: PluginHooks<PluginProviderModel>
    readonly pluginMcps: PluginMcpRegistry
    // 플러그인이 등록하는 TTS 전처리·후처리 훅. 서버에 하나다.
    readonly ttsHooks: ReturnType<typeof createTTSHooks>
    readonly inlayStore: InlayStore
    readonly coldStore: ColdStorageStore
    readonly pluginStorage: PluginStorageStore
    // Lua 런타임. 원본의 모듈 전역(엔진 저장소, 접근 키)은 앱에 하나였으므로 서버에 하나만 만든다. 부를 때마다 그 세션의 환경(LuaCallEnv)을 넘긴다. 처음 쓸 때 만든다.
    getLuaRuntime(): LuaRuntime
    // 원본: reference/src/ts/globalApi.svelte.ts:211-224 (readImage, Node 서버판)
    readImage(path: string): Promise<Uint8Array>
    // 원본: reference/src/ts/globalApi.svelte.ts:272-279 (loadAsset)
    loadAsset(id: string): Promise<Uint8Array | null | undefined>
    // 원본: reference/src/ts/model/openrouter.ts:139-146 (getFreeOpenRouterModels)
    getFreeOpenRouterModels(): Promise<string>
    // 모델 고르기·봇 설정이 받아 오는 바깥 목록(원본 model/openrouter.ts, model/nanogpt.ts, model/ollama.ts, horde/getModels.ts). 서버에 하나씩이다(안에 받은 목록을 기억한다).
    readonly remote: { openrouter: OpenRouterRemote, nanoGPT: NanoGPTRemote, ollama: OllamaRemote, horde: HordeRemote }
    // 원본: reference/src/ts/observer.svelte.ts:93-151 (registerClaudeObserver). 하나만 만든다.
    registerClaudeObserver: (...args: never[]) => unknown
}

export function createServerEngines(server: ServerContext): ServerEngines {
    const { deps } = server
    const getDb = () => server.getDb()

    // 서버 스스로의 요청. 원본의 요청 기록·본문 가로채기를 같게 쓴다.
    const http = deps.createHttpClient({
        getSettings: () => server.db.get() ?? { usePlainFetch: false },
        fetchLog: server.fetchLog,
        bodyInterceptors: () => server.shared.bodyIntercepterStore,
        logger: deps.logger,
    })

    const registry: PluginRegistry<PluginProviderModel> = {
        ...createPluginRegistry<PluginProviderModel>(),
        customProviderStore: server.shared.customProviderStore,
    }
    const hooks = createPluginHooks(registry, { getLanguage: () => server.getLanguage() })

    const catalog = createModelCatalog({
        getSettings: () => getDb(),
        getPluginModels: () => registry.customV3ProviderMetaStore as unknown as LLMModel[],
        fetchModelList: (url, init) => http.fetchNative(url, init as never),
        logger: deps.logger,
    })

    const openRouter = createOpenRouterRemote({
        http,
        settings: { get openrouterKey() { return getDb().openrouterKey } },
        getClientLanguage: () => server.activeSession()?.clientInfo().language ?? '',
    })

    const nanoGPT = createNanoGPTRemote({ http, settings: { get nanogptKey() { return getDb().nanogptKey } } })
    const ollama = createOllamaRemote({ http })
    const horde = createHordeRemote({ http })

    const inlayStore = createInlayStore({ blobs: deps.blobStore, ids: deps.ids, image: deps.image })
    const coldStore = createColdStorageStore({ blobStore: deps.blobStore, clock: deps.clock, logger: deps.logger })

    // 원본: reference/src/ts/process/coldstorage.svelte.ts 의 pluginStorage (PluginStorageStore 를 채팅 보관 위에 올린 것)
    const pluginStorage = new PluginStorageStore(
        {
            get: (id) => coldStore.get(id),
            set: (id, value) => coldStore.set(id, value),
            remove: (ids) => coldStore.remove(ids),
            newId: () => deps.ids.uuid(),
            now: () => deps.clock.now(),
        },
        () => server.db.get()?.pluginCustomStorage,
        () => {
            const db = getDb()
            db.pluginCustomStorage ??= {}
            return db.pluginCustomStorage
        },
        {
            logger: deps.logger,
            setTimer: (callback, delay) => {
                const handle = deps.timers.setTimeout(callback, delay)
                return () => deps.timers.clearTimeout(handle)
            },
        },
    )

    const claudeObserver = createClaudeObserver({
        http,
        clock: deps.clock,
        setRepeatingTimer: (callback, intervalMs) => {
            deps.timers.every(intervalMs, callback)
        },
    })

    let luaRuntime: LuaRuntime | undefined
    return {
        http,
        catalog,
        getLuaRuntime: () => (luaRuntime ??= createLuaRuntime({
            factories: deps.luaFactories,
            libraries: deps.luaLibraries,
            ids: deps.ids,
            clock: deps.clock,
            logger: deps.logger,
            sleep: deps.timers.sleep,
        })),
        registry,
        hooks,
        pluginMcps: createPluginMcpRegistry(),
        ttsHooks: createTTSHooks(),
        inlayStore,
        coldStore,
        pluginStorage,
        // 원본: forageStorage.getItem(path)
        async readImage(path) {
            return (await deps.blobStore.get(path)) as Uint8Array
        },
        async loadAsset(id) {
            return await deps.blobStore.get(id)
        },
        getFreeOpenRouterModels: () => openRouter.getFreeOpenRouterModels(),
        remote: { openrouter: openRouter, nanoGPT, ollama, horde },
        registerClaudeObserver: claudeObserver.registerClaudeObserver as never,
    }
}

export type { Database }
