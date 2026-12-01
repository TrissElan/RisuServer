// 브라우저(화면 쪽)에서만 되는 일을 서버가 시키는 곳(구현 없음). 구현은 조립(src/app/compose/browserPorts.ts)이 세션의 브라우저 연결로 보낸다.
// 소리는 audioPlayer.ts, 주소 열기는 urlOpener.ts, 사용자에게 묻는 창은 userDialog.ts 에 따로 있다. 이 파일은 그 밖의 일이다.
//
// 연결된 브라우저가 없을 때(조립이 정한다. 일마다 원본에서 그 일이 실패했을 때와 같은 쪽으로 했다):
//  - copyText, requestNotificationPermission, pickFiles: 오류로 끝난다(원본: navigator.clipboard 의 거절, Notification.requestPermission 의 예외, 파일 고르기 창이 안 열림).
//  - getNotificationPermission: 'denied' 를 돌려준다(원본 NotificationToggle.svelte:15-20 의 catch 가 'denied' 로 두는 것과 같다).
//  - setFullscreen, toggleFullscreen, elementOps: 버린다(원본은 화면이 없으면 호출할 일이 없다. elementOps 는 못 찾은 것으로 false 를 돌려준다).
//  - updateRootElement: 버리지 않는다. 서버가 세션마다 마지막 값을 들고 있다가 브라우저가 (다시) 연결될 때 문서에 담아 준다.

// 원본: reference/src/lib/Setting/Pages/Display/NotificationToggle.svelte 의 navigator.permissions.query 결과(state)와 Notification.requestPermission 의 결과
export type NotificationQuery = 'granted' | 'denied' | 'prompt'
export type NotificationRequest = 'granted' | 'denied' | 'default'

// 원본이 document.documentElement(:root)나 document.body 에 쓰던 것(CSS 변수, class, 속성)을 고치는 일.
// style: 속성 이름 -> 값. 값이 null 이면 지운다(removeProperty). 이름은 '--' 로 시작하는 CSS 변수이거나 소문자 CSS 속성 이름이다.
// 같은 변수를 여러 번 보내면 마지막 값이 남는다.
export interface RootElementUpdate {
    target: 'html' | 'body'
    style?: Record<string, string | null>
    // classList.add / remove
    addClasses?: string[]
    removeClasses?: string[]
    // setAttribute / removeAttribute(null). 'style' 과 'class' 는 위 필드로 한다.
    attributes?: Record<string, string | null>
}

// tick 뒤에 DOM 을 만지는 자리(원본: await tick() 다음의 focus(), scrollIntoView(), 요소 찾기). 대상은 id 이거나 CSS 선택자.
export type ElementTarget = { id: string } | { selector: string }

export type ElementOp =
    // element.focus({ preventScroll })
    | { target: ElementTarget, op: 'focus', preventScroll?: boolean }
    // element.blur()
    | { target: ElementTarget, op: 'blur' }
    // element.scrollIntoView({ behavior, block, inline })
    | { target: ElementTarget, op: 'scrollIntoView', behavior?: 'auto' | 'instant' | 'smooth', block?: 'start' | 'center' | 'end' | 'nearest', inline?: 'start' | 'center' | 'end' | 'nearest' }
    // element.scrollTo({ top, left, behavior })
    | { target: ElementTarget, op: 'scrollTo', top?: number, left?: number, behavior?: 'auto' | 'instant' | 'smooth' }
    // element.classList.add / remove (원본 DefaultChatScreen.svelte:128-130 의 잠깐 켜는 강조 표시)
    | { target: ElementTarget, op: 'addClass' | 'removeClass', classes: string[] }

export interface ElementOpsOptions {
    // 대상이 아직 화면에 없으면 이만큼(밀리초) 기다린다(100 밀리초마다 다시 찾는다). 기본 0, 최대 5000.
    // 원본 DefaultChatScreen.svelte:86-91 은 100 밀리초마다 50 번(5초) 찾는다.
    waitMs?: number
}

export interface BrowserPickedFile {
    name: string
    type: string
    size: number
    bytes: Uint8Array
}

export interface PickFilesOptions {
    // 원본 selectFileByDom 의 allowedExtensions(점 없는 소문자 확장자. 예: ['png', 'json'])
    extensions: string[]
    multiple: boolean
    // 원본: (db.allowAllExtentionFiles || isIOS() || allowedExtensions[0] === '*'). 참이면 거르지 않고 accept 를 '*' 로 한다.
    // 이 값은 부르는 쪽이 정한다(DB 설정과 ClientInfo 의 User-Agent 로 계산).
    acceptAll: boolean
}

export interface BrowserActions {
    // 원본: navigator.clipboard.writeText(text). html 이 있으면 원본 Chat.svelte:836-841 처럼 text/plain 과 text/html 을 함께 넣는다(clipboard.write).
    // legacyFallback 가 참이면 writeText 가 거절됐을 때 원본 AlertComp.svelte:95-105 처럼 숨은 textarea 를 골라 execCommand('copy') 로 다시 해 본다.
    copyText(text: string, options?: { html?: string, legacyFallback?: boolean }): Promise<void>
    // 원본: reference/src/ts/globalApi.svelte.ts:2190-2195 (toggleFullscreen: document.fullscreenElement 가 있으면 exitFullscreen, 없으면 documentElement.requestFullscreen({ navigationUI: 'hide' }))
    toggleFullscreen(): void
    // 원본: reference/src/ts/util.ts:221-230 (changeFullscreen). 켜져 있지 않을 때만 켜고, 켜져 있을 때만 끈다.
    // 주의: Node 서버판 원본은 appWindow 가 null 이라 이 함수가 TypeError 로 끝나 아무 일도 하지 않는다(isTauri 거짓). 이 포트는 만들어 두기만 했고 쓸지는 부르는 쪽이 정한다.
    setFullscreen(value: boolean): void
    // 원본: NotificationToggle.svelte:15-20 (navigator.permissions.query({ name: 'notifications' }).state). 실패하면 'denied'.
    getNotificationPermission(): Promise<NotificationQuery>
    // 원본: NotificationToggle.svelte:25 (Notification.requestPermission())
    requestNotificationPermission(): Promise<NotificationRequest>
    // 원본: reference/src/ts/gui/colorscheme.ts:275-283, 337-405, gui/guisize.ts:17, gui/animation.ts:5, bootstrap.ts:312-331 (:root 의 style.setProperty)
    updateRootElement(update: RootElementUpdate): void
    // 원본: await tick() 뒤에 DOM 을 만지는 자리. 하나라도 대상을 찾지 못하면(waitMs 안에) 그 일을 건너뛰고 false 를 돌려준다. 모두 했으면 true.
    elementOps(ops: ElementOp[], options?: ElementOpsOptions): Promise<boolean>
    // 원본: reference/src/ts/util.ts:166-201 (selectFileByDom). 고른 파일을 올려 받는다. acceptAll 이 아니면 확장자(소문자 비교)로 거른 것만 돌려준다. 취소하면 빈 배열.
    pickFiles(options: PickFilesOptions): Promise<BrowserPickedFile[]>
}
