// 사이드바(원본 reference/src/lib/SideBars/Sidebar.svelte)의 스크립트 로직(1-396행)과, 마크업이 부르는 핸들러에 해당하는 동작.
//
// 원본 핸들러 → 동작
//   홈 단추 onclick (414-419, 502-506, 846-851행: reseter, selectedCharID=-1, PlaygroundStore=0, OpenRealmStore=false) → home
//   설정 단추 onclick (427-435, 490-498, 834-842행: reseter 뒤 settingsOpen 을 뒤집는다)                              → toggleSettings
//   캐릭터 단추 onclick (445-449, 533-536, 876-880행: reseter 뒤 부모의 openGrid())                                    → openGrid (인자 openGrid: 부모 동작 참조)
//   플레이그라운드 단추 onclick (460-464행: reseter, selectedCharID=-1, PlaygroundStore=1)                             → playground
//   햄버거 메뉴의 플레이그라운드 (510-518, 854-862행: 이미 플레이그라운드면 끄고, 아니면 켠다)                          → togglePlayground
//   햄버거 단추 onclick (482-484, 887-889행: menuMode = 1 - menuMode)                                                  → toggleMenu
//   햄버거 메뉴의 플러그인 항목 (523-526, 867-870행: reseter 뒤 menu.callback())                                       → pluginMenu (인자 index, id)
//   캐릭터 항목 onclick·Enter (579-590, 742-753행: changeChar(char.index, {reseter}))                                  → changeChar (인자 index)
//   더하기 단추 onclick (813-815행: addCharacter({reseter}))                                                           → addCharacter
//   폴더 항목 onclick (664-675행: openFolders 에 넣거나 뺀다)                                                          → toggleFolder (인자 id)
//   폴더 우클릭 메뉴 (604-663행: 이름·색·그림 바꾸기)                                                                  → folderMenu (인자 index)
//   끌기 시작 (567, 730행: currentDrag=ind, dataTransfer 설정)                                                         → dragStart (인자 index, folder?)
//   끌기 끝 (568, 731행: currentDrag=null)                                                                             → clearDrag
//   끌어 놓기 (570, 733행: createFolder(drag, ind))                                                                    → drop (인자 index, folder?)
//   맨 위 빈 자리에 놓기 (551-562행: inserter(drag,{index:0}))                                                         → dropTop
//   폴더 안 맨 위에 놓기 (712-725행: inserter(drag,{index:0,folder}))                                                  → dropFolderTop (인자 folder)
//   항목 아래에 놓기 (798-809행: inserter(drag,{index:ind+1}))                                                         → dropAfter (인자 index)
//   폴더 안 항목 아래에 놓기 (772-785행: inserter(drag,{index:ind+1,folder}))                                          → dropFolderAfter (인자 index, folder)
//   사이드바 닫기 (920-925, 985-995행: sideBarClosing=true)                                                            → closeSidebar
//   Chat/캐릭터/개발도구 탭 (955-968행)                                                                                → showChat, showCharacter, showDevTool
//   charImages $effect (83-130행)                                                                                      → sync (열릴 때와 DB 가 바뀐 뒤 부른다)
//   scrollToActiveCharacter (224-259행)                                                                                → scrollToActiveCharacter (폴더를 열고 elementOps 로 스크롤한다)
//   sideBarClosing.set(false) (81행) + $effect (83-130행)                                                              → open (사이드바가 열릴 때. 여러 번 불러도 같다)
//
// 원본의 $effect(83-130)는 DBState.db.characterOrder 로 charImages 를 만들고 IconRounded 를 db.roundIcons 로 맞춘다.
// 서버판은 그 계산을 buildCharImages(db) 로 내보내고, 화면이 그릴 때 바로 부르거나 sync 동작으로 지역 상태에 넣는다.
//
// 끌어서 순서 바꾸기. 원본은 HTML5 끌기(dragstart·dragover·drop)와 currentDrag 지역 상태를 쓴다. 서버판은 규약의 끌기 수단으로 옮겼다.
//   - dragstart: 동작 dragStart(인자 index, folder?) + client 'drag-set-data'(dataTransfer 에 RISU_SIDEBAR_DRAG_TYPE='true').
//   - dragover·dragenter: 서버 동작 없이 data-dragtype 조건 + prevent·stop + client 'drop-effect' 로 끝난다(원본 avatarDragOver·preventAll).
//   - drop: 동작 drop·dropTop·dropFolderTop·dropAfter·dropFolderAfter. 입력값 fields 에 dataTransferTypes 를 싣는다.
//   - 원본의 window dragend·drop·blur 리스너(343-355행)는 화면이 docdragend·docdrop·winblur 로 clearDrag 를 단다.
//   - 원본 avatarDragStart 의 setDragImage(.avatar, 10, 10)는 규약의 'drag-set-data' image:'self' 로 대신한다(끄는 요소 자신을 그림으로 쓴다. 원본은 그 안의 .avatar).
//
// 제외하는 기능(AGENTS.md '제외하는 기능' > 다중 사용자 방): 원본 937-952행의 ConnectionOpenStore·RoomIdStore·ConnectionIsHost 표시는 옮기지 않는다(화면 조각이 그리지 않는다).
// 원본 49행의 sync/multiuser import 도 옮기지 않는다.
//
// 원본의 sideBarMode 는 1 로 바뀌는 곳이 없고 editMode 는 true 로 만드는 곳이 없다. 원본대로 두되(항상 0·false) 이 사실을 보고에 적었다.
import type { folder } from '../../../domain/character'
import { checkCharOrder } from '../../../domain/characterFormat'
import { getCharacterIndexObject } from '../../../domain/characterIndex'
import type { Database } from '../../../domain/database'
import type { BrowserActions } from '../../../ports/browserActions'
import type { IdGenerator } from '../../../ports/id'
import type { Logger } from '../../../ports/logger'
import type { LanguageTable } from '../../../shared/lang'
import type { PickedFile } from '../../shared/fileTransfer'
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import type { Session } from '../../session/session'
import { isRecord, parseActionRef, parseNone } from '../core/args'
import type { ActionRef } from '../core/callRef'
import { callActionRef } from '../core/callRef'
import { CHAR_CONFIG_ACTION } from './CharConfig/basicInfoActions'
import isEqual from 'lodash/isEqual'

export const SIDEBAR = 'lib/SideBars/Sidebar.svelte'

// 원본: reference/src/ts/dragTypes.ts:35 (RISU_SIDEBAR_DRAG_TYPE)
export const RISU_SIDEBAR_DRAG_TYPE = 'application/x-risu-sidebar-drag'

export const SIDEBAR_ACTION = {
    home: `${SIDEBAR}#home`,
    toggleSettings: `${SIDEBAR}#toggleSettings`,
    openGrid: `${SIDEBAR}#openGrid`,
    playground: `${SIDEBAR}#playground`,
    togglePlayground: `${SIDEBAR}#togglePlayground`,
    toggleMenu: `${SIDEBAR}#toggleMenu`,
    pluginMenu: `${SIDEBAR}#pluginMenu`,
    changeChar: `${SIDEBAR}#changeChar`,
    addCharacter: `${SIDEBAR}#addCharacter`,
    toggleFolder: `${SIDEBAR}#toggleFolder`,
    folderMenu: `${SIDEBAR}#folderMenu`,
    dragStart: `${SIDEBAR}#dragStart`,
    clearDrag: `${SIDEBAR}#clearDrag`,
    drop: `${SIDEBAR}#drop`,
    dropTop: `${SIDEBAR}#dropTop`,
    dropFolderTop: `${SIDEBAR}#dropFolderTop`,
    dropAfter: `${SIDEBAR}#dropAfter`,
    dropFolderAfter: `${SIDEBAR}#dropFolderAfter`,
    closeSidebar: `${SIDEBAR}#closeSidebar`,
    animationEnd: `${SIDEBAR}#animationEnd`,
    showChat: `${SIDEBAR}#showChat`,
    showCharacter: `${SIDEBAR}#showCharacter`,
    showDevTool: `${SIDEBAR}#showDevTool`,
    sync: `${SIDEBAR}#sync`,
    scrollToActiveCharacter: `${SIDEBAR}#scrollToActiveCharacter`,
    open: `${SIDEBAR}#open`,
} as const

// 원본: reference/src/lib/SideBars/Sidebar.svelte:68-69 (sortTypeNormal·sortType)
export type sortTypeNormal = { type: 'normal', img: string, index: number, name: string }
export type sortType = sortTypeNormal | { type: 'folder', folder: sortTypeNormal[], id: string, name: string, color: string, img?: string }

// 원본: reference/src/lib/SideBars/Sidebar.svelte:325-328 (DragData)
export interface DragData {
    index: number
    folder?: string
}

// 원본: reference/src/lib/SideBars/Sidebar.svelte:55-73 의 $state. 컴포넌트 하나에 하나이다.
// sideBarMode 는 1 로 바뀌는 곳이 없고 editMode 는 true 로 만드는 곳이 없다(원본 그대로 항상 0·false).
export function sidebarLocalState(local: LocalStateAccess) {
    return {
        sideBarMode: local.store(SIDEBAR, 'sideBarMode', () => 0),
        editMode: local.store(SIDEBAR, 'editMode', () => false),
        menuMode: local.store(SIDEBAR, 'menuMode', () => 0),
        devTool: local.store(SIDEBAR, 'devTool', () => false),
        charImages: local.reactive<sortType[]>(SIDEBAR, 'charImages', () => []),
        IconRounded: local.store(SIDEBAR, 'IconRounded', () => false),
        openFolders: local.reactive<string[]>(SIDEBAR, 'openFolders', () => []),
        currentDrag: local.store<DragData | null>(SIDEBAR, 'currentDrag', () => null),
    }
}

// 원본: reference/src/lib/SideBars/Sidebar.svelte:83-130 ($effect 의 charImages 구성)
// DBState.db.characterOrder 를 sortType[] 로 만든다. 캐릭터 id 가 없는 항목은 건너뛴다(원본과 같다).
export function buildCharImages(db: Pick<Database, 'characters' | 'characterOrder'>): sortType[] {
    const newCharImages: sortType[] = []
    const idObject = getCharacterIndexObject(db)
    for (const id of db.characterOrder) {
        if (typeof id === 'string') {
            const index = idObject[id] ?? -1
            if (index !== -1) {
                const cha = db.characters[index]
                newCharImages.push({
                    img: cha.image ?? '',
                    index,
                    type: 'normal',
                    name: cha.name,
                })
            }
        } else {
            const folder = id
            const folderCharImages: sortTypeNormal[] = []
            for (const fid of folder.data) {
                const index = idObject[fid] ?? -1
                if (index !== -1) {
                    const cha = db.characters[index]
                    folderCharImages.push({
                        img: cha.image ?? '',
                        index,
                        type: 'normal',
                        name: cha.name,
                    })
                }
            }
            newCharImages.push({
                folder: folderCharImages,
                type: 'folder',
                id: folder.id,
                name: folder.name,
                color: folder.color,
                img: folder.imgFile ?? undefined,
            })
        }
    }
    return newCharImages
}

// 원본: reference/src/lib/SideBars/Sidebar.svelte:214-222
export function getFolderIndex(db: Pick<Database, 'characterOrder'>, id: string): number {
    for (let i = 0; i < db.characterOrder.length; i++) {
        const data = db.characterOrder[i]
        if (typeof data !== 'string' && data.id === id) {
            return i
        }
    }
    return -1
}

// 원본: reference/src/lib/SideBars/Sidebar.svelte:133-212 (inserter)
// 캐릭터·폴더를 targetIndex 자리로 옮긴다. DB 를 고쳤으면 참을 돌려준다(원본은 늘 checkCharOrder 를 부른다).
// 원본의 $state.snapshot(da) 는 structuredClone 으로 대신한다(옮기는 폴더를 평범한 값으로 복사한다).
export function inserter(db: Pick<Database, 'characters' | 'characterOrder'>, mainIndex: DragData, targetIndex: DragData): boolean {
    if (mainIndex.index === targetIndex.index && mainIndex.folder === targetIndex.folder) {
        return false
    }
    const mainFolderIndex = mainIndex.folder ? getFolderIndex(db, mainIndex.folder) : null
    const targetFolderIndex = targetIndex.folder ? getFolderIndex(db, targetIndex.folder) : null
    if (mainFolderIndex === -1 || targetFolderIndex === -1) {
        return false
    }
    const mainFolderId = mainIndex.folder ? (db.characterOrder[mainFolderIndex as number] as folder).id : ''
    let movingFolder: folder | false = false
    let mainId = ''
    if (mainIndex.folder) {
        const mainFolder = db.characterOrder[mainFolderIndex as number] as folder
        mainId = mainFolder.data[mainIndex.index]
        if (mainId === undefined) {
            return false
        }
    } else {
        const da = db.characterOrder[mainIndex.index]
        if (da === undefined) {
            return false
        }
        if (typeof da !== 'string') {
            mainId = da.id
            movingFolder = structuredClone(da)
            if (targetIndex.folder) {
                return false
            }
        } else {
            mainId = da
        }
    }
    if (targetIndex.folder) {
        const targetFolder = db.characterOrder[targetFolderIndex as number] as folder
        targetFolder.data.splice(targetIndex.index, 0, mainId)
        db.characterOrder[targetFolderIndex as number] = targetFolder
    } else if (movingFolder) {
        db.characterOrder.splice(targetIndex.index, 0, movingFolder)
    } else {
        db.characterOrder.splice(targetIndex.index, 0, mainId)
    }
    if (mainIndex.folder) {
        let found = -1
        for (let i = 0; i < db.characterOrder.length; i++) {
            const a = db.characterOrder[i]
            if (typeof a !== 'string' && a.id === mainFolderId) {
                found = i
                break
            }
        }
        if (found !== -1) {
            const mainFolder = db.characterOrder[found] as folder
            const ind = mainIndex.index > targetIndex.index ? mainFolder.data.lastIndexOf(mainId) : mainFolder.data.indexOf(mainId)
            if (ind !== -1) {
                mainFolder.data.splice(ind, 1)
            }
            db.characterOrder[found] = mainFolder
        }
    } else if (movingFolder) {
        const idList: string[] = []
        for (const ord of db.characterOrder) {
            idList.push(typeof ord === 'string' ? ord : ord.id)
        }
        const ind = mainIndex.index > targetIndex.index ? idList.lastIndexOf(mainId) : idList.indexOf(mainId)
        if (ind !== -1) {
            db.characterOrder.splice(ind, 1)
        }
    } else {
        const ind = mainIndex.index > targetIndex.index ? db.characterOrder.lastIndexOf(mainId) : db.characterOrder.indexOf(mainId)
        if (ind !== -1) {
            db.characterOrder.splice(ind, 1)
        }
    }
    checkCharOrder(db)
    return true
}

// 원본: reference/src/lib/SideBars/Sidebar.svelte:276-320 (createFolder)
// 캐릭터를 다른 캐릭터 위에 놓으면 둘로 새 폴더를 만들고, 폴더 위에 놓으면 그 폴더에 넣는다. DB 를 고쳤으면 참.
// 새 폴더의 기본값은 원본 그대로 { name: 'New Folder', data: [main, target], color: '', id: v4() } 이다.
export function createFolder(db: Pick<Database, 'characters' | 'characterOrder'>, mainIndex: DragData, targetIndex: DragData, newId: string): boolean {
    if (mainIndex.index === targetIndex.index && mainIndex.folder === targetIndex.folder) {
        return false
    }
    const mainFolderIndex = mainIndex.folder ? getFolderIndex(db, mainIndex.folder) : null
    if (mainFolderIndex === -1) {
        return false
    }
    const mainFolder = mainIndex.folder ? (db.characterOrder[mainFolderIndex as number] as folder) : undefined
    if (targetIndex.folder) {
        return false
    }
    const main = mainIndex.folder ? mainFolder!.data[mainIndex.index] : db.characterOrder[mainIndex.index]
    const target = db.characterOrder[targetIndex.index]
    if (typeof main !== 'string' || target === undefined) {
        return false
    }
    if (typeof target === 'string') {
        const newFolder: folder = {
            name: 'New Folder',
            data: [main, target],
            color: '',
            id: newId,
        }
        db.characterOrder[targetIndex.index] = newFolder
        if (mainIndex.folder) {
            mainFolder!.data.splice(mainIndex.index, 1)
            db.characterOrder[mainFolderIndex as number] = mainFolder!
        } else {
            db.characterOrder.splice(mainIndex.index, 1)
        }
    } else {
        target.data.push(main)
        if (mainIndex.folder) {
            mainFolder!.data.splice(mainIndex.index, 1)
            db.characterOrder[mainFolderIndex as number] = mainFolder!
        } else {
            db.characterOrder.splice(mainIndex.index, 1)
        }
    }
    checkCharOrder(db)
    return true
}

// 원본: reference/src/lib/SideBars/Sidebar.svelte:60-66 (reseter)
function reseter(session: Session): void {
    const state = sidebarLocalState(session.local)
    state.menuMode.set(0)
    state.sideBarMode.set(0)
    state.editMode.set(false)
    session.stores.settingsOpen.set(false)
    session.stores.CharEmotion.set({})
}

// 원본: reference/src/lib/SideBars/Sidebar.svelte:83-130 의 $effect 를 지역 상태에 반영한다.
function syncFromDb(session: Session, db: Database): void {
    const state = sidebarLocalState(session.local)
    const next = buildCharImages(db)
    if (!isEqual(state.charImages, next)) {
        state.charImages.splice(0, state.charImages.length, ...next)
    }
    if (state.IconRounded.get() !== db.roundIcons) {
        state.IconRounded.set(db.roundIcons)
    }
}

// 원본: reference/src/lib/SideBars/Sidebar.svelte:357-362 (getCurrentSidebarDrag)
function currentSidebarDrag(session: Session, types: string[]): DragData | null {
    const drag = sidebarLocalState(session.local).currentDrag.get()
    if (!drag || !types.includes(RISU_SIDEBAR_DRAG_TYPE)) {
        return null
    }
    return drag
}

function parseDragData(raw: unknown): DragData {
    if (!isRecord(raw) || typeof raw.index !== 'number' || !Number.isInteger(raw.index) || raw.index < 0) {
        throw new ActionInputError('index 가 0 이상의 정수가 아니다')
    }
    if (raw.folder !== undefined && raw.folder !== null && typeof raw.folder !== 'string') {
        throw new ActionInputError('folder 가 글이 아니다')
    }
    return { index: raw.index, folder: typeof raw.folder === 'string' ? raw.folder : undefined }
}

function parseIndexArgs(raw: unknown): { index: number } {
    if (!isRecord(raw) || typeof raw.index !== 'number' || !Number.isInteger(raw.index) || raw.index < 0) {
        throw new ActionInputError('index 가 0 이상의 정수가 아니다')
    }
    return { index: raw.index }
}

function parseFolderArgs(raw: unknown): { folder: string } {
    if (!isRecord(raw) || typeof raw.folder !== 'string') {
        throw new ActionInputError('folder 가 글이 아니다')
    }
    return { folder: raw.folder }
}

function parseIndexFolderArgs(raw: unknown): { index: number, folder: string } {
    if (!isRecord(raw) || typeof raw.index !== 'number' || !Number.isInteger(raw.index) || raw.index < 0) {
        throw new ActionInputError('index 가 0 이상의 정수가 아니다')
    }
    if (typeof raw.folder !== 'string') {
        throw new ActionInputError('folder 가 글이 아니다')
    }
    return { index: raw.index, folder: raw.folder }
}

function parseIdArgs(raw: unknown): { id: string } {
    if (!isRecord(raw) || typeof raw.id !== 'string') {
        throw new ActionInputError('id 가 글이 아니다')
    }
    return { id: raw.id }
}

function parsePluginMenuArgs(raw: unknown): { index: number, id: string } {
    if (!isRecord(raw) || typeof raw.index !== 'number' || !Number.isInteger(raw.index) || raw.index < 0) {
        throw new ActionInputError('index 가 0 이상의 정수가 아니다')
    }
    if (typeof raw.id !== 'string') {
        throw new ActionInputError('id 가 글이 아니다')
    }
    return { index: raw.index, id: raw.id }
}

function parseOpenGridArgs(raw: unknown): { openGrid: ActionRef | null } {
    if (!isRecord(raw)) {
        throw new ActionInputError('인자가 틀렸다')
    }
    return { openGrid: parseActionRef(raw.openGrid) }
}

// 끌어 놓기 입력값. 화면은 fields 에 dataTransferTypes 를 싣는다(원본 getCurrentSidebarDrag 의 e.dataTransfer.types).
function parseDropInput(raw: unknown): { types: string[] } {
    if (!isRecord(raw)) {
        throw new ActionInputError('끌기 입력이 틀렸다')
    }
    const fields = raw.fields
    if (!isRecord(fields)) {
        throw new ActionInputError('끌기 입력이 틀렸다')
    }
    const types = fields.dataTransferTypes
    if (!Array.isArray(types) || !types.every((t) => typeof t === 'string')) {
        throw new ActionInputError('dataTransferTypes 가 글 목록이 아니다')
    }
    return { types: types as string[] }
}

export interface SidebarActionDeps {
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    logger: Logger
    ids: Pick<IdGenerator, 'uuid'>
    // 원본: reference/src/ts/characters.ts:876-898 (changeChar). src/app/characters/changeChar.ts 를 이 세션의 값으로 부른다.
    // reseter 는 캐릭터를 바꾸기 전에 부를 화면 초기화 함수다(원본 changeChar 의 arg.reseter).
    changeChar(session: Session, index: number, reseter: () => void): Promise<void>
    // 원본: reference/src/ts/characters.ts:842-874 (addCharacter). src/app/characters/addCharacter.ts 를 이 세션의 값으로 부른다.
    addCharacter(session: Session, reseter: () => void): Promise<void>
    // 원본: reference/src/ts/util.ts:49 (selectSingleFile). 폴더 그림을 고를 때 쓴다.
    pickFiles(session: Session, accept: string[]): Promise<PickedFile[]>
    // 원본: reference/src/ts/globalApi.svelte.ts:234 (saveAsset)
    saveAsset(data: Uint8Array, customId?: string, fileName?: string): Promise<string>
    // 원본: reference/src/ts/globalApi.svelte.ts:117-203 (getFileSrc)
    getFileSrc(path: string): Promise<string>
    // 원본 250-258행의 document.querySelector(...).scrollIntoView(...). 브라우저에서만 되는 일이라 BrowserActions.elementOps 로 시킨다.
    // 단추를 누른 세션의 브라우저 포트로 보낸다. 조립이 넘기지 않으면 스크롤만 건너뛴다(폴더를 여는 일은 그대로 한다).
    elementOps?: (session: Session, ...args: Parameters<BrowserActions['elementOps']>) => ReturnType<BrowserActions['elementOps']>
}

// 원본: reference/src/lib/SideBars/Sidebar.svelte:55-396 (스크립트)과 398-1001 의 핸들러
export function registerSidebarActions(registry: ActionRegistry, deps: SidebarActionDeps): void {
    const A = SIDEBAR_ACTION

    // 원본 414-419, 502-506, 846-851행. reseter 뒤 홈으로 돌아간다.
    registry.register<null, null>({
        name: A.home,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            reseter(session)
            session.stores.selectedCharID.set(-1)
            session.stores.PlaygroundStore.set(0)
            session.stores.OpenRealmStore.set(false)
        },
    })

    // 원본 427-435, 490-498, 834-842행. reseter 뒤 설정 창을 뒤집는다.
    registry.register<null, null>({
        name: A.toggleSettings,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            if (session.stores.settingsOpen.get()) {
                reseter(session)
                session.stores.settingsOpen.set(false)
            } else {
                reseter(session)
                session.stores.settingsOpen.set(true)
            }
        },
    })

    // 원본 445-449, 533-536, 876-880행. reseter 뒤 부모의 openGrid() 를 부른다.
    registry.register<{ openGrid: ActionRef | null }, null>({
        name: A.openGrid,
        parseArgs: parseOpenGridArgs,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session, args }) {
            reseter(session)
            await callActionRef(registry, deps.logger, session, 'Sidebar', args.openGrid, null)
        },
    })

    // 원본 460-464행. reseter 뒤 플레이그라운드로 간다.
    registry.register<null, null>({
        name: A.playground,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            reseter(session)
            session.stores.selectedCharID.set(-1)
            session.stores.PlaygroundStore.set(1)
        },
    })

    // 원본 510-518, 854-862행. 이미 플레이그라운드면 끄고, 아니면 켠다.
    registry.register<null, null>({
        name: A.togglePlayground,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            reseter(session)
            if (session.stores.selectedCharID.get() === -1 && session.stores.PlaygroundStore.get() !== 0) {
                session.stores.PlaygroundStore.set(0)
                return
            }
            session.stores.selectedCharID.set(-1)
            session.stores.PlaygroundStore.set(1)
        },
    })

    // 원본 482-484, 887-889행. 햄버거 메뉴를 열고 닫는다.
    registry.register<null, null>({
        name: A.toggleMenu,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            const state = sidebarLocalState(session.local)
            state.menuMode.set(1 - state.menuMode.get())
        },
    })

    // 원본 523-526, 867-870행. reseter 뒤 플러그인 메뉴의 콜백을 부른다.
    registry.register<{ index: number, id: string }, null>({
        name: A.pluginMenu,
        parseArgs: parsePluginMenuArgs,
        parseInput: parseNone,
        async run({ session, args }) {
            const menu = session.stores.additionalHamburgerMenu[args.index]
            if (!menu || menu.id !== args.id) {
                return
            }
            reseter(session)
            try {
                await menu.callback()
            } catch (error) {
                deps.logger.error(`사이드바 플러그인 메뉴 ${menu.name} 의 콜백에서 오류`, error)
            }
        },
    })

    // 원본 579-590, 742-753행. 캐릭터를 고른다(원본 changeChar(char.index, {reseter})).
    // 고른 캐릭터가 실제로 바뀌었고 CharConfig 가 보이면 그 화면의 open(원본 CharConfig 의 $effect.pre)을 부른다.
    registry.register<{ index: number }, null>({
        name: A.changeChar,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        async run({ session, args }) {
            const before = session.stores.selectedCharID.get()
            await deps.changeChar(session, args.index, () => reseter(session))
            if (session.stores.selectedCharID.get() !== before && charConfigVisible(session, deps)) {
                await openCharConfig(registry, session)
            }
        },
    })

    // 원본 813-815행. 캐릭터를 더한다(원본 addCharacter({reseter})).
    // 더한 캐릭터가 골라져 CharConfig 가 보이면 그 화면의 open 을 부른다.
    registry.register<null, null>({
        name: A.addCharacter,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            const before = session.stores.selectedCharID.get()
            await deps.addCharacter(session, () => reseter(session))
            if (session.stores.selectedCharID.get() !== before && charConfigVisible(session, deps)) {
                await openCharConfig(registry, session)
            }
        },
    })

    // 원본 664-675행. 폴더를 접거나 편다.
    registry.register<{ id: string }, null>({
        name: A.toggleFolder,
        parseArgs: parseIdArgs,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session, args }) {
            const state = sidebarLocalState(session.local)
            const at = state.openFolders.indexOf(args.id)
            if (at >= 0) {
                state.openFolders.splice(at, 1)
            } else {
                state.openFolders.push(args.id)
            }
        },
    })

    // 원본 604-663행. 폴더 우클릭 메뉴: 이름·색·그림을 바꾼다.
    registry.register<{ index: number }, null>({
        name: A.folderMenu,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const lang = deps.getLanguage()
            const sel = parseInt(await session.dialog.alertSelect([lang.renameFolder, lang.changeFolderColor, lang.changeFolderImage, lang.cancel]))
            if (sel === 0) {
                const oder = db.characterOrder[args.index]
                if (oder === undefined || typeof oder === 'string') {
                    return
                }
                const v = await session.dialog.alertInput(lang.changeFolderName, [], oder.name)
                if (v) {
                    oder.name = v
                    db.characterOrder[args.index] = oder
                    notifyDatabaseChanged('characterOrder')
                }
            } else if (sel === 1) {
                const colors = ['red', 'green', 'blue', 'yellow', 'indigo', 'purple', 'pink', 'default']
                const colorSel = parseInt(await session.dialog.alertSelect(colors))
                const oder = db.characterOrder[args.index]
                if (oder === undefined || typeof oder === 'string') {
                    return
                }
                oder.color = colors[colorSel].toLocaleLowerCase()
                db.characterOrder[args.index] = oder
                notifyDatabaseChanged('characterOrder')
            } else if (sel === 2) {
                const imageSel = parseInt(await session.dialog.alertSelect(['Reset to Default Image', 'Select Image File']))
                const oder = db.characterOrder[args.index]
                if (oder === undefined || typeof oder === 'string') {
                    return
                }
                if (imageSel === 0) {
                    // 원본 Sidebar.svelte:638-642: imgFile = null
                    oder.imgFile = null
                    oder.img = ''
                    db.characterOrder[args.index] = oder
                    notifyDatabaseChanged('characterOrder')
                } else if (imageSel === 1) {
                    const folderImage = (await deps.pickFiles(session, ['png', 'jpg', 'webp']))[0]
                    if (!folderImage) {
                        return
                    }
                    const folderImageData = await deps.saveAsset(folderImage.data)
                    oder.imgFile = folderImageData
                    oder.img = await deps.getFileSrc(folderImageData)
                    db.characterOrder[args.index] = oder
                    notifyDatabaseChanged('characterOrder')
                }
            }
        },
    })

    // 원본 567, 730행. 끌기 시작: currentDrag 를 기억한다(dataTransfer 설정은 화면의 'drag-set-data' 가 한다).
    registry.register<DragData, null>({
        name: A.dragStart,
        parseArgs: parseDragData,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session, args }) {
            sidebarLocalState(session.local).currentDrag.set(args)
        },
    })

    // 원본 339-341, 568, 731행. 끌기를 끝낸다.
    registry.register<null, null>({
        name: A.clearDrag,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            sidebarLocalState(session.local).currentDrag.set(null)
        },
    })

    // 원본 373-387, 570, 733행. 캐릭터를 다른 항목 위에 놓으면 폴더를 만든다.
    registry.register<DragData, { types: string[] }>({
        name: A.drop,
        parseArgs: parseDragData,
        parseInput: parseDropInput,
        run({ session, args, input, notifyDatabaseChanged }) {
            const drag = currentSidebarDrag(session, input.types)
            if (!drag) {
                return
            }
            try {
                if (createFolder(deps.getDatabase(), drag, args, deps.ids.uuid())) {
                    notifyDatabaseChanged('characterOrder')
                }
            } catch (error) {
                deps.logger.error('사이드바 끌어 놓기(폴더 만들기)에서 오류', error)
            } finally {
                sidebarLocalState(session.local).currentDrag.set(null)
            }
        },
    })

    // 원본 551-562행. 맨 위 빈 자리에 놓으면 0번으로 옮긴다.
    registry.register<null, { types: string[] }>({
        name: A.dropTop,
        parseArgs: parseNone,
        parseInput: parseDropInput,
        run({ session, input, notifyDatabaseChanged }) {
            const drag = currentSidebarDrag(session, input.types)
            if (!drag) {
                return
            }
            try {
                if (inserter(deps.getDatabase(), drag, { index: 0 })) {
                    notifyDatabaseChanged('characterOrder')
                }
            } finally {
                sidebarLocalState(session.local).currentDrag.set(null)
            }
        },
    })

    // 원본 712-725행. 폴더 안 맨 위에 놓으면 그 폴더의 0번으로 옮긴다.
    registry.register<{ folder: string }, { types: string[] }>({
        name: A.dropFolderTop,
        parseArgs: parseFolderArgs,
        parseInput: parseDropInput,
        run({ session, args, input, notifyDatabaseChanged }) {
            const drag = currentSidebarDrag(session, input.types)
            if (!drag) {
                return
            }
            try {
                if (inserter(deps.getDatabase(), drag, { index: 0, folder: args.folder })) {
                    notifyDatabaseChanged('characterOrder')
                }
            } finally {
                sidebarLocalState(session.local).currentDrag.set(null)
            }
        },
    })

    // 원본 798-809행. 항목 아래에 놓으면 그 다음 자리로 옮긴다.
    registry.register<{ index: number }, { types: string[] }>({
        name: A.dropAfter,
        parseArgs: parseIndexArgs,
        parseInput: parseDropInput,
        run({ session, args, input, notifyDatabaseChanged }) {
            const drag = currentSidebarDrag(session, input.types)
            if (!drag) {
                return
            }
            try {
                if (inserter(deps.getDatabase(), drag, { index: args.index + 1 })) {
                    notifyDatabaseChanged('characterOrder')
                }
            } finally {
                sidebarLocalState(session.local).currentDrag.set(null)
            }
        },
    })

    // 원본 772-785행. 폴더 안 항목 아래에 놓으면 그 다음 자리로 옮긴다.
    registry.register<{ index: number, folder: string }, { types: string[] }>({
        name: A.dropFolderAfter,
        parseArgs: parseIndexFolderArgs,
        parseInput: parseDropInput,
        run({ session, args, input, notifyDatabaseChanged }) {
            const drag = currentSidebarDrag(session, input.types)
            if (!drag) {
                return
            }
            try {
                if (inserter(deps.getDatabase(), drag, { index: args.index + 1, folder: args.folder })) {
                    notifyDatabaseChanged('characterOrder')
                }
            } finally {
                sidebarLocalState(session.local).currentDrag.set(null)
            }
        },
    })

    // 원본 920-925, 985-995행. 사이드바를 닫는다.
    registry.register<null, null>({
        name: A.closeSidebar,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            if (session.stores.sideBarClosing.get()) {
                return
            }
            session.stores.sideBarClosing.set(true)
        },
    })

    // 원본 911-916행. 닫는 애니메이션이 끝나면 닫힘 표시를 풀고 사이드바를 숨긴다.
    registry.register<null, null>({
        name: A.animationEnd,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            if (session.stores.sideBarClosing.get()) {
                session.stores.sideBarClosing.set(false)
                session.stores.sideBarStore.set(false)
            }
        },
    })

    // 원본 955-958행. Chat 탭.
    registry.register<null, null>({
        name: A.showChat,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            sidebarLocalState(session.local).devTool.set(false)
            session.stores.botMakerMode.set(false)
        },
    })

    // 원본 959-962행. 캐릭터 탭. CharConfig 가 보이면 그 화면의 open(원본 CharConfig 의 $effect.pre)을 부른다.
    // CharConfig 의 open 은 TTS 기본값을 DB 에 만들 수 있으므로 이 동작은 DB 를 고칠 수 있다(touchesDatabase 기본값 true).
    registry.register<null, null>({
        name: A.showCharacter,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            sidebarLocalState(session.local).devTool.set(false)
            session.stores.botMakerMode.set(true)
            if (charConfigVisible(session, deps)) {
                await openCharConfig(registry, session)
            }
        },
    })

    // 원본 964-968행. 개발 도구 탭.
    registry.register<null, null>({
        name: A.showDevTool,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            sidebarLocalState(session.local).devTool.set(true)
        },
    })

    // 원본 83-130행의 $effect. 열릴 때와 DB 가 바뀐 뒤 부른다.
    registry.register<null, null>({
        name: A.sync,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            syncFromDb(session, deps.getDatabase())
        },
    })

    // 원본 81행(sideBarClosing.set(false))과 83-130행의 $effect. 사이드바가 열릴 때 부른다. 여러 번 불러도 같다.
    // CharConfig 가 보이면 그 화면의 open 도 부른다. 그 open 은 TTS 기본값을 DB 에 만들 수 있어 이 동작은 DB 를 고칠 수 있다.
    registry.register<null, null>({
        name: A.open,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            session.stores.sideBarClosing.set(false)
            syncFromDb(session, deps.getDatabase())
            if (charConfigVisible(session, deps)) {
                await openCharConfig(registry, session)
            }
        },
    })

    // 원본 224-259행. 고른 캐릭터가 든 폴더를 열고, 100ms 뒤 그 캐릭터를 화면으로 스크롤한다.
    registry.register<null, null>({
        name: A.scrollToActiveCharacter,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session }) {
            const db = deps.getDatabase()
            const selectedId = session.stores.selectedCharID.get()
            if (selectedId === -1) {
                return
            }
            const characterId = db.characters[selectedId]?.chaId
            if (!characterId) {
                return
            }
            const state = sidebarLocalState(session.local)
            let targetFolderId: string | null = null
            for (const item of buildCharImages(db)) {
                if (item.type === 'folder') {
                    const found = item.folder.find((c) => db.characters[c.index]?.chaId === characterId)
                    if (found) {
                        targetFolderId = item.id
                        break
                    }
                }
            }
            if (targetFolderId && !state.openFolders.includes(targetFolderId)) {
                state.openFolders.push(targetFolderId)
            }
            // 원본 250-258행: setTimeout(100) 뒤 [data-char-id] 를 찾아 scrollIntoView({behavior:'smooth', block:'start'}).
            if (deps.elementOps) {
                await deps.elementOps(session, [{ target: { selector: `[data-char-id="${characterId}"]` }, op: 'scrollIntoView', behavior: 'smooth', block: 'start' }], { waitMs: 100 })
            }
        },
    })
}

// 원본 CharConfig.svelte 의 $effect.pre 는 그 컴포넌트가 만들어질 때 돈다. 서버판은 그 화면이 그려질 때
// CHAR_CONFIG_ACTION.open 을 부른다(그 동작이 등록돼 있을 때만. 등록은 CharConfig 작업자가 맡는다).
async function openCharConfig(registry: ActionRegistry, session: Session): Promise<void> {
    if (!registry.has(CHAR_CONFIG_ACTION.open)) {
        return
    }
    const result = registry.start(session, CHAR_CONFIG_ACTION.open, null, null)
    if (result.status === 'started') {
        await result.done
    }
}

// 원본 Sidebar.svelte 929-980행의 분기와 같다. CharConfig 가 실제로 그려지는 조건:
// sideBarMode 0, 캐릭터를 골랐고, 설정 창·플레이그라운드·QuickSettings·개발 도구가 아니고, 캐릭터 탭이 켜져 있을 때.
function charConfigVisible(session: Session, deps: SidebarActionDeps): boolean {
    const state = sidebarLocalState(session.local)
    if (state.sideBarMode.get() !== 0) {
        return false
    }
    const selected = session.stores.selectedCharID.get()
    if (selected < 0) {
        return false
    }
    if (session.stores.settingsOpen.get()) {
        return false
    }
    if (deps.getDatabase().characters[selected]?.chaId === '§playground') {
        return false
    }
    if (session.stores.QuickSettings.open) {
        return false
    }
    if (state.devTool.get()) {
        return false
    }
    return session.stores.botMakerMode.get()
}
