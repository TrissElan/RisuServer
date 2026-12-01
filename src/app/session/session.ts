// 세션 하나: 브라우저 하나의 화면 상태. 스토어, 지역 상태, 알림·입력창, 화면 갱신, '다시 그려야 함' 알림을 묶는다.
//
// 구독 방법(web 계층이 쓴다)
//   const off = session.subscribe((change) => { change.names, change.version, change.closed })
//   스토어·지역 상태가 바뀌면 같은 처리 순서 안의 바뀜을 모아 한 번만 부른다(마이크로태스크). change.names 는 바뀐 스토어 이름이다.
//   (서버 전체 스토어는 'shared:<이름>', 지역 상태는 'local:<키>', 세션의 스토어는 원본 이름 그대로이다.)
//   세션이 치워질 때 closed 가 참인 알림이 한 번 온다.
//   브라우저가 다시 붙으면 현재 alertStore 를 읽어 기다리던 창을 다시 그린다(스토어에 그대로 남아 있다).
import type { Database } from '../../domain/database'
import type { BlobStore } from '../../ports/blobStore'
import type { ClientInfo } from '../../ports/clientInfo'
import type { Clock } from '../../ports/clock'
import type { Logger } from '../../ports/logger'
import type { ScreenRefresh } from '../../ports/screenRefresh'
import type { LanguageTable } from '../../shared/lang'
import { createLocalState } from './localState'
import { mobileGuiFor } from './mobileGui'
import type { LocalState } from './localState'
import { createSessionScreenRefresh } from './screenRefresh'
import { createSessionStores, resetSessionStores } from './sessionStores'
import type { SessionStores } from './sessionStores'
import type { SharedStores } from './sharedStores'
import { createSessionUserDialog } from './userDialog'
import type { SessionUserDialog } from './userDialog'

// ClientInfo 가 바뀔 때 알리는 이름. src/view/core/region.ts 의 dep.clientInfo 와 같다(app 은 view 를 가져다 쓰지 못해 같은 값을 적고, 시험이 대조한다).
export const CLIENT_INFO_CHANGE = 'clientInfo'

export interface SessionChange {
    version: number
    names: string[]
    closed: boolean
}

export interface Session {
    readonly id: string
    readonly stores: SessionStores
    readonly local: LocalState
    readonly dialog: SessionUserDialog
    readonly refresh: ScreenRefresh
    readonly createdAt: number
    // 브라우저가 알려 준 값. 창 크기가 바뀌면 updateClientInfo 로 고친다.
    clientInfo(): ClientInfo
    // 원본: reference/src/ts/stores.svelte.ts:10-16 (updateSize: 창 크기가 바뀔 때 SizeStore 와 DynamicGUI 를 고친다)
    updateClientInfo(info: ClientInfo): void
    // MobileGUI 는 원본(reference/src/ts/bootstrap.ts:249-251)처럼 페이지를 불러와 DB 를 읽은 뒤 한 번만 정한다. 창 크기나 설정이 바뀌어도 새로고침 전에는 그대로다.
    // 브라우저가 (다시) 연결하거나 새로고침했을 때 웹 계층이 부른다. 지금 DB 와 지난번에 알린 ClientInfo 로 다시 정한다(DB 를 아직 읽기 전이면 읽은 뒤 한 번).
    decideMobileGui(): void
    // DB 를 읽은 직후 연결하는 쪽이 부른다. 브라우저가 이미 ClientInfo 를 알렸고 아직 정하지 않았을 때만 정한다.
    settleMobileGui(): void
    lastUsed(): number
    markUsed(): void
    version(): number
    subscribe(listener: (change: SessionChange) => void): () => void
    // 서버 전체 스토어가 바뀌었을 때 세션 관리자가 부른다.
    markChanged(name: string): void
    // DB 를 고친 쪽이 부른다. 모든 세션에 'DBState'(필드를 알면 'DBState.<필드>') 바뀜을 알린다(세션 관리자의 notifyDatabaseChanged).
    notifyDatabaseChanged(field?: string): void
    // 알림창마다 매기는 번호(처음 0). 새 알림이 뜰 때 늘어난다: alertStore 의 종류가 'none' 이 아닌 다른 종류로 바뀔 때, 그리고 UserDialog 가 'wait'·'progress'·'none' 이 아닌 새 알림을 띄울 때(같은 종류여도).
    // 진행 글만 바꾸는 'wait'·'progress' 와 같은 종류로 글만 바꾸는 직접 set 은 올리지 않는다. 알림창 단추가 이 번호를 실어 보내고, 다르면 서버가 무시한다(AGENTS.md 순수 서버 기반이라서 생기는 차이 > 어긋난 단추).
    alertNumber(): number
    // 이 세션의 브라우저 주소(원본 서버가 x-forwarded-for 에 넣던 값). 웹 계층이 요청마다 적는다. 아직 모르면 undefined.
    clientAddress(): string | undefined
    setClientAddress(address: string): void
    // 동작이 시작될 때 부르고, 돌려받은 함수를 끝날 때 부른다.
    beginAction(): () => void
    runningActions(): number
    // 도는 동작이나 답을 기다리는 창이 있으면 참. 참이면 치우지 않는다.
    isBusy(): boolean
    // 화면 상태를 처음으로 되돌린다: 세션의 스토어를 createSessionStores 의 처음 값(지금의 ClientInfo 로)으로, 지역 상태(localState)를 비운 상태로. 바뀜은 구독자에게 알린다.
    // 세션 id·로그인·구독·브라우저 연결·브라우저 주소·알림 번호(이전 알림창의 단추가 되살아나지 않게)는 그대로다.
    // alertStore 가 'none' 으로 돌아가므로 답을 기다리던 창은 풀린다(기다리던 호출은 처음 값의 msg 'n' 을 받는다).
    resetScreen(): void
    // 세션을 닫는다(구독자에게 closed 알림을 보낸다).
    close(): void
}

export interface SessionDeps {
    id: string
    clientInfo: ClientInfo
    clock: Clock
    logger: Logger
    // 알림의 약관 동의 기억(원본 localStorage 자리)
    blobStore: BlobStore
    shared: SharedStores
    // DB 를 고친 쪽이 모든 세션에 알리는 함수(세션 관리자의 notifyDatabaseChanged)
    notifyDatabaseChanged: (field?: string) => void
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    yieldTurn: () => Promise<void>
    resetScriptCache?: () => void
    onSupaMemoryToggled?: (charIndex: number) => void
}

export function createSession(deps: SessionDeps): Session {
    let clientInfo = deps.clientInfo
    let lastUsed = deps.clock.now()
    let version = 0
    let running = 0
    let closed = false
    let alertNumber = 0
    // 바로 앞 alertStore 의 type(알림 번호를 올릴지 정하는 데 쓴다)
    let lastAlertType = 'none'
    let clientAddress: string | undefined
    // MobileGUI 를 정했는지, 브라우저가 ClientInfo 를 알렸는지(세션을 만들 때의 값은 브라우저가 알려 준 것이 아니다)
    let mobileGuiDecided = false
    let clientInfoReported = false
    let scheduled = false
    const pending = new Set<string>()
    const listeners = new Set<(change: SessionChange) => void>()

    const flush = () => {
        scheduled = false
        const names = [...pending]
        pending.clear()
        if (names.length === 0) {
            return
        }
        const change: SessionChange = { version, names, closed: false }
        for (const listener of [...listeners]) {
            try {
                listener(change)
            } catch (error) {
                deps.logger.error('세션 구독자에서 오류', error)
            }
        }
    }

    const markChanged = (name: string) => {
        if (closed) {
            return
        }
        version++
        if (name === 'alertStore') {
            // (가) 종류가 바로 앞 값과 다른 'none' 이 아닌 종류로 바뀔 때. 같은 종류로 글만 바꾸는 set 은 올리지 않는다.
            // (같은 종류의 새 알림은 userDialog 가 띄우기 직전에 onAlertOpened 로 올린다. 'wait'·'progress' 진행 글은 올리지 않는다.)
            const type = stores.alertStore.get().type
            if (type !== lastAlertType && type !== 'none') {
                alertNumber++
            }
            lastAlertType = type
        }
        pending.add(name)
        if (!scheduled) {
            scheduled = true
            queueMicrotask(flush)
        }
    }

    const stores = createSessionStores(clientInfo, {
        notify: markChanged,
        shared: deps.shared,
        getDatabase: deps.getDatabase,
        resetScriptCache: deps.resetScriptCache,
        onSupaMemoryToggled: deps.onSupaMemoryToggled,
    })
    const local = createLocalState(markChanged)
    const dialog = createSessionUserDialog({
        alertStore: stores.alertStore,
        alertGenerationInfoStore: stores.alertGenerationInfoStore,
        getDatabase: deps.getDatabase,
        getLanguage: deps.getLanguage,
        blobStore: deps.blobStore,
        clock: deps.clock,
        logger: deps.logger,
        yieldTurn: deps.yieldTurn,
        onAlertOpened: () => { alertNumber++ },
    })
    const refresh = createSessionScreenRefresh(stores)

    // 원본 bootstrap.ts:249-251: 조건이 맞으면 켠다. 이미 정했거나, 브라우저가 아직 ClientInfo 를 알리지 않았거나, DB 를 아직 읽기 전이면 하지 않는다.
    const settleMobileGui = () => {
        if (mobileGuiDecided || !clientInfoReported || !deps.shared.loadedStore.get()) {
            return
        }
        mobileGuiDecided = true
        stores.MobileGUI.set(mobileGuiFor(deps.getDatabase(), clientInfo))
    }

    return {
        id: deps.id,
        stores,
        local,
        dialog,
        refresh,
        createdAt: lastUsed,
        clientInfo: () => clientInfo,
        updateClientInfo(info) {
            clientInfo = info
            stores.SizeStore.set({ w: info.screenWidth, h: info.screenHeight })
            stores.DynamicGUI.set(info.screenWidth <= 1024)
            // 원본 bootstrap.ts:249-251 (mobileGui.ts). 처음 알릴 때 한 번만 정한다(DB 를 아직 읽기 전이면 읽은 뒤).
            clientInfoReported = true
            settleMobileGui()
            // 화면 크기·언어·언어 목록·시간대를 읽는 영역(dep.clientInfo)을 다시 그리게 한다. 바뀌지 않았으면 웹 계층이 이 함수를 부르지 않는다.
            markChanged(CLIENT_INFO_CHANGE)
        },
        // 이미 있던 세션을 다시 쓸 때(페이지를 다시 불러옴) 지금 아는 너비로 다시 정한다.
        // 브라우저가 아직 너비를 알리지 않았으면 정하지 않는다(처음 알릴 때 updateClientInfo 가 정한다).
        decideMobileGui() {
            mobileGuiDecided = false
            settleMobileGui()
        },
        settleMobileGui,
        lastUsed: () => lastUsed,
        markUsed() {
            lastUsed = deps.clock.now()
        },
        version: () => version,
        subscribe(listener) {
            listeners.add(listener)
            return () => {
                listeners.delete(listener)
            }
        },
        markChanged,
        notifyDatabaseChanged: (field) => deps.notifyDatabaseChanged(field),
        alertNumber: () => alertNumber,
        clientAddress: () => clientAddress,
        setClientAddress(address) {
            clientAddress = address
        },
        beginAction() {
            running++
            let ended = false
            return () => {
                if (ended) {
                    return
                }
                ended = true
                running--
                lastUsed = deps.clock.now()
            }
        },
        resetScreen() {
            resetSessionStores(stores, clientInfo, deps.shared)
            local.reset()
            // 화면 상태가 처음으로 돌아가므로 MobileGUI 도 다시 한 번 정한다(원본의 페이지 다시 불러오기)
            mobileGuiDecided = false
        },
        runningActions: () => running,
        isBusy: () => running > 0 || dialog.pendingWaits() > 0,
        close() {
            if (closed) {
                return
            }
            flush()
            closed = true
            version++
            const change: SessionChange = { version, names: [], closed: true }
            for (const listener of [...listeners]) {
                try {
                    listener(change)
                } catch (error) {
                    deps.logger.error('세션 구독자에서 오류', error)
                }
            }
            listeners.clear()
        },
    }
}
