// 세션 하나의 채팅 화면 사용 사례(src/app/chat)를 만든다. 원본 reference/src/lib/ChatScreens 가 전역에서 읽던 것을 이 세션의 것으로 묶어 넘긴다.
// 조립 방법은 AGENTS.md "연결할 때 지킬 것"을 따른다:
//  - 선택된 캐릭터·채팅은 세션의 스토어에서 읽는다(사용 사례가 session.stores.selectedCharID 를 읽는다).
//  - sendChat 은 세션 엔진의 것(reloadKeys 를 올리고 같은 자리에서 DB 바뀜 알림을 부른다)을 그대로 넘긴다. 스트리밍 중간 결과가 화면에 나오는 길이다.
//  - prereroller 는 sendChat 이 addRerolls 로 적는 것과 같은 객체다(parts.prereroller).
//  - 요청 중단은 사용 사례(abortChat)가 정해진 DOMException 문구로 한다.
//  - 도구 호출 뒤의 저장과 화면 갱신은 세션 엔진의 도구 연결이 한다(sessionTools.ts).
//
// 세션 엔진(sessionEngine.ts)의 chatParts(chatParts.ts 의 SessionChatParts)를 받아 쓴다.
import { preLoadChat } from '../../engine/coldstorage/archive'
import { postChatFile } from '../../engine/inlay/chatFiles'
import type { ChatFileDeps, ChatFileInput } from '../../engine/inlay/chatFiles'
import type { HtmlDomWindow } from '../../ports/htmlDom'
import { createChatUseCases } from '../chat'
import type { ChatUseCases } from '../chat'
import { createIllustrationService } from '../illustration/service'
import type { Session } from '../session/session'
import type { SessionChatParts } from './chatParts'
import type { ServerContext } from './context'
import { playSendSound } from './browserPorts'
import type { ServerEngines } from './serverEngines'
import type { SessionEngine } from './sessionEngine'

// 원본: reference/src/lib/ChatScreens/DefaultChatScreen.svelte, Chat.svelte, Chats.svelte, Suggestion.svelte, PartialEditController.svelte 의 핸들러들이 부르던 전역을 이 세션으로 묶는다
export function createSessionChatUseCases(
    server: ServerContext,
    engines: ServerEngines,
    session: Session,
    engine: SessionEngine,
    parts: SessionChatParts,
): ChatUseCases {
    const { deps } = server
    const getDb = () => server.getDb()
    const { translator, tts } = engine.media

    // 부분 수정이 렌더된 조각을 글로 바꿀 때 쓰는 DOM. 서버에 하나를 만들어 이 세션이 계속 쓴다.
    let htmlWindow: HtmlDomWindow | undefined

    // 원본 postChatFile 은 query 가 글이면 파일 고르기 창을 띄운다. 서버는 창을 띄울 수 없으므로 브라우저가 고른 파일을 받아 그대로 돌려준다.
    const fileDeps = (picked: ChatFileInput[] | null): ChatFileDeps => ({
        selectMultipleFile: async () => picked,
        postInlayAsset: (img) => engines.inlayStore.postInlayAsset(img),
        createFileIndex: parts.createFileIndex,
        logger: deps.logger,
        extractPdfText: (data) => deps.pdf.extractPdfText(data),
        extractXmlNodeTexts: parts.extractXmlNodeTexts,
        getCurrentChat: () => engine.selection.chat(),
        resetDoingChat: () => session.stores.doingChat.set(false),
        sendChat: (n) => engine.sendChat(n),
        downloadFile: async (name, data) => {
            server.browserOf(session.id).startDownload({ name, mimeType: 'application/octet-stream', bytes: new TextEncoder().encode(data) })
        },
    })

    return createChatUseCases({
        session,
        getDb,
        getLanguage: () => server.getLanguage(),
        clock: deps.clock,
        ids: deps.ids,
        random: deps.random,
        sleep: deps.timers.sleep,
        logger: deps.logger,

        sendChat: engine.sendChat,
        prereroller: parts.prereroller,
        processScript: async (char, data, mode, cbs) => (await engine.processScriptFull(char, data, mode, -1, cbs)).data,
        runTrigger: parts.triggerRunner.runTrigger,
        processMultiCommand: parts.triggerRunner.processMultiCommand,
        runLuaInteractionTrigger: (type, char, triggerKey, meta) =>
            engines.getLuaRuntime().runLuaInteractionTrigger(type, char, triggerKey, meta, parts.luaEnv()),
        requestChatData: engine.requestChatData,
        translate: translator.translate,
        isExpTranslator: translator.isExpTranslator,
        getLLMCache: translator.getLLMCache,
        setLLMCache: translator.setLLMCache,
        parseMarkdown: (data, charArg, mode, chatID, cbsConditions) =>
            engine.renderer.renderer.parseMarkdown(engine.renderer.ctx, data, charArg as never, mode, chatID, cbsConditions),
        sayTTS: tts.sayTTS,
        stopTTS: tts.stopTTS,
        postChatFile: (query, picked) => postChatFile(fileDeps(picked), query),
        preLoadChat: (characterIndex, chatIndex) =>
            preLoadChat({ store: engines.coldStore, clock: deps.clock, logger: deps.logger }, getDb(), characterIndex, chatIndex),
        htmlWindow: () => (htmlWindow ??= deps.createHtmlWindow()),
        getUserName: engine.selection.userName,
        // 원본 DefaultChatScreen.svelte:326-329. 재생 실패는 무시한다(playSendSound 가 기록만 남긴다).
        playSendSound: () => playSendSound(server, session),
        // 스트리밍 중간 결과와 오래 걸리는 처리 중간 변화가 화면에 나오는 길(세션 관리자의 알림 함수)
        notifyDatabaseChanged: () => server.sessions.notifyDatabaseChanged('characters'),
        markDatabaseChanged: () => server.markDatabaseChanged(session),
        onAutoIllustrate: (charIndex, chatPage, messageIndex) => createIllustrationService({
            getDb,
            blobStore: deps.blobStore,
            http: engine.http,
            image: deps.image,
            clock: deps.clock,
            ids: deps.ids,
            random: deps.random,
            logger: deps.logger,
            requestTextWithModel: (model, messages) => engine.requestTextWithUnifiedModel(model, messages),
            loadActiveLorebook: async () => (await engine.loadLorebookPrompt()).actives.map((a) => a.prompt),
            getPersonaPrompt: () => engine.selection.personaPrompt(),
            notifyDatabaseChanged: () => server.sessions.notifyDatabaseChanged('characters'),
            markDatabaseChanged: () => server.markDatabaseChanged(session),
        }).generateForMessage(charIndex, chatPage, messageIndex, { auto: true }),
    })
}
