// 브라우저와 서버가 주고받는 것의 규약: 경로, 쿠키, 메시지 모양, 브라우저 명령.
// client/ 의 브라우저 JS 는 이 파일을 가져올 수 없으므로(빌드 없이 그대로 서빙된다) 같은 값을 직접 적어 둔다.
// client 쪽 값이 이 파일과 같은지는 protocol.test.ts 가 client 의 글에서 찾아 대조한다.
//
// 요소 속성(data-act ...)과 영역 표시(<!--r:id-->)의 규약은 src/view/core/actionAttrs.ts·region.ts 머리 주석이 유일한 글이다. 이 파일은 그것을 되풀이하지 않는다.
import type { ElementOp, RootElementUpdate } from '../ports/browserActions'

export const ROUTES = {
    page: '/',
    login: '/_/login',
    setup: '/_/setup',
    events: '/_/events',
    act: '/_/act',
    upload: '/_/upload',
    clientInfo: '/_/client-info',
    reply: '/_/reply',
    download: '/_/dl/',
    css: '/_/styles.css',
    clientDir: '/_/client/',
    // 에셋(원본 getFileSrc 의 서비스 워커 경로 자리): /_/file/<에셋 키를 UTF-8 로 풀어 쓴 16진수>. 로그인한 세션만 받는다.
    asset: '/_/file/',
    // 인레이(원본의 blob: 주소 자리): /_/inlay/<encodeURIComponent(인레이 id)>. 로그인한 세션만 받는다.
    inlay: '/_/inlay/',
} as const

export const COOKIE_AUTH = 'risu-auth'
export const COOKIE_SESSION = 'risu-session'

// 서버 -> 브라우저: 바뀐 영역(이벤트 이름 'regions', 동작 응답의 sync)
export interface RegionMessage {
    // 세션마다 하나씩 늘어난다. 브라우저는 이미 적용한 번호 이하의 것을 버린다.
    seq: number
    // 참이면 regions 에 뿌리 영역 하나(영역 표시 주석 제외 내용)만 있다. 연결·다시 연결 때 처음부터 그린 것이다.
    full: boolean
    // 영역 id -> 새 내용(영역 표시 주석 제외). 키 순서가 적용 순서이다.
    regions: Record<string, string>
    // 현재 세션 화면에 대응하는 브라우저 주소(pathname). 있으면 브라우저가 history 와 맞춘다.
    url?: string
}

// 서버 -> 브라우저: 브라우저에서만 되는 일의 명령(이벤트 이름 'command')
// id 는 답이 필요한 명령에만 있다. 브라우저는 POST /_/reply 로 { id, ok, result?, error? } 를 보낸다.
export type BrowserCommand =
    // 소리를 한 번 쓸 수 있는 주소에서 받아 재생을 시작하면 답한다(끝날 때까지 기다리지 않는다).
    | { id: string, type: 'playAudio', url: string, mimeType: string, volume?: number }
    // 브라우저 음성 합성으로 읽기(대기열에 넣으면 답한다)
    | { id: string, type: 'speak', text: string, voiceName?: string }
    | { type: 'stopAudio' }
    // 답: result 는 음성 이름 배열
    | { id: string, type: 'getVoices' }
    // 브라우저 알림. 권한이 없으면 묻는다. 답: result 는 알림을 띄웠는지(boolean)
    | { id: string, type: 'notify', title: string, body?: string, icon?: string }
    | { type: 'download', url: string, name: string }
    | { type: 'openUrl', url: string }
    // 파일 고르기를 연다. 고른 파일은 브라우저가 올린 뒤 답한다. 답: result 는 { uploads: UploadedFileRef[] }(취소하면 빈 배열)
    | { id: string, type: 'pickFile', accept?: string, multiple?: boolean }
    // 클립보드에 쓴다. html 이 있으면 text/plain 과 text/html 을 함께 넣는다(원본 Chat.svelte:836-841). 쓰면 답한다. 거절당하면 오류로 답한다.
    | { id: string, type: 'copyText', text: string, html?: string, legacyFallback?: boolean }
    // 전체 화면. toggle 은 원본 toggleFullscreen(globalApi.svelte.ts:2190), enter·exit 는 원본 changeFullscreen(util.ts:221-230) 의 isFull 검사 뒤 일이다.
    | { type: 'fullscreen', mode: 'toggle' | 'enter' | 'exit' }
    // 브라우저 알림 권한. request 가 거짓이면 permissions.query 의 state('granted'|'denied'|'prompt'. 실패하면 'denied'), 참이면 Notification.requestPermission() 의 결과. 답: result 는 글
    | { id: string, type: 'notificationPermission', request: boolean }
    // 뿌리 요소(html, body)의 CSS 변수·class·속성 고치기. 답이 없다. 서버도 세션마다 마지막 값을 들고 있다가 문서(renderAppDocument)와 이벤트 줄이 열릴 때 같은 내용을 낸다.
    | { type: 'rootElement', update: RootElementUpdate }
    // tick 뒤 DOM 만지기(초점, 스크롤, class). 답: result 는 모두 했는지(boolean). 대상이 waitMs 안에 나타나지 않으면 그 일만 건너뛰고 false.
    | { id: string, type: 'elementOps', ops: ElementOp[], waitMs?: number }
    // 쓰지 않게 된 세션이라 다시 읽어야 한다
    | { type: 'reload' }

export interface UploadedFileRef {
    uploadId: string
    name: string
    type: string
    size: number
}

// 동작에 들어가는 올린 파일
export interface UploadedFile {
    name: string
    type: string
    size: number
    bytes: Uint8Array
}

// 브라우저 -> 서버: 동작(POST /_/act, application/json)
export interface ActRequest {
    name: string
    args?: unknown
    // 입력값. 모양은 src/view/core/actionAttrs.ts 의 규약(data-val 값 또는 null, data-fields 가 있으면 { value, fields }).
    // 파일이 있으면 { value, fields?, files: UploadedFileRef[] } 이고, 서버가 files 를 올린 파일(UploadedFile[])로 바꿔 동작에 넘긴다.
    input?: unknown
    // 참이면 응답을 기다리지 않는다
    detach?: boolean
}

// 서버 -> 브라우저: 동작 응답. status 가 pending 이면 동작이 아직 도는 중이다(그 뒤의 바뀜은 이벤트로 온다).
export interface ActResponse {
    status: 'done' | 'pending'
    sync: RegionMessage | null
}

// 브라우저 -> 서버: 브라우저 값(POST /_/client-info, application/json)
export interface ClientInfoRequest {
    language?: string
    // navigator.languages
    languages?: string[]
    timeZone?: string
    screenWidth?: number
    screenHeight?: number
    // navigator.userAgent
    userAgent?: string
}

// 브라우저 -> 서버: 명령의 답(POST /_/reply, application/json)
export interface ReplyRequest {
    id: string
    ok: boolean
    result?: unknown
    error?: string
}
