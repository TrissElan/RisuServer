// 조립. 무엇이든 가져다 쓸 수 있는 유일한 파일이다(AGENTS.md "구조").
// 설정을 읽고, 어댑터를 만들고, createApp(엔진 조립), 화면 그리기(src/view 의 App), 동작 등록부, createWebServer 를 이어 서버를 띄운다.
//
// 설정(환경 변수 / 실행 인자). 원본 Node 서버(reference/server/node/server.cjs)가 읽는 이름은 같은 이름을 쓴다.
//   PORT                          포트. 기본 6001(원본: server.cjs:1575)                          --port <n>
//   TRUST_PROXY                   앞에 있는 프록시. 숫자(0 이 아닌 값)면 그 수, 아니면 글 그대로('loopback', '10.0.0.0/8,127.0.0.1', 'true' 등)(원본: server.cjs:5-7)  --trust-proxy <값>
//                                 글의 뜻을 풀고 잘못된 값을 걸러 내는 것은 웹 계층이 서버를 만들 때 한다(src/web/http/trustProxy.ts)
//   VITE_RISU_LEGAL_CONFIGURED    TRUE 이면 약관 화면 없이 시작(원본: server.cjs:645)
// 이 프로젝트에서 새로 정한 이름:
//   RISU_SAVE_DIR                 저장 폴더. 기본은 프로젝트의 save/                                --save-dir <경로>
//   RISU_HOST                     듣는 주소. 기본은 모든 주소                                       --host <주소>
//   RISU_SSL_DIR                  server.key, server.crt 가 든 폴더. 있으면 HTTPS 로 연다(원본: server.cjs:47, 1473-1495)  --ssl-dir <경로>
//   RISU_DISABLE_AUTH             TRUE 이면 자체 비밀번호 인증을 생략한다(앞단 리버스 프록시 인증 사용 시)  --disable-auth
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createNodeHttpClient } from './adapters/http/nodeHttpClient'
import { createSharpImageProcessor } from './adapters/image/sharpImageProcessor'
import { createLuaLibraryFiles } from './adapters/lua/luaLibraryFiles'
import { createWasmoonFactoryProvider } from './adapters/lua/wasmoonFactory'
import { createPdfjsTextExtractor } from './adapters/pdf/pdfjsTextExtractor'
import { createNodePluginSandboxLauncher } from './adapters/plugin/nodePluginSandbox'
import { createJsdomWindow } from './adapters/render/jsdomWindow'
import { createFileBlobStore } from './adapters/storage/fileBlobStore'
import {
    createConsoleLogger,
    createJsdomHtmlCodec,
    createMathRandom,
    createNamedFileStore,
    createNodeExternalClients,
    createPlainFetch,
    createSubtleCrypto,
    createSystemClock,
    createSystemTimers,
    createUuidGenerator,
} from './adapters/system'
import { createMemoryStrongBanCache } from './adapters/tokenizer/memoryStrongBanCache'
import { createNodeTokenizerBackends, tokenizerFilesFromRoot } from './adapters/tokenizer/nodeTokenizerBackends'
import { createApp } from './app/compose'
import type { App } from './app/compose'
import { appVer } from './domain/version'
import type { Clock } from './ports/clock'
import type { Logger } from './ports/logger'
import type { Session } from './app/session/session'
import { applyAppRouteToSession, parseAppRoute, routePathOfSession } from './app/session/route'
import { BrowserBuffer } from './shared/browserBuffer'
import { languageFor } from './shared/lang'
import { App as AppView } from './view/App'
import { hasPopupContent } from './view/UI/PopupList'
import { USER_CONTENT_STRIP_ATTRS, createRegionRegistry, createViewContext } from './view/core'
import type { Html } from './view/core'
import type { HtmlDomElement } from './ports/htmlDom'
import { ROUTES, createWebServer } from './web'
import type { SessionScreen, WebServer } from './web'

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

export interface ServerOptions {
    port: number
    host?: string
    saveDir: string
    // 원본 server.cjs:5-7 그대로: 숫자로 읽히고 0 이 아니면 숫자, 아니면 글
    trustProxy?: number | string
    legalConfigured: boolean
    sslDir?: string
    disableAuth?: boolean
    logger: Logger
    // 켜져 있으면 SIGINT·SIGTERM 에서 저장을 마치고 끝낸다
    handleSignals: boolean
}

// 원본: reference/server/node/server.cjs:5-7 (app.set('trust proxy', Number(v) || v))
function parseTrustProxy(value: string | undefined): number | string | undefined {
    return value ? (Number(value) || value) : undefined
}

function argValue(argv: readonly string[], name: string): string | undefined {
    const index = argv.indexOf(name)
    if (index !== -1 && index + 1 < argv.length) {
        return argv[index + 1]
    }
    const prefix = `${name}=`
    const joined = argv.find((arg) => arg.startsWith(prefix))
    return joined ? joined.slice(prefix.length) : undefined
}

// 환경 변수와 실행 인자에서 설정을 읽는다(실행 인자가 먼저).
export function readServerOptions(env: NodeJS.ProcessEnv, argv: readonly string[], logger: Logger): ServerOptions {
    const port = Number(argValue(argv, '--port') ?? env.PORT ?? 6001)
    const sslDir = argValue(argv, '--ssl-dir') ?? env.RISU_SSL_DIR
    return {
        port: Number.isFinite(port) ? port : 6001,
        host: argValue(argv, '--host') ?? env.RISU_HOST,
        saveDir: path.resolve(argValue(argv, '--save-dir') ?? env.RISU_SAVE_DIR ?? path.join(projectRoot, 'save')),
        trustProxy: parseTrustProxy(argValue(argv, '--trust-proxy') ?? env.TRUST_PROXY),
        legalConfigured: env.VITE_RISU_LEGAL_CONFIGURED?.trim().toUpperCase() === 'TRUE',
        sslDir: sslDir ? path.resolve(sslDir) : undefined,
        disableAuth: argv.includes('--disable-auth') || env.RISU_DISABLE_AUTH?.trim().toUpperCase() === 'TRUE',
        logger,
        handleSignals: true,
    }
}

// 원본: reference/server/node/server.cjs:1473-1495 (getHttpsOptions). 파일이 없으면 HTTP 로 연다.
async function readTls(sslDir: string | undefined, logger: Logger): Promise<{ key: string, cert: string } | undefined> {
    if (!sslDir) {
        return undefined
    }
    try {
        const [key, cert] = await Promise.all([
            readFile(path.join(sslDir, 'server.key'), 'utf8'),
            readFile(path.join(sslDir, 'server.crt'), 'utf8'),
        ])
        return { key, cert }
    } catch (error) {
        logger.error('[Server] SSL setup errors:', (error as Error).message)
        logger.info('[Server] Start the server with HTTP instead of HTTPS...')
        return undefined
    }
}

// 원본: new DOMParser().parseFromString(xml, 'text/xml').getElementsByTagName('*') 의 각 요소 textContent (reference/src/ts/process/files/multisend.ts:160-166)
// 브라우저의 DOMParser 자리는 jsdom 이 같은 클래스를 낸다(adapters 의 jsdom 창).
function createXmlNodeTextExtractor(): (xml: string) => string[] {
    interface XmlNode { textContent: string | null }
    interface XmlWindow { DOMParser: new () => { parseFromString(source: string, type: string): { getElementsByTagName(name: string): ArrayLike<XmlNode> } } }
    let window: XmlWindow | undefined
    return (xml) => {
        window ??= createJsdomWindow() as unknown as XmlWindow
        const doc = new window.DOMParser().parseFromString(xml, 'text/xml')
        return Array.from(doc.getElementsByTagName('*'), (node) => node.textContent as string)
    }
}

// 원본: new DOMParser().parseFromString(글, 'text/html').body (reference/src/lib/ChatScreens/Chat.svelte:297-298)
// 창은 createXmlNodeTextExtractor 와 같이 jsdom 창을 쓴다(ports 의 HtmlDomWindow 모양에는 DOMParser 가 없어 여기서 그 클래스를 꺼내 쓴다).
function createHtmlBodyParser(): (text: string) => HtmlDomElement {
    interface HtmlBodyWindow { DOMParser: new () => { parseFromString(source: string, type: string): { body: HtmlDomElement } } }
    let window: HtmlBodyWindow | undefined
    return (text) => {
        window ??= createJsdomWindow() as unknown as HtmlBodyWindow
        return new window.DOMParser().parseFromString(text, 'text/html').body
    }
}

// 세션 하나의 화면. 영역 목록(RegionRegistry)을 세션마다 하나 둔다. 규약은 src/view/core/region.ts 머리 주석.
// 아직 옮겨지지 않은 컴포넌트는 그 영역 내용만 안내 글로 그리고 기록에 남긴다(onNotMoved). 조용히 비우지 않는다.
function createScreenFactory(app: App, deps: { clock: Clock, logger: Logger }) {
    const rootId = 'App.svelte'
    return (session: Session): SessionScreen => {
        const registry = createRegionRegistry<Html>()
        const ctx = createViewContext({
            session,
            // 그릴 때마다 지금 DB 의 언어로 읽는다
            get language() {
                return languageFor(app.getDatabase()?.language ?? 'en')
            },
            clock: deps.clock,
            config: app.config,
            services: app.services(session),
            getDatabase: () => app.getDatabase(),
            regions: registry,
            onNotMoved: (name, id) => deps.logger.warn(`[화면] 아직 옮겨지지 않은 컴포넌트: ${name} (영역 ${id})`),
        })
        return {
            rootId,
            async renderRoot() {
                return (await AppView({}, ctx)).html
            },
            // 언어 표는 영역 의존에 없으므로 언어가 바뀌면 뿌리부터 다시 그린다
            affected(names) {
                if (names.includes('DBState') || names.includes('DBState.language')) {
                    return [rootId]
                }
                return registry.affected(names)
            },
            async render(id) {
                return (await registry.render(id))?.html ?? null
            },
        }
    }
}

export interface RunningServer {
    readonly app: App
    readonly web: WebServer
    readonly host: string
    readonly port: number
    // 시험과 기록용: 처음 비밀번호를 정할 때 쓰는 토큰(이미 정해졌으면 빈 글)
    setupToken(): string
    // 저장을 마치고, 플러그인 프로세스를 끝내고, 서버를 닫는다
    close(): Promise<void>
}

export async function startServer(options: ServerOptions): Promise<RunningServer> {
    const { logger } = options
    const clock = createSystemClock()
    const timers = createSystemTimers()
    const ids = createUuidGenerator()
    const random = createMathRandom()
    const blobStore = createFileBlobStore(options.saveDir)
    // 로그인 정보는 원본과 같은 이름 그대로 저장 폴더에 둔다(원본: server.cjs:59-62,84-88). fileBlobStore 의 keys() 는 16진수 이름만 키로 돌려주므로 백업에 섞이지 않는다.
    const authStore = createNamedFileStore(options.saveDir, ['__password', '__known_public_key_hashes.json'])
    let pageUrl = `http://localhost:${options.port}/`

    const app = createApp({
        blobStore,
        clock,
        ids,
        random,
        logger,
        timers,
        config: {
            legalConfigured: options.legalConfigured,
            appVersion: appVer,
        },
        mediaUrl: {
            // 에셋 키를 UTF-8 로 풀어 쓴 16진수(웹 계층이 같은 방식으로 되돌린다)
            asset: (key) => ROUTES.asset + BrowserBuffer.from(key, 'utf8').toString('hex'),
            inlay: (id) => ROUTES.inlay + encodeURIComponent(id),
        },
        getPageUrl: () => pageUrl,
        createHttpClient: (httpOptions) => createNodeHttpClient(httpOptions),
        external: createNodeExternalClients(),
        plainFetch: createPlainFetch(),
        subtle: createSubtleCrypto(),
        tokenizerBackends: createNodeTokenizerBackends(tokenizerFilesFromRoot(projectRoot)),
        strongBanCache: createMemoryStrongBanCache(),
        createHtmlWindow: createJsdomWindow,
        htmlCodec: createJsdomHtmlCodec(),
        image: createSharpImageProcessor(),
        pdf: createPdfjsTextExtractor(),
        extractXmlNodeTexts: createXmlNodeTextExtractor(),
        parseHtmlBody: createHtmlBodyParser(),
        // 사용자 글 정화에서 지울 속성(data-act 등). 목록의 기준은 src/view/core 하나다.
        userContentStripAttrs: USER_CONTENT_STRIP_ATTRS,
        // 원본 fetch('/none.webp'). 실행에 필요한 원본 파일은 resources/ 에서 읽는다(AGENTS.md 구조 > resources).
        getNoneImage: async () => new Uint8Array(await readFile(path.join(projectRoot, 'resources', 'none.webp'))),
        // 원본 new Audio(sendSound) 의 보내기 소리. 실행에 필요한 원본 파일은 resources/public 에 있다(정적 파일로도 내려간다).
        getSendSound: async () => new Uint8Array(await readFile(path.join(projectRoot, 'resources', 'public', 'send.mp3'))),
        hasPopupContent: (name) => hasPopupContent(name),
        luaFactories: createWasmoonFactoryProvider(),
        luaLibraries: createLuaLibraryFiles(path.join(projectRoot, 'resources', 'lua')),
        pluginLauncher: createNodePluginSandboxLauncher(),
    })

    const tls = await readTls(options.sslDir, logger)
    const web = createWebServer({
        port: options.port,
        host: options.host,
        tls,
        sessions: app.sessions,
        actions: app.actions,
        screen: createScreenFactory(app, { clock, logger }),
        // 페이지를 처음 그리기 직전(로그인한 세션만). 요청 주소(URL)를 세션에 반영하고 등록된 open 동작을 부른다.
        resolvePageRoute: (pathname) => parseAppRoute(pathname) !== null,
        onPageOpen: (session, pathname) => {
            const db = app.getDatabase()
            const parsed = pathname ? parseAppRoute(pathname) : null
            if (db && parsed) {
                applyAppRouteToSession(session, db, parsed)
            }
            void app.openScreen(session)
        },
        currentUrl: (session) => {
            const db = app.getDatabase()
            return db ? routePathOfSession(session, db) : '/'
        },
        media: {
            // 에셋 키만 받는다(웹 계층이 'assets/' 로 시작하는 키만 부르지만 여기서도 지킨다)
            readAsset: (key) => key.startsWith('assets/') ? blobStore.get(key) : Promise.resolve(null),
            readInlay: (id) => app.readInlay(id),
        },
        clientDir: path.join(projectRoot, 'client'),
        cssFile: path.join(projectRoot, 'dist', 'client', 'styles.css'),
        publicDir: path.join(projectRoot, 'resources', 'public'),
        // 원본 public/none.webp 는 resources/none.webp 에 있다(이미지 처리의 기본 그림과 같은 파일). 복사하지 않고 그 파일을 /none.webp 로 내려 준다.
        publicFiles: { '/none.webp': path.join(projectRoot, 'resources', 'none.webp') },
        authStore,
        clock,
        ids,
        random,
        logger,
        scheduler: timers,
        trustProxy: options.trustProxy,
        disableAuth: options.disableAuth,
    })
    app.attachBrowser((sessionId) => web.browser(sessionId))

    const listening = await web.listen()
    pageUrl = `${tls ? 'https' : 'http'}://localhost:${listening.port}/`
    // 서버를 먼저 열고 DB 를 읽는다(읽는 동안 화면은 로딩 글을 보인다)
    await app.start()

    let closing: Promise<void> | null = null
    const close = () => {
        closing ??= (async () => {
            await app.shutdown()
            await web.close()
        })()
        return closing
    }
    if (options.handleSignals) {
        const onSignal = () => {
            void close().then(() => process.exit(0), (error) => {
                logger.error('끝내는 중 오류', error)
                process.exit(1)
            })
        }
        process.once('SIGINT', onSignal)
        process.once('SIGTERM', onSignal)
    }

    return {
        app,
        web,
        host: listening.host,
        port: listening.port,
        setupToken: () => web.setupToken(),
        close,
    }
}

// 직접 실행했을 때만 서버를 띄운다(시험이 가져다 쓸 때는 띄우지 않는다)
const entry = process.argv[1]
if (entry && import.meta.url === pathToFileURL(entry).href) {
    const logger = createConsoleLogger()
    startServer(readServerOptions(process.env, process.argv.slice(2), logger)).catch((error) => {
        logger.error('[Server] Failed to start server :', error)
        process.exit(1)
    })
}
