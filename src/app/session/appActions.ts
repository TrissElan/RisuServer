// 앱 뿌리 컴포넌트(원본 reference/src/App.svelte)의 이벤트 핸들러 가운데 서버 상태만 바꾸는 것들과 지역 상태 꾸러미.
//
// 원본 핸들러 → 동작
//   만우절 화면 입력 칸의 onkeydown(Enter 이면 aprilFoolsPage = 1, 170-174행)   → aprilFoolsEnter
//   검색 단추 줄의 onclick(aprilFoolsPage = 1, 189-191행)                          → aprilFoolsNext
//   'Go to Risuai' 링크의 onclick(aprilFoolsPage = 0; aprilFools = false, 222-225행) → aprilFoolsExit
//   Sidebar 의 openGrid={() => {gridOpen = true}} (268, 271행)                    → openGrid
//   GridChars 의 endGrid={() => {gridOpen = false}} (266행)                       → endGrid
//   Botpreset 의 close={() => {$openPresetList = false}} (사전 설정 목록, 277행)    → closePresetList
//   ListedPersona 의 close={() => {$openPersonaList = false}} (280행)              → closePersonaList
// 여기 없는 것(브라우저 일 또는 다른 영역의 일)
//   main 의 ondragover, ondragstart → 브라우저 일(data-client verb drop-effect-files, drag-set-data)
//   main 의 onclick(세션 유지 소리) → 브라우저 일(data-client verb keep-alive-sound). keepingSessionAlive 는 브라우저의 재생 상태라 서버 상태가 아니다.
// 파일 끌어다 놓기: main 의 ondrop(App.svelte:74-104) → 동작 'App.svelte#dropFile'. 내부 끌기와 파일 없음은 여기서 거르고, 파일 가져오기는 조립이 넘기는 importDroppedFile 이 한다.
import type { Database } from '../../domain/database'
import { zonedParts } from '../../shared/zonedTime'
import type { Clock } from '../../ports/clock'
import type { ClientInfo } from '../../ports/clientInfo'
import { ActionInputError } from './actions'
import type { ActionRegistry } from './actions'
import { applyAppRouteToSession, parseAppRoute } from './route'
import type { Session } from './session'
import type { LocalStateAccess } from './localState'

export const APP_COMP = 'App.svelte'

export const APP_ACTION = {
    aprilFoolsEnter: `${APP_COMP}#aprilFoolsEnter`,
    aprilFoolsNext: `${APP_COMP}#aprilFoolsNext`,
    aprilFoolsExit: `${APP_COMP}#aprilFoolsExit`,
    openGrid: `${APP_COMP}#openGrid`,
    endGrid: `${APP_COMP}#endGrid`,
    closePresetList: `${APP_COMP}#closePresetList`,
    closePersonaList: `${APP_COMP}#closePersonaList`,
    dropFile: `${APP_COMP}#dropFile`,
    navigate: `${APP_COMP}#navigate`,
} as const

// 원본 App.svelte:44-46. aprilFools 의 첫 값은 컴포넌트가 만들어질 때의 날짜(브라우저의 시간대 기준 4월 1일)이다.
export function appLocalState(local: LocalStateAccess, clock: Clock, clientInfo: ClientInfo) {
    return {
        gridOpen: local.store(APP_COMP, 'gridOpen', () => false),
        aprilFools: local.store(APP_COMP, 'aprilFools', () => {
            const now = zonedParts(clock.now(), clientInfo.timeZone)
            return now.month === 4 && now.day === 1
        }),
        aprilFoolsPage: local.store(APP_COMP, 'aprilFoolsPage', () => 0),
    }
}

// 원본: reference/src/App.svelte 의 RISU_APP_INTERNAL_DRAG_TYPE, RISU_SIDEBAR_DRAG_TYPE
const INTERNAL_DRAG_TYPES = ['application/x-risu-app-internal-drag', 'application/x-risu-sidebar-drag']

export interface DroppedFile {
    name: string
    bytes: Uint8Array
}

export interface AppActionDeps {
    clock: Clock
    // 끌어다 놓은 파일 하나를 가져온다(원본 App.svelte:74-104 의 .risup, .risum, 그 밖 분기). 조립이 넘긴다.
    importDroppedFile(session: Session, file: DroppedFile): Promise<void>
    // URL 이동(APP_ACTION.navigate) 시 캐릭터 id 로 인덱스를 찾기 위한 DB 조회 함수.
    getDatabase?: () => Database
}

// 끌어다 놓기 동작의 입력: { value, fields?: { dataTransferTypes: string[] }, files?: 올린 파일[] } (모양은 src/view/core/actionAttrs.ts 의 파일 규칙, src/web/protocol.ts 의 UploadedFile)
interface DropInput {
    dataTransferTypes: string[]
    files: DroppedFile[]
}

function parseDropInput(raw: unknown): DropInput {
    if (raw === null || raw === undefined) {
        return { dataTransferTypes: [], files: [] }
    }
    if (typeof raw !== 'object' || Array.isArray(raw)) {
        throw new ActionInputError('객체가 아니다')
    }
    const { fields, files } = raw as { fields?: unknown, files?: unknown }
    let types: string[] = []
    if (fields !== undefined && fields !== null) {
        if (typeof fields !== 'object' || Array.isArray(fields)) {
            throw new ActionInputError('fields 가 객체가 아니다')
        }
        const list = (fields as { dataTransferTypes?: unknown }).dataTransferTypes
        if (list !== undefined) {
            if (!Array.isArray(list) || list.some((t) => typeof t !== 'string')) {
                throw new ActionInputError('dataTransferTypes 가 글 목록이 아니다')
            }
            types = list as string[]
        }
    }
    const out: DroppedFile[] = []
    if (files !== undefined && files !== null) {
        if (!Array.isArray(files)) {
            throw new ActionInputError('files 가 목록이 아니다')
        }
        for (const file of files) {
            const f = file as { name?: unknown, bytes?: unknown } | null
            if (typeof f !== 'object' || f === null || typeof f.name !== 'string' || !(f.bytes instanceof Uint8Array)) {
                throw new ActionInputError('올린 파일의 모양이 틀렸다')
            }
            out.push({ name: f.name, bytes: f.bytes })
        }
    }
    return { dataTransferTypes: types, files: out }
}

export function registerAppActions(registry: ActionRegistry, deps: AppActionDeps): void {
    const local = (session: Parameters<ActionRegistry['start']>[0]) => appLocalState(session.local, deps.clock, session.clientInfo())
    const noArgs = () => null

    registry.register({
        name: APP_ACTION.aprilFoolsEnter, parseArgs: noArgs,
        touchesDatabase: false,
        run({ session }) {
            local(session).aprilFoolsPage.set(1)
        },
    })
    registry.register({
        name: APP_ACTION.aprilFoolsNext, parseArgs: noArgs,
        touchesDatabase: false,
        run({ session }) {
            local(session).aprilFoolsPage.set(1)
        },
    })
    registry.register({
        name: APP_ACTION.aprilFoolsExit, parseArgs: noArgs,
        touchesDatabase: false,
        run({ session }) {
            const s = local(session)
            s.aprilFoolsPage.set(0)
            s.aprilFools.set(false)
        },
    })
    registry.register({
        name: APP_ACTION.openGrid, parseArgs: noArgs,
        touchesDatabase: false,
        run({ session }) {
            local(session).gridOpen.set(true)
        },
    })
    registry.register({
        name: APP_ACTION.endGrid, parseArgs: noArgs,
        touchesDatabase: false,
        run({ session }) {
            local(session).gridOpen.set(false)
        },
    })
    registry.register({
        name: APP_ACTION.closePresetList, parseArgs: noArgs,
        touchesDatabase: false,
        run({ session }) {
            session.stores.openPresetList.set(false)
        },
    })
    registry.register({
        name: APP_ACTION.closePersonaList, parseArgs: noArgs,
        touchesDatabase: false,
        run({ session }) {
            session.stores.openPersonaList.set(false)
        },
    })
    // 원본: reference/src/App.svelte:74-104 (ondrop)
    registry.register<null, DropInput>({
        name: APP_ACTION.dropFile, parseArgs: noArgs, parseInput: parseDropInput,
        async run({ session, input }) {
            if (input.dataTransferTypes.some((type) => INTERNAL_DRAG_TYPES.includes(type))) {
                return
            }
            const file = input.files[0]
            if (!file) {
                return
            }
            await deps.importDroppedFile(session, file)
        },
    })
    // URL 이동·브라우저 뒤로가기(popstate). AGENTS.md 바꾸는 기능 > 화면 탐색 및 URL 라우팅.
    registry.register<{ path: string }, null>({
        name: APP_ACTION.navigate,
        touchesDatabase: false,
        parseArgs(raw) {
            if (typeof raw !== 'object' || raw === null || Array.isArray(raw) || typeof (raw as { path?: unknown }).path !== 'string') {
                throw new ActionInputError('이동 경로(path)가 글이 아니다')
            }
            return { path: (raw as { path: string }).path }
        },
        parseInput: noArgs,
        run({ session, args }) {
            const route = parseAppRoute(args.path)
            if (!route || !deps.getDatabase) {
                return
            }
            applyAppRouteToSession(session, deps.getDatabase(), route)
        },
    })
}
