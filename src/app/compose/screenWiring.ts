// 화면(src/view)의 동작을 등록하고, 그 동작이 쓰는 바깥 일(파일 고르기·내려받기, 알림창, 설정 화면의 브라우저 일, 백업, 카드 가져오기·내보내기, 모델 목록)을
// 그 동작을 일으킨 세션의 것으로 묶어 넘긴다. 원본의 모듈 전역(alert.ts, globalApi, util.ts, gui/*)이 하던 자리다.
//
// 등록하는 것: 공용 위젯(registerUiGuiActions), UI 바로 아래(registerUiMainActions), 모델 고르기(registerUiModelActions),
//   모바일(registerMobileActions), 사이드바(registerSideBarsActions), 설정(registerSettingActions).
// 조립이 가진 것을 넘기고, 조립에도 사용 사례가 없는 것은 notConnected 로 둔다(부르면 '아직 연결되지 않음: 이름' 으로 끝난다).
import type { Database } from '../../domain/database'
import type { CardFileImportDeps } from '../../formats/card/import/types'
import type { ModuleCharxExportDeps } from '../../formats/module/moduleCharx'
import { createImportMcpModule } from '../../engine/tools/mcp/importModule'
import { cleanColdStorage } from '../../engine/coldstorage/clean'
import { getImageType } from '../../shared/imageType'
import type { ByteSink, ByteSource, DownloadFile, PickedFile } from '../shared/fileTransfer'
import { addCharacter } from '../characters/addCharacter'
import type { AddCharacterDeps } from '../characters/addCharacter'
import { importCharacter } from '../characters/importCharacter'
import { exportAllChats, exportChat } from '../characters/chatExport'
import type { ChatExportResult } from '../characters/chatExport'
import { importChat } from '../characters/chatImport'
import { addGroupChar, rmCharFromGroup } from '../characters/groupMembers'
import { createChatCopyName } from '../chat/navigation'
import type { ChatUseCases } from '../chat'
import { createIllustrationService } from '../illustration/service'
import { changeChar } from '../characters/changeChar'
import type { ChangeCharDeps } from '../characters/changeChar'
import { downloadRisuHub } from '../realm/hubDownload'
import { getRisuHub } from '../realm/hubList'
import { createHubSession } from '../realm/hubTypes'
import { loadInternalBackup } from '../persistence/loadInternalBackup'
import { registerMobileActions } from '../actions/Mobile'
import { registerChatScreensActions } from '../actions/ChatScreens'
import type { ChatScreensActionDeps } from '../actions/ChatScreens'
import { registerChatListActions } from '../actions/Others/ChatListActions'
import type { ChatListActionDeps } from '../actions/Others/ChatListActions'
import { registerBookmarkListActions } from '../actions/Others/BookmarkListActions'
import { registerCustomSidebarConfigActions } from '../actions/Others/CustomSidebarConfigActions'
import { registerGridCatalogActions } from '../actions/Others/GridCatalogActions'
import { registerHypaV3MemoryActions } from '../actions/Others/HypaV3MemoryActions'
import { registerPopupEditorActions } from '../actions/Others/PopupEditorActions'
import { registerEasyPanelActions } from '../actions/Others/ProTools/EasyPanelActions'
import { registerWelcomeRisuActions } from '../actions/Others/WelcomeRisuActions'
import { createSettingCatalogs } from '../setting/catalog'
import { registerSideBarsActions } from '../actions/SideBars'
import { registerChatBindingActions } from '../actions/SideBars/ChatBindingActions'
import type { SideBarsActionDeps } from '../actions/SideBars'
import { registerSettingActions } from '../actions/Setting'
import type { SettingActionDeps, SettingActions } from '../actions/Setting'
import { registerUiGuiActions } from '../actions/UI/GUI'
import { registerUiMainActions } from '../actions/UI'
import { registerUiModelActions } from '../actions/UI/model'
import type { ActionRegistry } from '../session/actions'
import type { Session } from '../session/session'
import type { SettingEnv } from '../setting/env'
import { getElevenTTSVoices, getFishSpeechModels, getVOICEVOXVoices, getWebSpeechTTSVoices } from '../../engine/tts/voices'
import { createAssetSaver } from './assetSaver'
import { createBrowserPorts } from './browserPorts'
import type { ServerContext } from './context'
import type { PluginWiring } from './pluginWiring'
import { createFileSrc } from './fileSrc'
import { NotConnectedError, notConnected } from './notConnected'
import { createRootTheme } from './rootTheme'
import type { ServerEngines } from './serverEngines'
import type { SessionEngine } from './sessionEngine'

// 원본: reference/src/ts/platform.ts:58-66 (isIOS). iPadOS 13+ 를 알아보는 navigator.platform, maxTouchPoints 는 ClientInfo 에 없어 User-Agent 만 본다.
function isIOS(userAgent: string | undefined): boolean {
    return /iPad|iPhone|iPod/.test(userAgent ?? '')
}

// 원본: reference/src/ts/globalApi.svelte.ts 의 LocalWriter 가 내려받게 하던 이름(로컬 백업)
const BACKUP_FILE_NAME = 'Binary.bin'

function concatBytes(chunks: Uint8Array[]): Uint8Array {
    let total = 0
    for (const chunk of chunks) {
        total += chunk.byteLength
    }
    const out = new Uint8Array(total)
    let at = 0
    for (const chunk of chunks) {
        out.set(chunk, at)
        at += chunk.byteLength
    }
    return out
}

export function registerScreenActions(
    registry: ActionRegistry,
    server: ServerContext,
    engines: ServerEngines,
    getEngine: (session: Session) => SessionEngine,
    plugins: PluginWiring,
    chatOf: (session: Session) => ChatUseCases,
): SettingActions {
    const { deps } = server
    const getDb = (): Database => server.getDb()
    const saveAsset = createAssetSaver({ blobStore: deps.blobStore, ids: deps.ids })
    const assets = {
        saveAsset: (data: Uint8Array, customId?: string, fileName?: string) => saveAsset(data, customId, fileName),
        readImage: (path: string) => engines.readImage(path),
    }

    // ---- 세션마다의 바깥 일 ----
    const themeOf = (session: Session) => createRootTheme({
        session,
        getDb,
        updateRootElement: (update) => createBrowserPorts(server, session).actions.updateRootElement(update),
    })

    const pickFilesOf = (session: Session) => async (accept: string[], multiple?: 'multiple' | 'single'): Promise<PickedFile[]> => {
        const browser = createBrowserPorts(server, session)
        // 원본: reference/src/ts/util.ts:166-201 (selectFileByDom). 'single' 이 기본이다.
        const picked = await browser.actions.pickFiles({
            extensions: accept,
            multiple: multiple === 'multiple',
            acceptAll: Boolean(getDb().allowAllExtentionFiles) || isIOS(session.clientInfo().userAgent) || accept[0] === '*',
        })
        // 올린 파일의 종류(브라우저가 알려 준 File.type)를 동작까지 넘긴다. 원본 Whisper 요청의 FormData 가 이 값을 쓴다.
        return picked.map((file) => ({ name: file.name, type: file.type, data: file.bytes }))
    }

    const downloadFileOf = (session: Session) => async (file: DownloadFile): Promise<void> => {
        createBrowserPorts(server, session).download(file.name, file.data)
    }

    const envOf = (session: Session): SettingEnv => {
        const translator = getEngine(session).media.translator
        const theme = themeOf(session)
        return {
            get language() {
                return server.getLanguage()
            },
            // 원본 changeLanguage 는 모듈 전역 언어 표를 바꾼다. 서버판의 언어 표는 늘 DB 의 language 로 읽으므로(createApp 의 getLanguage) 바꿀 전역이 없다.
            changeLanguage() {},
            sleep: (ms) => deps.timers.sleep(ms),
            dialog: session.dialog,
            downloadFile: downloadFileOf(session),
            pickFiles: pickFilesOf(session),
            // 원본: navigator.clipboard.writeText(text) (설정의 'Export Settings for Bug Report' 등)
            copyText: (text) => createBrowserPorts(server, session).actions.copyText(text),
            translationCache: {
                exportLLMCacheAsJSON: () => translator.exportLLMCacheAsJSON(),
                importLLMCacheFromJSON: (data) => translator.importLLMCacheFromJSON(data),
                clearLLMCache: () => translator.clearLLMCache(),
            },
            theme: {
                updateTextThemeAndCSS: theme.updateTextThemeAndCSS,
                updateGuisize: theme.updateGuisize,
                updateAnimationSpeed: theme.updateAnimationSpeed,
            },
            // 원본: reference/src/ts/util.ts:221-230 (changeFullscreen). Node 서버판 원본은 appWindow 가 없어 TypeError 로 끝나 아무 일도 하지 않는다.
            async changeFullscreen() {},
            stores: { CustomGUISettingMenuStore: session.stores.CustomGUISettingMenuStore },
        }
    }

    // ---- 카드 가져오기·내보내기(모듈 쪽, 모바일 캐릭터 더하기가 쓴다) ----
    const cardImportOf = (session: Session): CardFileImportDeps => {
        const lang = server.getLanguage()
        return {
            assets: { saveAsset: assets.saveAsset },
            progress: { set: (data) => session.dialog.setAlert(data) },
            prompts: {
                inputCardPassword: () => session.dialog.alertInput(lang.inputCardPassword),
                confirmLowLevelAccess: () => session.dialog.alertConfirm(lang.lowLevelAccessConfirm),
            },
            ids: { newId: () => deps.ids.uuid() },
            sleeper: { sleep: (ms) => deps.timers.sleep(ms) },
        }
    }
    const cardExportOf = (session: Session): ModuleCharxExportDeps => ({
        readImage: assets.readImage,
        loadAsset: (id) => engines.loadAsset(id),
        saveAsset: assets.saveAsset,
        reencodeImage: (img) => deps.image.reencodeImage(img),
        // 원본: reference/src/ts/media/compressImage/compressImage.ts:5-16
        async compressImage(data) {
            if (!getDb().imageCompression) {
                return data
            }
            const type = getImageType(data)
            if (type !== 'Unknown' && type !== 'WEBP' && type !== 'AVIF') {
                return deps.image.lossyCompress(data)
            }
            return data
        },
        reencodeJpeg: (img) => deps.image.reencodeJpeg(img),
        getNoneImage: () => deps.getNoneImage(),
        set: (data) => session.dialog.setAlert(data),
        newId: () => deps.ids.uuid(),
        sleep: (ms) => deps.timers.sleep(ms),
        now: () => deps.clock.now(),
        timeZone: () => session.clientInfo().timeZone,
    })

    // ---- 백업 ----
    // 원본 LocalWriter: 브라우저가 파일로 내려받는다. 서버는 조각을 모았다가 닫을 때 한 번에 내려 보낸다. 연결된 브라우저가 없으면 열지 못한다(null).
    const openBackupSink = async (session: Session): Promise<ByteSink | null> => {
        const browser = createBrowserPorts(server, session)
        if (!browser.link().isConnected()) {
            return null
        }
        const chunks: Uint8Array[] = []
        return {
            async write(data) {
                chunks.push(data)
            },
            async close() {
                browser.download(BACKUP_FILE_NAME, concatBytes(chunks))
            },
            async abort() {
                chunks.length = 0
            },
        }
    }
    const pickBackupSource = async (session: Session): Promise<ByteSource | null> => {
        const link = createBrowserPorts(server, session).link()
        // 원본 LoadLocalBackup 의 input type=file accept='.bin'. accept 만 정하고 고른 파일은 거르지 않는다.
        const picked = await link.pickFiles({ accept: '.bin', multiple: false })
        const file = picked[0]
        if (!file) {
            return null
        }
        return {
            size: file.size,
            chunks: (async function* () {
                yield file.bytes
            })(),
        }
    }

    // ---- 캐릭터 고르기·더하기(모바일, 사이드바, 첫 화면, RisuRealm 이 같은 것을 쓴다) ----
    const changeCharDepsOf = (session: Session): ChangeCharDeps => ({
        db: getDb(),
        dialog: session.dialog,
        lang: server.getLanguage(),
        stores: { selectedCharID: session.stores.selectedCharID, doingChat: session.stores.doingChat },
        coldStorage: engines.coldStore,
        clock: deps.clock,
        ids: deps.ids,
    })
    const hubSession = createHubSession()

    // ---- 등록 ----
    registerUiGuiActions(registry, { logger: deps.logger })
    registerUiMainActions(registry, {
        logger: deps.logger,
        getDatabase: getDb,
        random: deps.random,
        sleep: (ms) => deps.timers.sleep(ms),
        hasPopupContent: (name) => deps.hasPopupContent(name),
        mainMenu: {
            getDatabase: getDb,
            ids: deps.ids,
            logger: deps.logger,
            async importCharacterFiles(session) {
                const picked = await createBrowserPorts(server, session).actions.pickFiles({ extensions: ['*'], multiple: true, acceptAll: true })
                const files = picked.length > 0 ? picked.map((file) => ({ name: file.name, data: file.bytes })) : null
                await importCharacter({
                    db: getDb(),
                    dialog: session.dialog,
                    lang: server.getLanguage(),
                    card: cardImportOf(session),
                }, files)
            },
            selectCharacter: (session, index) => changeChar(changeCharDepsOf(session), index),
            fetchRealmList: (session, arg) => getRisuHub({
                db: getDb(),
                http: getEngine(session).http,
                session: hubSession,
            }, { ...arg }),
            downloadRealmCard: (session, id, creator) => downloadRisuHub({
                db: getDb(),
                dialog: session.dialog,
                lang: server.getLanguage(),
                http: getEngine(session).http,
                logger: deps.logger,
                card: cardImportOf(session),
                changing: {
                    stores: { selectedCharID: session.stores.selectedCharID, doingChat: session.stores.doingChat },
                    coldStorage: engines.coldStore,
                    clock: deps.clock,
                    ids: deps.ids,
                },
            }, id, { creator, forceRedirect: true }),
        },
    })
    registerUiModelActions(registry, {
        logger: deps.logger,
        getDatabase: getDb,
        remote: { horde: engines.remote.horde, nanoGPT: engines.remote.nanoGPT },
    })
    const addCharacterDepsOf = (session: Session): AddCharacterDeps => ({
        db: getDb(),
        dialog: session.dialog,
        lang: server.getLanguage(),
        stores: {
            selectedCharID: session.stores.selectedCharID,
            MobileGUIStack: session.stores.MobileGUIStack,
            OpenRealmStore: session.stores.OpenRealmStore,
            doingChat: session.stores.doingChat,
        },
        ids: deps.ids,
        clock: deps.clock,
        logger: deps.logger,
        card: cardImportOf(session),
        coldStorage: engines.coldStore,
        // 원본: selectFileByDom(["*"], 'multiple'). 고르지 않았으면 null.
        async pickFiles() {
            const picked = await createBrowserPorts(server, session).actions.pickFiles({ extensions: ['*'], multiple: true, acceptAll: true })
            return picked.length > 0 ? picked.map((file) => ({ name: file.name, data: file.bytes })) : null
        },
    })

    // 채팅 내보내기 결과를 화면에 준다: 파일은 내려받게 하고, 클립보드 내용은 HTML 과 글로 클립보드에 넣는다(원본 Chat 의 복사).
    const deliverChatExport = async (session: Session, result: ChatExportResult): Promise<void> => {
        if (!result) {
            return
        }
        const browser = createBrowserPorts(server, session)
        if (result.kind === 'file') {
            browser.download(result.name, result.data)
            return
        }
        await browser.actions.copyText(result.text, { html: result.html })
    }

    // 채팅 목록(사이드바와 채팅 화면 모두 쓴다): 내보내기, 가져오기(원본 characters.ts 의 exportChat, importChat)
    const exportChatOf = async (session: Session, page: number): Promise<void> => deliverChatExport(session, await exportChat({
        db: getDb(),
        dialog: session.dialog,
        lang: server.getLanguage(),
        stores: { selectedCharID: session.stores.selectedCharID },
        clock: deps.clock,
        ids: deps.ids,
        parseMarkdownSafe: (data) => getEngine(session).renderer.renderer.parseMarkdownSafe(getEngine(session).renderer.ctx, data),
        translateHTML: getEngine(session).media.translator.translateHTML,
    }, page))
    const importChatOf = async (session: Session): Promise<void> => {
        // 원본: selectSingleFile(['json','jsonl','txt','html'])
        const [picked] = await pickFilesOf(session)(['json', 'jsonl', 'txt', 'html'])
        await importChat({
            db: getDb(),
            dialog: session.dialog,
            lang: server.getLanguage(),
            stores: { selectedCharID: session.stores.selectedCharID },
            ids: deps.ids,
            screen: session.refresh,
            htmlCodec: deps.htmlCodec,
        }, picked ?? null)
    }

    registerMobileActions(registry, {
        logger: deps.logger,
        changeChar: (session, index) => changeChar(changeCharDepsOf(session), index),
        addCharacter: (session) => addCharacter(addCharacterDepsOf(session)),
    })

    // ---- 사이드바 조립: 채팅 목록, 사이드바, 개발 도구, 토글, 온보딩 편집기, 커스텀 사이드바, 드롭 목록, 로어북, 스크립트, 캐릭터 설정 ----
    const fileSrc = createFileSrc({ blobStore: deps.blobStore, logger: deps.logger, mediaUrl: deps.mediaUrl })
    const sideBarsDeps: SideBarsActionDeps = {
        logger: deps.logger,
        getDatabase: getDb,
        getLanguage: () => server.getLanguage(),
        ids: deps.ids,
        clock: deps.clock,
        // 채팅 목록: 원본 globalApi.svelte.ts 의 changeChatTo·createChatCopyName, characters.ts 의 내보내기·가져오기
        changeChatTo: (session, index) => chatOf(session).changeChatTo(index),
        createChatCopyName: (session, name, type) => createChatCopyName(chatOf(session).ctx, name, type),
        exportChat: exportChatOf,
        exportAllChats: async (session) => deliverChatExport(session, await exportAllChats({
            db: getDb(),
            dialog: session.dialog,
            lang: server.getLanguage(),
            stores: { selectedCharID: session.stores.selectedCharID },
            clock: deps.clock,
        })),
        importChat: importChatOf,
        // 사이드바: 캐릭터 고르기·더하기, 폴더 그림 고르기·저장, 주소 얻기
        changeChar: (session, index, reseter) => changeChar(changeCharDepsOf(session), index, { reseter }),
        addCharacter: (session, reseter) => addCharacter(addCharacterDepsOf(session), { reseter }),
        pickFiles: (session, accept) => pickFilesOf(session)(accept),
        saveAsset: (data, customId, fileName) => saveAsset(data, customId, fileName),
        getFileSrc: (path) => fileSrc(path),
        // 사이드바 스크롤: 단추를 누른 세션의 브라우저 포트로 요소를 스크롤한다(원본 Sidebar.svelte:250-258)
        elementOps: (session, ops, options) => createBrowserPorts(server, session).actions.elementOps(ops, options),
        // 개발 도구: 단추를 누른 세션의 채팅 보내기, 로어북 프롬프트, 모듈 목록(원본 DevTool.svelte 가 부르던 것)
        sendChat: (session, ...args) => getEngine(session).sendChat(...args),
        loadLoreBookV3Prompt: (session) => getEngine(session).loadLorebookPrompt(),
        getModules: (session) => getEngine(session).selection.modules(),
        getFetchLogs: () => server.fetchLog.getFetchLogs(),
        getFiles: (session) => envOf(session),
        // 로어북·스크립트: 파일 고르기와 내려받기
        getEnv: (session) => envOf(session),
        // 캐릭터 설정: 그룹 멤버, 에셋, 그림, 카드 내보내기, TTS 음성 목록, 인코더 다시 쓰기
        addGroupChar,
        rmCharFromGroup,
        assets,
        image: deps.image,
        noneImage: { getNoneImage: () => deps.getNoneImage() },
        cardExport: (session) => cardExportOf(session),
        // 음성 목록: WebSpeech 는 단추를 누른 세션의 브라우저에서, ElevenLabs·VOICEVOX·FishSpeech 는 서버에서 받는다(원본 tts.ts, CharConfig.svelte)
        getWebSpeechTTSVoices: (session) => getWebSpeechTTSVoices({ player: createBrowserPorts(server, session).audio }),
        getElevenTTSVoices: () => getElevenTTSVoices({ db: getDb(), plainFetch: deps.plainFetch as never, logger: deps.logger }),
        getVOICEVOXVoices: () => getVOICEVOXVoices({ db: getDb(), plainFetch: deps.plainFetch as never }),
        getFishSpeechModels: (session) => getFishSpeechModels({ db: getDb(), http: getEngine(session).http, logger: deps.logger }),
        requestFullEncoderReload: () => server.saver.requestFullEncoderReload(),
    }
    registerSideBarsActions(registry, sideBarsDeps)

    // ---- 채팅 화면, 채팅 목록, 처음 설정 창 ----
    // 채팅 화면: 세션마다 하나인 채팅 사용 사례(chatOf). 스크롤은 세션의 브라우저에서 요소를 찾아 한다(원본 Chats.svelte, DefaultChatScreen.svelte).
    const chatScreenDeps: ChatScreensActionDeps = {
        logger: deps.logger,
        getDatabase: getDb,
        chat: chatOf,
        pickFiles: (session, extensions) => pickFilesOf(session)(extensions),
        saveAsset: (data, customId, fileName) => saveAsset(data, customId, fileName),
        // 원본 Chat.svelte:847-855 의 navigator.clipboard.writeText. 설정 화면의 copyText 와 같은 브라우저 수단을 쓴다.
        copyText: (session, text) => createBrowserPorts(server, session).actions.copyText(text),
        illustrations: (session) => createIllustrationService({
            getDb,
            blobStore: deps.blobStore,
            http: getEngine(session).http,
            image: deps.image,
            clock: deps.clock,
            ids: deps.ids,
            random: deps.random,
            logger: deps.logger,
            requestTextWithModel: (model, messages) => getEngine(session).requestTextWithUnifiedModel(model, messages),
            loadActiveLorebook: async () => (await getEngine(session).loadLorebookPrompt()).actives.map((a) => a.prompt),
            getPersonaPrompt: () => getEngine(session).selection.personaPrompt(),
            notifyDatabaseChanged: () => server.sessions.notifyDatabaseChanged('characters'),
            markDatabaseChanged: () => server.markDatabaseChanged(session),
            alertError: (msg) => session.dialog.alertError(msg),
        }),
        // 원본 DefaultChatScreen.svelte:450-504 (canvas 로 그려 내려받기). 서버는 그림을 그릴 수 없어 아직 연결하지 못했다.
        async screenShot() {
            throw new NotConnectedError('채팅 화면 캡처(원본 DefaultChatScreen.svelte:450-504)')
        },
        // 원본 Chats.svelte:188-195 (chatBody.firstElementChild 를 맨 위로 맞춘다). 메시지 목록의 첫 메시지 요소를 찾는다.
        scrollToLatestMessage(session) {
            const latest = '.default-chat-screen .chat-message-container:first-child'
            createBrowserPorts(server, session).actions.elementOps([{ target: { selector: latest }, op: 'scrollIntoView', behavior: 'instant', block: 'start' }], { waitMs: 0 })
                .catch((error) => deps.logger.debug('최신 메시지로 스크롤 실패', error))
        },
        // 원본 DefaultChatScreen.svelte:74-136. 대상 메시지를 찾아 맞추고 2초 동안 테두리로 강조한다.
        // 원본은 그 앞에 그림이 읽히기를 기다렸다(4초). 서버는 그림 읽기를 기다리지 않는다(아직 옮기지 않은 차이).
        async scrollToMessage(session, index) {
            const selector = `[data-chat-index="${index}"]`
            const ring = ['ring-2', 'ring-blue-500']
            const browser = createBrowserPorts(server, session).actions
            const found = await browser.elementOps([
                { target: { selector }, op: 'scrollIntoView', behavior: 'instant', block: 'start' },
                { target: { selector }, op: 'addClass', classes: ring },
            ], { waitMs: 5000 })
            if (!found) {
                return
            }
            await deps.timers.sleep(2000)
            await browser.elementOps([{ target: { selector }, op: 'removeClass', classes: ring }], { waitMs: 0 })
        },
    }
    registerChatScreensActions(registry, chatScreenDeps)

    // 채팅 목록: 사이드바와 같은 채팅 사용 사례·내보내기·가져오기를 쓴다
    const chatListDeps: ChatListActionDeps = {
        logger: deps.logger,
        getDatabase: getDb,
        getLanguage: () => server.getLanguage(),
        ids: deps.ids,
        changeChatTo: (session, index) => chatOf(session).changeChatTo(index),
        exportChat: exportChatOf,
        importChat: importChatOf,
    }
    registerChatListActions(registry, chatListDeps)
    registerHypaV3MemoryActions(registry, {
        getDatabase: getDb,
        logger: deps.logger,
        resummarize: (session, oaiMessages) => getEngine(session).summarizeHypaV3(oaiMessages),
    })
    registerPopupEditorActions(registry)
    registerBookmarkListActions(registry, {
        getDatabase: getDb,
        getLanguage: () => server.getLanguage(),
    })
    registerGridCatalogActions(registry, {
        logger: deps.logger,
        clock: deps.clock,
        getDatabase: getDb,
        getLanguage: () => server.getLanguage(),
        changeChar: (session, index, reseter) => changeChar(changeCharDepsOf(session), index, { reseter }),
        requestFullEncoderReload: () => server.markDatabaseChanged(),
    })
    registerCustomSidebarConfigActions(registry, {
        getDatabase: getDb,
        getLanguage: () => server.getLanguage(),
        ids: deps.ids,
        catalogs: createSettingCatalogs(),
    })
    registerEasyPanelActions(registry, {
        logger: deps.logger,
        getDatabase: getDb,
    })
    registerChatBindingActions(registry, {
        getDatabase: getDb,
    })

    // 원본 changeLanguage(code)(reference/src/lang/index.ts:13)는 전역 언어를 바꾼다. 이 서버는 언어 표를 늘 DB 의 language 로 읽으므로(getLanguage, envOf)
    // 처리 동작이 DB.language 를 고치는 것으로 충분하다. 다음에 그리는 화면은 그 값으로 글을 고른다. 그래서 따로 할 일이 없고, 이 함수는 그 사실을 이름으로 남긴다.
    // 시험: src/main.test.ts '첫 화면 흐름' 에서 한국어를 고른 뒤 다음 단계의 글이 한국어로 바뀌는지 본다.
    const keepLanguageInDatabase = (_code: string): void => {}
    // 처음 설정 창: 언어 표는 늘 DB 의 language 로 읽으므로 바꿀 전역이 없다(envOf 와 같다). 글 테마는 세션마다 그 세션의 뿌리 요소에 적는다.
    registerWelcomeRisuActions(registry, {
        getDatabase: getDb,
        changeLanguage: keepLanguageInDatabase,
        sleep: (ms) => deps.timers.sleep(ms),
        // DB 의 글 테마 설정은 모든 세션이 같다. 처음 설정이 끝나면 살아 있는 모든 세션의 뿌리 요소를 맞춘다.
        updateTextThemeAndCSS: () => {
            for (const session of server.sessions.list()) {
                themeOf(session).updateTextThemeAndCSS()
            }
        },
    })

    const settingDeps: SettingActionDeps = {
        logger: deps.logger,
        getDatabase: getDb,
        getLanguage: () => server.getLanguage(),
        getModelInfo: (id) => engines.catalog.getModelInfo(id as string),
        getEnv: envOf,
        clock: deps.clock,
        ids: deps.ids,
        assets,
        blobStore: deps.blobStore,
        image: deps.image,
        sleep: (ms) => deps.timers.sleep(ms),
        remote: { openrouter: engines.remote.openrouter, nanoGPT: engines.remote.nanoGPT, ollama: engines.remote.ollama },
        getHttp: (session) => getEngine(session).http,
        testUnifiedModel: (session, model) => getEngine(session).testUnifiedModel(model),
        getTokenCounters: (session) => {
            const { tokenizer } = getEngine(session)
            return { tokenize: tokenizer.tokenize, tokenizeAccurate: tokenizer.tokenizeAccurate }
        },
        presetTemplate: server.presetTemplate,
        backup: {
            localBackupDeps: () => server.localBackupDeps(),
            openBackupSink,
            pickBackupSource,
            loadInternalBackup: async (session) => {
                await loadInternalBackup({
                    blobStore: deps.blobStore,
                    kv: server.kv,
                    db: server.db,
                    presetTemplate: server.presetTemplate,
                    dialog: session.dialog,
                    logger: deps.logger,
                    clientInfo: session.clientInfo(),
                })
            },
            cleanColdStorage: async (session) => {
                await cleanColdStorage({ pluginStorage: engines.pluginStorage, store: engines.coldStore, dialog: session.dialog, logger: deps.logger }, getDb())
            },
        },
        browser: {
            applyColorScheme: (session, colorScheme) => themeOf(session).applyColorScheme(colorScheme),
            notificationPermission: {
                query: (session) => createBrowserPorts(server, session).actions.getNotificationPermission(),
                request: (session) => createBrowserPorts(server, session).actions.requestNotificationPermission(),
            },
        },
        getFetchLogs: () => server.fetchLog.getFetchLogs(),
        // 원본: location.protocol. 서버를 연 주소의 protocol 이다.
        protocolOf: () => new URL(deps.getPageUrl()).protocol,
        module: {
            cardImport: cardImportOf,
            cardExport: cardExportOf,
            importMcpModule: (session) => createImportMcpModule({
                userDialog: session.dialog,
                ids: deps.ids,
                getDatabase: getDb,
                getMCPMeta: (additionalMCPs) => getEngine(session).tools.manager.getMCPMeta(additionalMCPs),
                logger: deps.logger,
            })(),
        },
        plugins: plugins.host,
    }
    return registerSettingActions(registry, settingDeps)
}
