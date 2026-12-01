// 플러그인 호스트를 서버에 하나 만든다. 플러그인 코드는 서버가 따로 띄운 프로세스에서 돈다(브라우저가 죽어도 유지된다).
// 플러그인 API 가 "지금 선택된 캐릭터·채팅"을 읽는 자리는 가장 최근에 쓰인 세션의 것을 쓴다(플러그인은 서버에 하나이고 세션은 여럿이므로).
// 세션이 하나도 없는 동안 그 선택이 필요한 호출은 '답할 브라우저가 없다' 오류로 끝난다.
import { normalizeDatabase } from '../../domain/normalize'
import { createPluginHost } from '../../engine/plugin'
import type { PluginHost } from '../../engine/plugin'
import type { PluginSandbox, PluginSandboxLauncher } from '../../ports/pluginSandbox'
import type { Store } from '../../ports/store'
import type { Session } from '../session/session'
import { changeColorScheme, updateColorScheme } from '../actions/Setting/Pages/Display/colorSchemeOps'
import type { ServerContext } from './context'
import { createAssetSaver } from './assetSaver'
import { createUnconnectedPluginUi } from './browserPorts'
import { createRootTheme } from './rootTheme'
import { NoActiveSessionError } from './serverDialog'
import type { ServerEngines } from './serverEngines'
import type { SessionEngine } from './sessionEngine'

export interface PluginWiring {
    readonly host: PluginHost
    loadPlugins(): Promise<void>
    // 돌던 V3 플러그인을 모두 내리고 이벤트 등록을 걷어 낸다(아무것도 새로 띄우지 않는다). 앱을 처음부터 다시 불러오기 전에 부른다.
    unloadAllPlugins(): Promise<void>
    // 띄운 플러그인 프로세스를 모두 끝낸다
    shutdown(): Promise<void>
    processCount(): number
}

export function createPluginWiring(
    server: ServerContext,
    engines: ServerEngines,
    getEngine: (session: Session) => SessionEngine,
): PluginWiring {
    const { deps } = server
    const getDb = () => server.getDb()

    // 띄운 샌드박스를 기억해 끝낼 때 모두 내린다
    const alive = new Set<PluginSandbox>()
    const launcher: PluginSandboxLauncher = {
        launch(options) {
            const launched = deps.pluginLauncher.launch({
                ...options,
                // 플러그인이 보는 시간대와 언어는 띄울 때 가장 최근에 쓰인 세션의 브라우저 값으로 정해진다(세션이 없으면 서버의 것).
                clientInfo: server.activeSession()?.clientInfo(),
                onExit(reason) {
                    alive.delete(sandbox)
                    options.onExit(reason)
                },
            })
            // 플러그인을 내려서 terminate 를 부를 때도 목록에서 뺀다(스스로 끝난 것만 onExit 로 빠지면 내린 프로세스가 남아 있는 것으로 센다)
            const sandbox: PluginSandbox = {
                ...launched,
                postMessage: (message) => launched.postMessage(message),
                terminate() {
                    alive.delete(sandbox)
                    launched.terminate()
                },
            }
            alive.add(sandbox)
            return sandbox
        },
    }

    const active = (method: string): Session => {
        const session = server.activeSession()
        if (!session) {
            throw new NoActiveSessionError(method)
        }
        return session
    }
    const engine = (method: string): SessionEngine => getEngine(active(method))
    // 활성 세션의 스토어 하나를 Store<T> 로 보여 준다
    const activeStore = <T>(method: string, pick: (session: Session) => Store<T>): Store<T> => ({
        get: () => pick(active(method)).get(),
        set: (value) => pick(active(method)).set(value),
    })

    const saveAsset = createAssetSaver({ blobStore: deps.blobStore, ids: deps.ids })
    const shared = server.shared
    const themeOf = (session: Session) => createRootTheme({
        session,
        getDb,
        updateRootElement: (update) => server.browserOf(session.id).updateRootElement(update),
    })
    const applyCurrentColorScheme = (session: Session) => {
        const scheme = updateColorScheme(getDb(), session.stores)
        if (!scheme) {
            return
        }
        themeOf(session).applyColorScheme(scheme)
        server.markDatabaseChanged(session)
        server.sessions.notifyDatabaseChanged()
    }
    const applyCurrentTextTheme = (session: Session) => {
        themeOf(session).updateTextThemeAndCSS()
        server.markDatabaseChanged(session)
        server.sessions.notifyDatabaseChanged()
    }
    const host = createPluginHost({
        getDatabase: getDb,
        // 플러그인이 DB 를 바꾸면 저장 시점을 올리고 모든 세션의 화면이 다시 그린다.
        setDBState: (db) => {
            server.db.set(db)
            server.markDatabaseChanged()
            server.sessions.notifyDatabaseChanged()
        },
        setDatabase: (db) => {
            server.db.set(normalizeDatabase(db, server.presetTemplate))
            server.markDatabaseChanged()
            server.sessions.notifyDatabaseChanged()
        },
        setDatabaseLite: (db) => {
            server.db.set(db)
            server.markDatabaseChanged()
            server.sessions.notifyDatabaseChanged()
        },
        stores: {
            additionalSettingsMenu: shared.additionalSettingsMenu,
            additionalFloatingActionButtons: shared.additionalFloatingActionButtons,
            additionalHamburgerMenu: shared.additionalHamburgerMenu,
            additionalChatMenu: shared.additionalChatMenu,
            bodyIntercepterStore: shared.bodyIntercepterStore,
            chatPanelStore: shared.chatPanelStore,
            selectedCharID: activeStore('selectedCharID', (s) => s.stores.selectedCharID),
            doingChat: activeStore('doingChat', (s) => s.stores.doingChat),
        },
        dialog: server.dialog,
        getLanguage: () => server.getLanguage(),
        http: engines.http,
        getFetchLogs: () => server.fetchLog.getFetchLogs(),
        logger: deps.logger,
        clock: deps.clock,
        ids: deps.ids,
        random: deps.random,
        getPageUrl: () => deps.getPageUrl(),
        registry: engines.registry,
        pluginStorage: engines.pluginStorage,
        blobStore: deps.blobStore,
        ui: createUnconnectedPluginUi(),
        sanitize: (html, config) => engine('sanitize').renderer.renderer.sanitizeHtml({ hideAllImages: getDb().hideAllImages }, html, config),
        readImage: (path) => engines.readImage(path),
        // 원본: reference/src/ts/globalApi.svelte.ts:234-270 (saveAsset). 이름을 주지 않는 호출은 늘 .png 로 둔다.
        saveAsset: (data) => saveAsset(data),
        getInlayAsset: engines.inlayStore.getInlayAsset,
        createInlayFromData: engines.inlayStore.createInlayFromData,
        getLLMCache: (text) => engine('getLLMCache').media.translator.getLLMCache(text),
        searchLLMCache: (key) => engine('searchLLMCache').media.translator.searchLLMCache(key),
        risuChatParser: ((...args: Parameters<SessionEngine['parseCbs']>) => engine('risuChatParser').parseCbs(...args)) as SessionEngine['parseCbs'],
        processScriptFull: (...args) => engine('processScriptFull').processScriptFull(...args),
        getModuleLorebooks: () => engine('getModuleLorebooks').selection.moduleLorebooks(),
        tts: engines.ttsHooks,
        // 원본: reference/src/ts/gui/colorscheme.ts:239-285,335-413. 설정 화면과 같은 처리로 DB·공유 스토어를 바꾸고,
        // 가장 최근에 쓰인 세션의 뿌리 CSS 변수에 적용한다. 플러그인이 바꾼 DB 는 같은 자리에서 저장 대상으로 올리고 모든 세션에 알린다.
        theme: {
            changeColorScheme: (name) => {
                const session = active('PluginThemeApplier.changeColorScheme')
                changeColorScheme(getDb(), name, () => applyCurrentColorScheme(session))
            },
            updateColorScheme: () => applyCurrentColorScheme(active('PluginThemeApplier.updateColorScheme')),
            updateTextThemeAndCSS: () => applyCurrentTextTheme(active('PluginThemeApplier.updateTextThemeAndCSS')),
        },
        requestChatDataMain: (...args) => engine('requestChatDataMain').requestChatDataMain(...args),
        sendChat: (...args) => engine('sendChat').sendChat(...args),
        getModelInfo: (id) => engines.catalog.getModelInfo(id),
        mcp: engines.pluginMcps,
        launcher,
        hotReloading: shared.hotReloading,
    })

    return {
        host,
        loadPlugins: () => host.loadPlugins(),
        // 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:1520-1533 (loadV3Plugins 는 돌던 인스턴스를 모두 내리고 이벤트 등록을 걷어 낸다. 빈 목록이면 내리기만 한다)
        unloadAllPlugins: () => host.loadV3Plugins([]),
        async shutdown() {
            for (const sandbox of [...alive]) {
                try {
                    sandbox.terminate()
                } catch (error) {
                    deps.logger.error('플러그인 프로세스를 끝내지 못했다', error)
                }
            }
            alive.clear()
        },
        processCount: () => alive.size,
    }
}
