// 조립(createApp)이 받는 것과 내주는 것의 모양.
//
// app 계층은 adapters·view·web 을 가져다 쓸 수 없다. 그래서 Node 구현이 필요한 것(HTTP, 토크나이저 파일, 이미지, jsdom, Lua, 플러그인 프로세스)은
// 만들어진 것을 deps 로 받고, 화면 그리기와 HTTP 서버를 잇는 일은 src/main.ts 가 한다.
import type { Database } from '../../domain/database'
import type { RequestExternalClients } from '../../engine/llm/request/deps'
import type { HtmlDocumentCodec } from '../../engine/translate/types'
import type { BlobStore } from '../../ports/blobStore'
import type { BrowserActions, BrowserPickedFile } from '../../ports/browserActions'
import type { Clock } from '../../ports/clock'
import type { HtmlDomElement, HtmlDomWindow } from '../../ports/htmlDom'
import type { HttpClient, HttpClientHooks } from '../../ports/http'
import type { IdGenerator } from '../../ports/id'
import type { ImageProcessor } from '../../ports/image'
import type { Logger } from '../../ports/logger'
import type { LuaFactoryProvider } from '../../ports/luaRuntime'
import type { LuaLibrarySource } from '../../ports/luaLibrary'
import type { PdfTextExtractor } from '../../ports/pdf'
import type { PluginSandbox, PluginSandboxLauncher } from '../../ports/pluginSandbox'
import type { RandomSource } from '../../ports/random'
import type { StrongBanCache } from '../../ports/strongBanCache'
import type { TokenizerBackends } from '../../ports/tokenizer'
import type { LanguageTable } from '../../shared/lang'
import type { LocalBackupDeps } from '../backup/types'
import type { ChatUseCases } from '../chat'
import type { ActionRegistry } from '../session/actions'
import type { Session } from '../session/session'
import type { SessionManager } from '../session/sessionManager'
import type { AppViewServices } from './viewServices'

// 원본의 브라우저에서만 되는 일을 하는 연결(web 계층의 BrowserBridge 와 같은 모양. app 은 web 을 가져다 쓸 수 없어 모양을 다시 적는다).
// 연결된 브라우저가 없으면 예외를 던진다.
export interface BrowserLink extends Omit<BrowserActions, 'pickFiles'> {
    isConnected(): boolean
    playAudio(audio: Uint8Array, mimeType: string, options?: { volume?: number }): Promise<void>
    speak(text: string, voiceName: string | undefined): Promise<void>
    stopAudio(): void
    getVoiceNames(): Promise<string[]>
    // 알림을 띄웠으면 true
    notify(title: string, options?: { body?: string, icon?: string }): Promise<boolean>
    startDownload(file: { name: string, mimeType: string, bytes: Uint8Array }): void
    openUrl(url: string): void
    // 브라우저가 파일 고르기를 열고 고른 파일을 올리면 돌려준다(거르지 않는다. 확장자로 거르는 것은 browserPorts 의 pickFiles). 취소하면 빈 배열.
    pickFiles(options?: { accept?: string, multiple?: boolean }): Promise<BrowserPickedFile[]>
}

// 세션 id 로 그 세션의 브라우저 연결을 찾는다(연결이 하나도 없어도 객체는 돌려주고, 쓰면 던진다).
export type BrowserLinkResolver = (sessionId: string) => BrowserLink

// HTTP 클라이언트를 만든다(구현: adapters/http/nodeHttpClient). 요청 기록·본문 가로채기는 조립이 만들어 넘긴다.
export interface HttpClientFactoryOptions extends HttpClientHooks {
    getSettings: () => { usePlainFetch: boolean }
    // 입력을 보낸 브라우저의 주소(원본 서버가 x-forwarded-for 에 넣던 값)
    forwardedFor?: string
    logger?: Logger
}
export type HttpClientFactory = (options: HttpClientFactoryOptions) => HttpClient

// 화면이 읽는 서버 설정(원본에서 빌드 때 정해지던 값). 모양은 src/view/core/context.ts 의 ViewConfig 와 같다(app 은 view 를 가져다 쓸 수 없다).
export interface AppConfig {
    // 원본: import.meta.env.VITE_RISU_LEGAL_CONFIGURED || globalThis.__RISU_LEGAL_CONFIGURED__
    legalConfigured: boolean
    // 원본: reference/version.json 의 버전. CBS 의 {{risu_version}} 에 쓰인다.
    appVersion: string
}

export interface AppDeps {
    // 앱 데이터(세이브, 에셋, 보관). 로그인 정보는 여기에 두지 않는다.
    blobStore: BlobStore
    clock: Clock
    ids: IdGenerator
    random: RandomSource
    logger: Logger
    timers: {
        every(ms: number, fn: () => void): () => void
        sleep(ms: number): Promise<void>
        yieldTurn(): Promise<void>
        setTimeout(fn: () => void, ms: number): unknown
        clearTimeout(handle: unknown): void
    }
    config: AppConfig
    // 에셋·인레이를 브라우저가 받아 갈 주소를 만든다(원본 getFileSrc 의 서비스 워커 경로, blob: 주소 자리). 구현은 웹 계층의 경로 표(ROUTES)를 아는 main.ts 가 한다.
    mediaUrl: { asset(key: string): string, inlay(id: string): string }
    // 원본: location.href(플러그인이 상대 주소의 기준으로 쓴다). 서버를 연 주소이다.
    getPageUrl(): string
    createHttpClient: HttpClientFactory
    // 원본이 브라우저의 fetch, WebSocket, Ollama 클래스를 직접 쓰던 자리(구현: adapters)
    external: RequestExternalClients
    // 원본의 브라우저 기본 fetch(우회 길을 타지 않는 요청). 이미지 생성, TTS 가 쓴다.
    plainFetch: (url: string, init?: any) => Promise<Response>
    // 원본: crypto.subtle (Google 서비스 계정 서명)
    subtle: SubtleCrypto
    tokenizerBackends: TokenizerBackends
    strongBanCache: StrongBanCache
    // 본문 렌더(DOMPurify)가 올라타는 DOM. 서버에 하나만 만들어 쓴다.
    createHtmlWindow: () => HtmlDomWindow
    htmlCodec: HtmlDocumentCodec
    image: ImageProcessor
    pdf: PdfTextExtractor
    // 원본: new DOMParser().parseFromString(xml, 'text/xml').getElementsByTagName('*') 의 각 요소 textContent(문서 순서). 구현은 adapters 의 DOM 파서 위에서 main.ts 가 한다.
    extractXmlNodeTexts(xml: string): string[]
    // 원본: new DOMParser().parseFromString(글, 'text/html').body (reference/src/lib/ChatScreens/Chat.svelte:297-298). 구현은 main.ts 가 jsdom 창 위에서 한다.
    parseHtmlBody(text: string): HtmlDomElement
    // 사용자 글 정화에서 지울 화면 규약 속성 이름. 목록의 기준은 src/view/core 의 USER_CONTENT_STRIP_ATTRS 이고 main.ts 가 넘긴다(app 은 view 를 가져다 쓸 수 없다).
    userContentStripAttrs: readonly string[]
    // 원본 fetch('/none.webp') 의 바이트(대표 그림이 없는 캐릭터·모듈을 내보낼 때 쓴다). 구현은 main.ts 가 resources/none.webp 를 읽는다.
    getNoneImage(): Promise<Uint8Array>
    // 원본 new Audio(sendSound) 의 보내기 소리(reference/src/etc/send.mp3)의 바이트. 구현은 main.ts 가 resources/public/send.mp3 를 읽는다.
    getSendSound(): Promise<Uint8Array>
    // 떠 있는 창(PopupList)에 그릴 수 있는 이름인지. 구현은 src/view/UI/PopupList.ts 의 hasPopupContent 이고 main.ts 가 넘긴다(app 은 view 를 가져다 쓸 수 없다).
    hasPopupContent(name: string): boolean
    luaFactories: LuaFactoryProvider
    luaLibraries: LuaLibrarySource
    pluginLauncher: PluginSandboxLauncher
}

export interface App {
    readonly sessions: SessionManager
    readonly actions: ActionRegistry
    readonly config: AppConfig
    // 서버에 하나인 DB. 읽기 전이면 undefined.
    getDatabase(): Database | undefined
    getLanguage(): LanguageTable
    // 세션 하나의 채팅 화면 사용 사례(보내기, 다시 만들기, 멈추기, 번역, 소리, 파일 보내기 등). 세션마다 한 번 만들어 둔다. 채팅 화면의 동작 등록이 이것을 쓴다.
    chatUseCases(session: Session): ChatUseCases
    // 세션 하나가 쓰는 화면용 기능(선택된 캐릭터·채팅은 그 세션 것이다)
    services(session: Session): AppViewServices
    // 웹 서버가 만들어진 뒤 브라우저 연결을 찾는 방법을 알려 준다. 알려 주기 전에는 모든 세션이 '연결된 브라우저 없음'이다.
    attachBrowser(resolver: BrowserLinkResolver): void
    // DB 를 읽고 저장 반복·플러그인을 시작한다. 한 번만 한다. 실패해도 던지지 않고 알린다(원본 loadData 와 같다).
    start(): Promise<void>
    // 저장을 마치고 플러그인 프로세스를 끝낸다.
    shutdown(): Promise<void>
    // 인레이 하나의 바이트와 종류(웹 계층이 /_/inlay/<id> 로 내준다). 없으면 null.
    readInlay(id: string): Promise<{ bytes: Uint8Array, type: string } | null>
    // DB 에 든 플러그인을 다시 싣는다(원본 loadPlugins). 
    reloadPlugins(): Promise<void>
    // 화면을 처음 그리기 직전(로그인한 세션의 페이지를 불러올 때) 부른다. 등록된 open 동작(사이드바, 캐릭터 설정)만 부른다.
    openScreen(session: Session): Promise<void>
    // 이 앱이 띄운 플러그인 프로세스의 수(시험과 끝내기 확인용)
    pluginProcessCount(): number
    // 로컬 백업을 불러오는 쪽이 받는 것(ServerContext.localBackupDeps 와 같다). reloadApp 은 저장기를 멈췄다 다시 시작하며 앱을 처음부터 다시 불러온다.
    localBackupDeps(): LocalBackupDeps
}

export type { PluginSandbox }
