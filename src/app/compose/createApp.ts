// 엔진 조립. 저장소·HttpClient·그 밖의 어댑터를 받아 DB 불러오기, 저장기, 세션 관리자, 동작 등록부, engine 의 각 영역을 서로 잇는다.
//
// 서버에 하나인 것: DB, 저장기, 플러그인, 요청 기록, 서버 알림창(serverEngines.ts, 이 파일).
// 세션마다 다른 것: 선택된 캐릭터, 스토어, UserDialog, ClientInfo, 언어 표(sessionEngine.ts).
import type { Database } from '../../domain/database'
import { createPresetTemplate } from '../../domain/preset'
import { makeColdData, migratePluginStorage } from '../../engine/coldstorage/archive'
import type { ColdStorageDeps } from '../../engine/coldstorage/types'
import { SaveKVStore } from '../../formats/save/saveKV'
import type { Store } from '../../ports/store'
import { languageFor } from '../../shared/lang'
import { getCharImage } from '../characters/charImage'
import type { LocalBackupDeps } from '../backup/types'
import { createDbSaver } from '../persistence/dbSaver'
import { loadData } from '../persistence/loadData'
import type { LoadDataDeps } from '../persistence/loadData'
import { reloadApp } from '../persistence/reloadApp'
import { attachAlertCompEffects, registerAlertCompActions } from '../session/alertCompActions'
import { createActionRegistry, snapshotDatabase } from '../session/actions'
import type { ActionRegistry } from '../session/actions'
import { registerAppActions } from '../session/appActions'
import { registerPluginAlertModalActions } from '../session/pluginAlertModalActions'
import { createSessionManager } from '../session/sessionManager'
import type { Session } from '../session/session'
import { fieldStore } from '../session/store'
import { registerTextAreaInputActions } from '../session/textAreaInputActions'
import type { ServerContext } from './context'
import { createFetchLogStore } from './fetchLog'
import { createDroppedFileImporter } from './droppedFile'
import { createFileSrc } from './fileSrc'
import { createModuleUpdater } from './moduleUpdate'
import { createServerDialog, pickActiveSession } from './serverDialog'
import { createServerEngines } from './serverEngines'
import { createSessionEngine } from './sessionEngine'
import type { SessionEngine } from './sessionEngine'
import { createPluginWiring } from './pluginWiring'
import type { App, AppDeps, BrowserLink, BrowserLinkResolver } from './types'
import { getUncleanables } from './uncleanables'
import { createViewServices } from './viewServices'
import { createScreenServiceExtras } from './screenServices'
import { SIDEBAR_ACTION } from '../actions/SideBars/SidebarActions'
import { CHAR_CONFIG_ACTION } from '../actions/SideBars/CharConfig/basicInfoActions'
import { createSessionChatUseCases } from './chatUseCases'
import { registerScreenActions } from './screenWiring'
import type { SettingActions } from '../actions/Setting'
import type { ChatUseCases } from '../chat'

// 서버가 연결된 브라우저 없이도 도는 동안 세션을 붙들어 두는 시간. 도는 동작이나 답을 기다리는 창이 있는 세션은 치우지 않는다.
const SESSION_IDLE_MS = 12 * 60 * 60 * 1000

function disconnectedLink(): BrowserLink {
    const fail = (): never => {
        throw new Error('연결된 브라우저가 없다')
    }
    return {
        isConnected: () => false,
        playAudio: fail,
        speak: fail,
        stopAudio: fail,
        getVoiceNames: fail,
        notify: fail,
        startDownload: fail,
        openUrl: fail,
        copyText: fail,
        toggleFullscreen: fail,
        setFullscreen: fail,
        getNotificationPermission: fail,
        requestNotificationPermission: fail,
        updateRootElement: fail,
        elementOps: fail,
        pickFiles: fail,
    }
}

// options.actionDatabaseCheck: 시험에서만 준다. 주면 touchesDatabase: false 인 동작이 서버 DB 를 고쳤는지 실행 전후로 견주고, 고쳤으면 onViolation 을 부른다.
export function createApp(deps: AppDeps, options: { actionDatabaseCheck?: { onViolation(actionName: string): void } } = {}): App {
    const logger = deps.logger
    let resolver: BrowserLinkResolver | null = null
    const engineBySession = new Map<string, SessionEngine>()
    // 세션마다 한 번 만든 채팅 화면 사용 사례(원본 reference/src/lib/ChatScreens 의 핸들러들이 부르던 것)
    const chatBySession = new Map<string, ChatUseCases>()
    // 화면 동작 등록이 돌려주는 것(세션을 만들 때 효과를 단다). 등록은 createApp 이 끝나기 전에 하므로 세션이 만들어질 때는 늘 있다.
    let screen: SettingActions | undefined

    // ---- 서버에 하나인 상태 ----
    let current: Database | null = null
    // 원본 DBState.db 의 처음 값은 {} 이다. 읽기 전에 세션이 DB 를 읽어도(db.language 등) 던지지 않게 이 빈 객체를 돌려준다.
    const emptyDatabase = {} as Database
    const dbStore: Store<Database | null> = { get: () => current, set: (value) => { current = value } }
    const getDb = (): Database => {
        if (!current) {
            throw new Error('Database is not loaded')
        }
        return current
    }
    const getLanguage = () => languageFor(current?.language ?? 'en')
    const kv = new SaveKVStore()
    const presetTemplate = createPresetTemplate()
    // 서버 자신의 요청(어느 세션의 일도 아닌 것)의 시각 글은 가장 최근에 쓰인 세션의 브라우저 값으로 적는다(세션이 없으면 en-US, UTC).
    const fetchLog = createFetchLogStore({
        clock: deps.clock,
        defaultClientInfo: () => pickActiveSession(sessions.list())?.clientInfo() ?? { language: 'en-US', timeZone: 'UTC' },
    })

    let moduleUpdaters: (() => void)[] = []
    const sessions = createSessionManager({
        clock: deps.clock,
        ids: deps.ids,
        logger,
        blobStore: deps.blobStore,
        getDatabase: () => current ?? emptyDatabase,
        getLanguage,
        yieldTurn: deps.timers.yieldTurn,
        idleMs: SESSION_IDLE_MS,
        afterCreate: (session) => afterCreate(session),
    })
    const shared = sessions.shared
    const dialog = createServerDialog({ getSessions: () => sessions.list(), logger })
    const saver = createDbSaver({
        db: dbStore,
        blobStore: deps.blobStore,
        kv,
        clock: deps.clock,
        sleep: deps.timers.sleep,
        timers: { setTimeout: deps.timers.setTimeout, clearTimeout: deps.timers.clearTimeout },
        dialog,
        logger,
        stores: { saving: fieldStore(shared.saving, 'state') },
        // 저장 인코더를 다시 만들어도 같은 "별도 파일 확인한 이름" 집합을 쓴다
        checkedRemoteExistence: new Set<string>(),
    })

    const server: ServerContext = {
        deps,
        db: dbStore,
        getDb,
        getLanguage,
        kv,
        presetTemplate,
        sessions,
        shared,
        dialog,
        fetchLog,
        saver,
        activeSession: () => pickActiveSession(sessions.list()),
        browserOf: (sessionId) => resolver?.(sessionId) ?? disconnectedLink(),
        markDatabaseChanged(session) {
            const db = current
            if (!db) {
                return
            }
            const target = session ?? pickActiveSession(sessions.list())
            const changes = saver.changes
            changes.markRoot()
            changes.markBotPresets()
            changes.markModules()
            changes.markLoadouts()
            changes.markPlugins()
            changes.markPluginCustomStorage()
            const char = target ? db.characters?.[target.stores.selectedCharID.get()] : undefined
            if (char) {
                changes.markCharacter(char.chaId, char.chats?.[char.chatPage]?.id ?? '')
            }
        },
        markCharacterChanged(session, _kind) {
            server.markDatabaseChanged(session)
        },
        setHypaProgress(session, progress) {
            session.stores.hypaV3ProgressStore.set(progress)
        },
        localBackupDeps: (): LocalBackupDeps => ({
            db: dbStore,
            blobStore: deps.blobStore,
            kv,
            clock: deps.clock,
            dialog,
            logger,
            presetTemplate,
            coldStorage: { store: engines.coldStore, pluginStorage: engines.pluginStorage },
            getLanguage,
            requestFullEncoderReload: () => saver.requestFullEncoderReload(),
            reloadApp: reloadAppNow,
        }),
    }

    const engines = createServerEngines(server)
    const getEngine = (session: Session): SessionEngine => {
        let engine = engineBySession.get(session.id)
        if (!engine) {
            engine = createSessionEngine(server, engines, session)
            engineBySession.set(session.id, engine)
        }
        return engine
    }
    const plugins = createPluginWiring(server, engines, getEngine)

    // 세션을 만들 때와 앱을 다시 불러온 뒤에 주는 시작 값
    function applyStartValues(session: Session) {
        const db = current
        if (db?.botSettingAtStart) {
            session.stores.botMakerMode.set(true)
        }
        // 원본 bootstrap.ts:249-251 (DB 를 읽은 뒤 MobileGUI 를 한 번 정한다). 브라우저가 이미 크기를 알렸을 때만 정해진다(Session.settleMobileGui).
        session.settleMobileGui()
    }

    function afterCreate(session: Session) {
        applyStartValues(session)
        // 원본: reference/src/ts/sourcemap.ts 의 translateStackTrace 는 빌드한 번들의 소스맵으로 오류 위치를 되돌린다. 서버는 번들을 쓰지 않아 위치가 이미 소스의 것이다.
        const detach = attachAlertCompEffects(session, {
            logger,
            translateStackTrace: async (stackTrace) => ({ stackTrace, didTranslate: false }),
        })
        // 원본: reference/src/ts/stores.svelte.ts 의 선택이 바뀌면 moduleUpdate (modules.ts:555)
        const update = createModuleUpdater(session, getEngine(session).selection)
        const detachScreen = screen?.attachEffects(session)
        const off = session.stores.selectedCharID.onChange(() => {
            try {
                update()
            } catch (error) {
                logger.error(error)
            }
        })
        moduleUpdaters.push(update)
        session.subscribe((change) => {
            if (change.closed) {
                detach()
                detachScreen?.()
                off()
                moduleUpdaters = moduleUpdaters.filter((u) => u !== update)
                engineBySession.delete(session.id)
                chatBySession.delete(session.id)
            }
        })
    }

    // 세션마다 한 번 만든 채팅 화면 사용 사례. 채팅 화면의 동작과 사이드바의 채팅 목록이 같은 것을 쓴다.
    const chatOf = (session: Session): ChatUseCases => {
        let chat = chatBySession.get(session.id)
        if (!chat) {
            const engine = getEngine(session)
            chat = createSessionChatUseCases(server, engines, session, engine, engine.chatParts)
            chatBySession.set(session.id, chat)
        }
        return chat
    }

    // ---- 동작 ----
    const registry = createActionRegistry({
        logger,
        databaseCheck: options.actionDatabaseCheck
            ? { snapshot: () => snapshotDatabase(current), onViolation: options.actionDatabaseCheck.onViolation }
            : undefined,
    })
    registerAlertCompActions(registry, {
        logger,
        getDatabase: getDb,
        getLanguage,
        getCurrentCharacter: (session) => getDb().characters[session.stores.selectedCharID.get()] as never,
        getFetchLogCount: () => fetchLog.getFetchLogs().length,
        sleep: deps.timers.sleep,
    })
    registerAppActions(registry, {
        clock: deps.clock,
        importDroppedFile: createDroppedFileImporter(server),
        getDatabase: () => current ?? emptyDatabase,
    })
    registerPluginAlertModalActions(registry)
    registerTextAreaInputActions(registry, { logger })
    // 설정, 공용 위젯, 모델 고르기, 모바일, UI 바로 아래 동작과 그것들이 쓰는 바깥 일(src/app/compose/screenWiring.ts)
    screen = registerScreenActions(registry, server, engines, getEngine, plugins, chatOf)

    // 동작이 끝나면 DB 가 바뀌었을 수 있으므로 저장 시점을 올리고 모든 세션에 알린다(원본의 $state 가 하던 일).
    const actions: ActionRegistry = {
        register: (def) => registry.register(def),
        has: (name) => registry.has(name),
        names: () => registry.names(),
        start(session, name, rawArgs, rawInput) {
            const result = registry.start(session, name, rawArgs, rawInput)
            // DB 를 고치지 않는다고 등록한 동작(touchesDatabase: false)은 저장 시점도 올리지 않고 다른 세션에도 알리지 않는다.
            if (result.status === 'started' && result.touchesDatabase) {
                void result.done.then(() => {
                    server.markDatabaseChanged(session)
                    server.sessions.notifyDatabaseChanged()
                })
            }
            return result
        },
    }

    // ---- 불러오기, 시작 ----
    const coldDeps = (): ColdStorageDeps => ({
        store: engines.coldStore,
        clock: deps.clock,
        ids: deps.ids,
        dialog,
        logger,
        getLanguage,
        pluginStorage: engines.pluginStorage,
        requestFullEncoderReload: () => saver.requestFullEncoderReload(),
        liveDb: current as object,
    })
    const loadDeps: LoadDataDeps = {
        blobStore: deps.blobStore,
        kv,
        db: dbStore,
        presetTemplate,
        clock: deps.clock,
        ids: deps.ids,
        dialog,
        logger,
        saver,
        stores: {
            loadedStore: shared.loadedStore,
            LoadingStatusState: fieldStore(shared.LoadingStatusState, 'text'),
            // 세션마다의 값이다. 시작 값은 세션을 만들 때(afterCreate) 정한다.
            botMakerMode: { get: () => false, set: () => undefined },
            selectedCharID: { get: () => -1, set: () => undefined },
        },
        hooks: {
            migratePluginStorage: (onProgress) => migratePluginStorage({ pluginStorage: engines.pluginStorage }, getDb(), onProgress),
            loadPlugins: () => plugins.loadPlugins(),
            makeColdData: () => makeColdData(coldDeps(), getDb()),
            registerModelDynamic: () => engines.catalog.registerModelDynamic(),
            moduleUpdate: () => {
                for (const update of moduleUpdaters) {
                    update()
                }
            },
            getUncleanables: (db) => getUncleanables(engines.coldStore, db),
        },
    }

    // 백업을 불러온 뒤 앱을 처음부터 다시 불러온다(원본의 페이지 다시 띄우기). 처음 실행과 같은 loadDeps 와 같은 저장기를 쓴다.
    // 돌던 V3 플러그인을 모두 내리고, 모든 세션의 화면 상태를 처음 값으로 되돌린 뒤 loadData 를 다시 돌리고, 화면을 다시 그린다.
    const reloadAppNow = async (): Promise<void> => {
        await reloadApp({
            ...loadDeps,
            saver,
            screenRefresh: { reloadGui: () => { for (const session of sessions.list()) { session.refresh.reloadGui() } } },
            unloadAllPlugins: () => plugins.unloadAllPlugins(),
            resetSessionScreens: () => sessions.resetScreens(),
        })
        // 새로 만든 세션과 같은 시작 값을 다시 준다(원본은 페이지를 다시 띄워 loadData 가 botMakerMode 를 정한다)
        for (const session of sessions.list()) {
            applyStartValues(session)
        }
    }

    // 화면을 처음 그리기 직전(로그인한 세션의 페이지를 불러올 때)과 DB 를 다 읽은 뒤에 부른다. 원본은 사이드바와 캐릭터 설정이 그려질 때 open 효과를 돌렸다.
    // 데스크톱은 사이드바 open(그 안에서 캐릭터 설정이 보이면 캐릭터 설정 open 을 부른다), 모바일은 캐릭터 설정 탭(2)을 보고 있을 때 캐릭터 설정 open 을 부른다. 등록된 동작만 부른다.
    // DB 를 아직 읽지 않았으면 아무 일도 하지 않는다(읽은 뒤 start 가 다시 부른다).
    // 원래 등록부(registry)로 부른다(동작 틀의 touchesDatabase 깃발로 저장 시점을 올리지 않는다). 대신 부른 앞뒤로 DB 를 견준다.
    // 바뀌었으면 저장 시점을 올리고 모든 세션에 알리고, 바뀌지 않았으면 아무 일도 하지 않는다. 캐릭터 설정 open 이 만드는 TTS 기본값도 이 길로 저장된다.
    // 열기 동작이 끝나면 이행하는 약속을 돌려준다(오류로 끝나지 않는다). 페이지를 여는 쪽은 기다리지 않고, 처음 띄울 때(start)는 기다린다.
    function openScreen(session: Session): Promise<void> {
        if (!current) {
            return Promise.resolve()
        }
        if (session.stores.MobileGUI.get()) {
            return session.stores.MobileSideBar.get() === 2
                ? startOpenAndSaveIfChanged(session, CHAR_CONFIG_ACTION.open)
                : Promise.resolve()
        }
        return startOpenAndSaveIfChanged(session, SIDEBAR_ACTION.open)
    }

    // 열기 동작 앞뒤로 DB 를 견준다. 바뀌었으면 저장 시점을 올리고 모든 세션에 알린다. 주의: 열기가 도는 사이에 다른 동작이 DB 를 고치면 그것도 바뀜으로 잡힌다(저장과 알림이 한 번 더 돈다).
    function startOpenAndSaveIfChanged(session: Session, name: string): Promise<void> {
        if (!registry.has(name) || !current) {
            return Promise.resolve()
        }
        const before = snapshotDatabase(current)
        const result = registry.start(session, name, null, null)
        if (result.status !== 'started') {
            return Promise.resolve()
        }
        return result.done.then(() => {
            if (current && snapshotDatabase(current) !== before) {
                server.markDatabaseChanged(session)
                server.sessions.notifyDatabaseChanged()
            }
        })
    }

    let started: Promise<void> | null = null
    const getCharImageFor = createFileSrc({ blobStore: deps.blobStore, logger, mediaUrl: deps.mediaUrl })

    return {
        sessions,
        actions,
        config: deps.config,
        getDatabase: () => current ?? undefined,
        getLanguage,
        chatUseCases: chatOf,
        // 기본 화면 서비스에 채팅 본문·플러그인 아이콘이 쓰는 것(같은 세션 엔진의 렌더러)을 더한다. 같은 이름(parseMarkdown)은 더한 쪽이 이긴다.
        services: (session) => ({
            ...createViewServices(
                server,
                session,
                getEngine,
                (loc, type) => getCharImage({ db: { hideAllImages: getDb().hideAllImages }, getFileSrc: getCharImageFor }, loc, type),
                getCharImageFor,
                engines.catalog,
                { getInlayAsset: (id) => engines.inlayStore.getInlayAsset(id) },
            ),
            ...createScreenServiceExtras(session, getEngine),
        }),
        openScreen,
        attachBrowser(next) {
            resolver = next
        },
        start() {
            started ??= loadData(loadDeps).then(async () => {
                // 서버가 DB 를 읽기 전에 크기를 알린 세션이 있으면 읽은 뒤 한 번 정한다(원본 bootstrap.ts:249-251)
                for (const session of sessions.list()) {
                    session.settleMobileGui()
                    await openScreen(session)
                }
            })
            return started
        },
        async shutdown() {
            // 저장을 마친다(마지막 변경을 디바운스를 기다리지 않고 쓴다)
            try {
                await saver.stop()
                if (current) {
                    await saver.flush()
                }
            } catch (error) {
                logger.error('끝낼 때 저장 실패', error)
            }
            await plugins.shutdown()
        },
        pluginProcessCount: () => plugins.processCount(),
        async readInlay(id) {
            const asset = await engines.inlayStore.getInlayAssetBlob(id)
            const data = asset?.data
            if (!asset || !data) {
                return null
            }
            return { bytes: data.data, type: data.type }
        },
        reloadPlugins: () => plugins.loadPlugins(),
        localBackupDeps: () => server.localBackupDeps(),
    }
}
