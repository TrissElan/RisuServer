// 웹 서버가 밖에서 받는 것과 밖으로 내주는 것의 모양.
import type { ActionRegistry } from '../app/session/actions'
import type { Session } from '../app/session/session'
import type { SessionManager } from '../app/session/sessionManager'
import type { BlobStore } from '../ports/blobStore'
import type { BrowserActions } from '../ports/browserActions'
import type { Clock } from '../ports/clock'
import type { IdGenerator } from '../ports/id'
import type { Logger } from '../ports/logger'
import type { RandomSource } from '../ports/random'
import type { UploadedFile } from './protocol'

// 세션 하나의 화면. 구현은 src/view 와 영역 목록(RegionRegistry)을 쓰는 쪽(조립)이 만든다. 영역 규약은 src/view/core/region.ts 머리 주석이 유일한 글이다.
export interface SessionScreen {
    // 뿌리 영역의 id
    readonly rootId: string
    // 뿌리 영역을 처음부터 그린다. 영역 표시 주석을 포함한 HTML 이다. 영역 목록이 새로 채워진다.
    renderRoot(): Promise<string>
    // 바뀐 이름들로 다시 그릴 영역 id(바깥 영역만, 등록 순서). 구현은 RegionRegistry.affected
    affected(names: readonly string[]): string[]
    // 영역 하나의 새 내용(영역 표시 주석 제외). 모르는 id 면 null. 구현은 RegionRegistry.render
    render(id: string): Promise<string | null>
}

// 세션마다 화면 하나를 만든다(처음 쓸 때 한 번 부른다).
export type CreateSessionScreen = (session: Session) => SessionScreen

// 시간이 흘러야 하는 일(심장 박동, 세션 정리, 만료 정리, 동작 응답 마감)을 돌리는 곳. 웹 계층은 타이머를 직접 쓰지 않는다.
export interface Scheduler {
    // ms 마다 fn 을 부른다. 돌려준 함수를 부르면 멈춘다.
    every(ms: number, fn: () => void): () => void
    // ms 뒤에 fn 을 한 번 부른다. 돌려준 함수를 부르면 취소한다.
    after(ms: number, fn: () => void): () => void
}

export interface TlsOptions {
    key: string
    cert: string
}

export interface WebServerDeps {
    // 기본 6001(원본: reference/server/node/server.cjs:1575). 0 이면 비어 있는 포트를 고른다.
    port?: number
    // 기본은 모든 주소(원본이 주소를 정하지 않고 listen 한다)
    host?: string
    tls?: TlsOptions
    sessions: SessionManager
    actions: ActionRegistry
    screen: CreateSessionScreen
    // 페이지를 처음 그리기 직전에 부른다(로그인한 세션만). 조립이 주소 반영과 등록된 open 동작을 부른다. 실패해도 페이지는 그린다.
    onPageOpen?: (session: Session, pathname?: string) => void
    // GET 요청 경로가 앱 페이지 경로(/, /chat/:id, /realm, /settings 등)인지 판별한다. 없으면 '/' 만 페이지로 본다.
    resolvePageRoute?: (pathname: string) => boolean
    // 현재 세션 상태에 대응하는 브라우저 주소(pathname). 있으면 RegionMessage.url 로 보내 브라우저 주소와 맞춘다.
    currentUrl?: (session: Session) => string
    // 브라우저 JS 가 든 폴더(client/)
    clientDir: string
    // 빌드한 CSS 파일(dist/client/styles.css)
    cssFile: string
    // 원본의 public/ 에서 온 정적 파일 폴더(resources/public/)
    publicDir: string
    // publicDir 밖에 있는 정적 파일: 요청 주소(예: '/none.webp') → 파일 경로(예: resources/none.webp). 복사본을 두지 않고 원래 파일을 내려 준다.
    publicFiles?: Record<string, string>

    // 에셋·인레이를 읽는 곳(GET /_/file/..., /_/inlay/...). 구현은 src/adapters 와 src/app 을 조립하는 쪽이 만든다.
    media: {
        // 에셋 키는 'assets/' 로 시작한다(원본 getFileSrc 의 서비스 워커 경로). 없으면 null.
        readAsset(key: string): Promise<Uint8Array | null>
        readInlay(id: string): Promise<{ bytes: Uint8Array, type: string } | null>
    }
    // 로그인 정보(비밀번호 해시, 로그인한 브라우저 목록)를 두는 저장소. 앱 데이터 저장소와 다른 것이어야 한다(백업이 앱 저장소의 키를 전부 훑는다).
    authStore: BlobStore
    clock: Clock
    ids: IdGenerator
    random: RandomSource
    logger: Logger
    scheduler: Scheduler
    // 원본의 TRUST_PROXY(express 의 'trust proxy')와 같다. 값의 뜻과 계산은 http/trustProxy.ts. 없으면 소켓의 주소를 쓴다. 잘못된 값이면 서버를 만들 때 TypeError.
    trustProxy?: boolean | number | string | string[]
    // Origin 검사에서 Host 와 같은 것 말고 더 허용할 출처(예: 'https://example.com')
    allowedOrigins?: string[]
    // 동작 응답을 붙잡는 가장 긴 시간. 이보다 오래 걸리는 동작은 지금까지 바뀐 영역만 답하고 나머지는 이벤트로 보낸다. 기본 1000.
    actionWaitMs?: number
    // 한 번 쓸 수 있는 내려받기 주소와 올린 파일의 수명(밀리초). 기본 5분, 10분.
    downloadTtlMs?: number
    uploadTtlMs?: number
    // 요청 본문의 최대 바이트. 기본 1 GiB
    maxBodyBytes?: number
    // 세션마다 임시 보관하는 올린 파일 합계의 최대 바이트. 기본 2 GiB
    maxUploadBytesPerSession?: number
    // 로그인 쿠키의 수명(초). 기본 400일.
    loginCookieMaxAgeSec?: number
    // 세션을 치우는 간격(밀리초) 기본 60000, 이벤트 연결에 빈 줄을 보내는 간격 기본 15000
    sweepIntervalMs?: number
    heartbeatIntervalMs?: number
    // 참이면 자체 비밀번호 설정·로그인을 생략한다(앞단 리버스 프록시 인증 사용 시). 기본 false.
    disableAuth?: boolean
}

// 브라우저에서만 되는 일. 연결된 브라우저가 없으면 예외를 던진다.
export interface BrowserBridge extends Omit<BrowserActions, 'pickFiles'> {
    isConnected(): boolean
    // 원본: AudioPlayer 포트
    playAudio(audio: Uint8Array, mimeType: string, options?: { volume?: number }): Promise<void>
    speak(text: string, voiceName: string | undefined): Promise<void>
    stopAudio(): void
    getVoiceNames(): Promise<string[]>
    // 알림을 띄웠으면 true(권한이 없거나 거절하면 false)
    notify(title: string, options?: { body?: string, icon?: string }): Promise<boolean>
    // 파일 내려받기를 시작시킨다. 주소는 한 번만 쓸 수 있다.
    startDownload(file: { name: string, mimeType: string, bytes: Uint8Array }): void
    openUrl(url: string): void
    // 브라우저가 파일 고르기를 열고 고른 파일을 올리면 돌려준다. 취소하면 빈 배열.
    pickFiles(options?: { accept?: string, multiple?: boolean }): Promise<UploadedFile[]>
}

export interface WebServer {
    // 서버를 연다. 비밀번호가 아직 없으면 설정 주소를 기록에 남긴다.
    listen(): Promise<{ host: string, port: number }>
    close(): Promise<void>
    browser(sessionId: string): BrowserBridge
    // 아직 비밀번호가 없을 때만 있는 설정 토큰(원본의 setupToken). 시험과 기록에 쓴다.
    setupToken(): string
}
