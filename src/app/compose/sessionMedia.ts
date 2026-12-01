// 음성 합성(TTS)과 번역을 이 세션으로 묶는다.
import { resolveUnifiedModelUrl, resolveUnifiedSlotModel } from '../../domain/unifiedModel'
import { parseChatML } from '../../engine/prompt/chatML'
import type { RequestChatData } from '../../engine/contracts/llmRequest'
import type { RisuChatParser } from '../../engine/contracts/cbs'
import type { TranslateService } from '../../engine/contracts/translate'
import type { TtsService } from '../../engine/contracts/tts'
import { createRegexScriptProcessor } from '../../engine/regex/scripts'
import type { RegexScriptContext } from '../../engine/regex/types'
import { createTranslator } from '../../engine/translate/createTranslator'
import { createTTS } from '../../engine/tts'
import type { TtsDatabase } from '../../engine/tts/types'
import type { HttpClient } from '../../ports/http'
import type { Session } from '../session/session'
import { playSendSound } from './browserPorts'
import type { BrowserPorts } from './browserPorts'
import type { ServerContext } from './context'
import type { SessionRenderer } from './sessionRenderer'
import type { Selection } from './selection'
import type { ServerEngines } from './serverEngines'

export interface SessionMedia {
    tts: TtsService
    translator: TranslateService
}

export function createSessionMedia(
    server: ServerContext,
    engines: ServerEngines,
    session: Session,
    selection: Selection,
    http: HttpClient,
    requestChatData: RequestChatData,
    parseCbs: RisuChatParser,
    regexProcessor: ReturnType<typeof createRegexScriptProcessor>,
    regexCtx: RegexScriptContext,
    renderer: SessionRenderer,
    browser: BrowserPorts,
): SessionMedia {
    const { deps } = server
    const getDb = () => server.getDb()

    const translator = createTranslator({
        getDatabase: () => getDb(),
        getSelectedCharacter: () => getDb().characters?.[selection.selectedCharID()],
        isDoingChat: () => session.stores.doingChat.get(),
        clock: deps.clock,
        sleep: deps.timers.sleep,
        get clientInfo() { return session.clientInfo() },
        getUserAgent: () => session.clientInfo().userAgent ?? '',
        http,
        dialog: session.dialog,
        logger: deps.logger,
        blobStore: deps.blobStore,
        requestChatData,
        parseCbs,
        parseChatML: (data) => parseChatML({ chatParser: parseCbs }, data),
        getModuleRegexScripts: selection.moduleRegexScripts,
        processScriptFull: (char, data, mode, chatID) => regexProcessor.processScriptFull(regexCtx, char as never, data, mode, chatID) as never,
        applyMarkdownToNode: (node) => renderer.renderer.applyMarkdownToNode(renderer.ctx, node),
        htmlCodec: deps.htmlCodec,
        // 원본 translator.ts:293-296 (번역 끝 알림 소리, send.mp3). 재생 실패는 무시한다.
        playTranslateEndSound: () => playSendSound(server, session),
    })

    // createTTS 는 ctx 를 펼쳐 복사하므로 getter 로는 지금 DB 를 읽을 수 없다. 읽을 때마다 지금 DB 의 값을 돌려주는 객체를 넘긴다(DB 를 읽기 전에도 만들 수 있고, 백업을 되살려 DB 객체가 바뀌어도 맞다).
    const liveDb = new Proxy({} as TtsDatabase, {
        get: (_target, key) => {
            const db = getDb()
            if (key === 'voicevoxUrl') {
                const unified = resolveUnifiedSlotModel(db, 'tts')
                if (unified?.format === 'voicevox') {
                    return resolveUnifiedModelUrl(unified)
                }
            }
            return Reflect.get(db, key)
        },
    })
    const tts = createTTS(
        {
            db: liveDb,
            getCurrentCharacter: () => selection.character(),
            dialog: session.dialog,
            http,
            plainFetch: deps.plainFetch as never,
            player: browser.audio,
            translator: { runTranslator: translator.runTranslator, translateVox: translator.translateVox },
            getLanguage: () => server.getLanguage(),
            loadAsset: (id) => engines.loadAsset(id),
            sleep: deps.timers.sleep,
            logger: deps.logger,
        },
        engines.ttsHooks,
    )

    return { tts, translator }
}
