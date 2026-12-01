// 채팅 목록(원본 reference/src/lib/SideBars/SideChatList.svelte)의 이벤트 핸들러에 해당하는 동작과, 이 목록이 들고 있는 상태.
//
// 원본 핸들러 → 동작
//   새 채팅 단추 onclick (139-158행: chats.unshift(새 채팅), 그룹이면 메시지, changeChatTo(0))          → newChat
//   폴더 머리 단추 onclick (170-175행: editMode 가 아니면 folded 를 뒤집는다)                          → toggleFolder
//   폴더 색 메뉴 div onclick (195-205행: alertSelect 두 번, folder.color)                              → changeFolderColor
//   폴더 연필 div onclick (212-214행: editMode = !editMode)                                            → toggleEditMode
//   폴더 휴지통 div onclick (221-235행: alertConfirm, 폴더를 지우고 채팅의 folderId 를 null 로)         → removeFolder
//   채팅 단추 onclick (247-252, 356-360행: editMode 가 아니면 changeChatTo)                            → selectChat
//   채팅 메뉴 div onclick (263-301, 374-413행: alertChatOptions, 복사·페르소나·다중 사용자 방)          → chatMenu
//   채팅 내려받기 div onclick (317-320, 429-432행: exportChat)                                         → exportChat
//   채팅 휴지통 div onclick (327-341, 439-453행: alertConfirm, 채팅을 지운다)                           → removeChat
//   아래 내려받기 단추 onclick (466-468행: exportAllChats)                                             → exportAllChats
//   아래 올리기 단추 onclick (471-473행: importChat)                                                   → importChat
//   아래 연필 단추 onclick (476-478행: editMode = !editMode)                                           → toggleEditMode
//   아래 가지 단추 onclick (481-485행: alertStore.set({type:'branches'}))                              → openBranches
//   아래 책갈피 단추 onclick (489-491행: bookmarkListOpen = true)                                      → openBookmarkList
//   아래 폴더 더하기 단추 onclick (494-507행: chatFolders.unshift(새 폴더))                            → addFolder
//   폴더 이름 TextInput bind:value (186행)                                                             → setFolderName
//   채팅 이름 TextInput bind:value (254, 365행)                                                        → setChatName
//   그룹 orderByOrder CheckInput bind:check (518행)                                                    → setOrderByOrder
//   SortableJS 채팅 onEnd (43-79행: 끌어 놓은 자리로 chats 를 다시 만든다)                              → dropChat, dropChatContainer
//   SortableJS 폴더 onEnd (85-118행: 끌어 놓은 자리로 chatFolders·chats 를 다시 만든다)                → dropFolder, dropFolderContainer
//
// 끌어서 순서 바꾸기(SortableJS). 원본은 sortablejs 가 끄는 동안 DOM 의 요소를 직접 옮기고, onEnd 가 끝난 뒤의 DOM 순서(data-risu-chat-idx)를 읽는다.
// 서버판은 끌기를 요소의 dragstart·dragover·drop 으로 받고(브라우저 일은 data-client 말투), 놓은 자리를 요소의 위치(data-measure="self")와 clientY 로 가른다.
// 원본의 onEnd 가 배열을 다시 만드는 식은 applyChatMove·applyFolderMove 에 그대로 옮겼다.
// 원본의 SortableJS 시각 표시(chosenClass·ghostClass)는 HTML5 끌기로는 나오지 않는다(보고에 적었다).
//
// 채팅 만들기·지우기·바꾸기·내보내기는 이미 옮겨진 src/app/chat·src/app/characters 의 함수를 인자로 받은 의존으로 부른다.
// 원본은 DBState.db.characters[$selectedCharID] 를 직접 읽고 고친다. 서버판은 동작이 그 세션의 선택된 캐릭터를 DB 에서 찾아 고친다.
// 제외하는 기능(AGENTS.md '제외하는 기능' > 다중 사용자 방): 원본 296-299, 408-411행의 alertChatOptions case 2(createMultiuserRoom)는 옮기지 않는다.
import type { Chat, ChatFolder } from '../../../domain/chat'
import type { character, groupChat } from '../../../domain/character'
import { findCharacterbyId } from '../../../domain/characterLookup'
import type { Database } from '../../../domain/database'
import type { IdGenerator } from '../../../ports/id'
import type { LanguageTable } from '../../../shared/lang'
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import type { Session } from '../../session/session'
import { isRecord, parseBoolean, parseInputMeasures, parseNone, parseText, requireMeasure } from '../core/args'

export const SIDE_CHAT_LIST = 'lib/SideBars/SideChatList.svelte'

export const SIDE_CHAT_LIST_ACTION = {
    newChat: `${SIDE_CHAT_LIST}#newChat`,
    toggleFolder: `${SIDE_CHAT_LIST}#toggleFolder`,
    changeFolderColor: `${SIDE_CHAT_LIST}#changeFolderColor`,
    toggleEditMode: `${SIDE_CHAT_LIST}#toggleEditMode`,
    removeFolder: `${SIDE_CHAT_LIST}#removeFolder`,
    selectChat: `${SIDE_CHAT_LIST}#selectChat`,
    chatMenu: `${SIDE_CHAT_LIST}#chatMenu`,
    exportChat: `${SIDE_CHAT_LIST}#exportChat`,
    removeChat: `${SIDE_CHAT_LIST}#removeChat`,
    exportAllChats: `${SIDE_CHAT_LIST}#exportAllChats`,
    importChat: `${SIDE_CHAT_LIST}#importChat`,
    openBranches: `${SIDE_CHAT_LIST}#openBranches`,
    openBookmarkList: `${SIDE_CHAT_LIST}#openBookmarkList`,
    addFolder: `${SIDE_CHAT_LIST}#addFolder`,
    setFolderName: `${SIDE_CHAT_LIST}#setFolderName`,
    setChatName: `${SIDE_CHAT_LIST}#setChatName`,
    setOrderByOrder: `${SIDE_CHAT_LIST}#setOrderByOrder`,
    dropChat: `${SIDE_CHAT_LIST}#dropChat`,
    dropChatContainer: `${SIDE_CHAT_LIST}#dropChatContainer`,
    dropFolder: `${SIDE_CHAT_LIST}#dropFolder`,
    dropFolderContainer: `${SIDE_CHAT_LIST}#dropFolderContainer`,
} as const

// 끄는 것이 채팅 목록의 항목(채팅·폴더)임을 알리는 끌기 데이터 종류. 원본에는 없다(sortablejs 는 'Text' 만 넣는다). 다른 끌기(글, 파일)와 가리려고 서버판이 더했다.
export const SIDE_CHAT_DRAG_TYPE = 'application/x-risu-sidechat-drag'

// 원본: reference/src/lib/SideBars/SideChatList.svelte:29 의 $state editMode. 컴포넌트 하나에 하나이다.
export function sideChatListLocalState(local: LocalStateAccess) {
    return {
        editMode: local.store(SIDE_CHAT_LIST, 'editMode', () => false),
    }
}

export interface SideChatListActionDeps {
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    ids: Pick<IdGenerator, 'uuid'>
    // 원본: changeChatTo (reference/src/ts/globalApi.svelte.ts:2618-2637, src/app/chat/navigation.ts). 세션의 선택된 캐릭터의 채팅을 index 로 바꾼다.
    changeChatTo(session: Session, index: number): void
    // 원본: createChatCopyName (reference/src/ts/globalApi.svelte.ts:2639-2650, src/app/chat/navigation.ts)
    createChatCopyName(session: Session, name: string, type: 'Copy' | 'Branch'): string
    // 원본: exportChat (reference/src/ts/characters.ts:192-369, src/app/characters/chatExport.ts). 파일 내려받기·클립보드 쓰기까지 마친다.
    exportChat(session: Session, page: number): Promise<void>
    // 원본: exportAllChats (reference/src/ts/characters.ts:507-526, src/app/characters/chatExport.ts)
    exportAllChats(session: Session): Promise<void>
    // 원본: importChat (reference/src/ts/characters.ts:371-505, src/app/characters/chatImport.ts). 파일 고르기까지 마친다.
    importChat(session: Session): Promise<void>
}

// 원본이 DBState.db.characters[$selectedCharID] 로 읽던 캐릭터. 없으면 undefined.
function currentChar(deps: SideChatListActionDeps, session: Session): character | groupChat | undefined {
    return deps.getDatabase().characters[session.stores.selectedCharID.get()]
}

interface IndexArgs {
    index: number
}

function parseIndexArgs(raw: unknown): IndexArgs {
    if (!isRecord(raw) || typeof raw.index !== 'number' || !Number.isInteger(raw.index) || raw.index < 0) {
        throw new ActionInputError('index 가 0 이상의 정수가 아니다')
    }
    return { index: raw.index }
}

// 원본: reference/src/lib/SideBars/SideChatList.svelte:50-68 (onEnd 의 DOM 순서를 읽는 식)
// 표시 순서: 폴더마다 그 폴더의 채팅(원본 chats 배열 순서), 그 뒤 폴더가 없는 채팅(원본 chats 배열 순서).
export interface ChatContainer {
    folderId: string | null
    chats: Chat[]
}

export function buildChatContainers(char: character | groupChat): ChatContainer[] {
    const containers: ChatContainer[] = char.chatFolders.map((f) => ({ folderId: f.id, chats: char.chats.filter((c) => c.folderId === f.id) }))
    containers.push({ folderId: null, chats: char.chats.filter((c) => c.folderId == null) })
    return containers
}

// 원본: reference/src/lib/SideBars/SideChatList.svelte:43-79 (채팅 onEnd)
// 끌린 채팅을 targetFolderId 의 targetChatIdx 앞/뒤로 옮기고, 폴더 채팅을 먼저, 폴더 없는 채팅을 뒤에 모은다.
// targetChatIdx 가 null 이면 그 컨테이너의 끝에 넣는다. 폴더 채팅은 folderId 를 그 폴더의 id 로, 폴더 없는 채팅은 null 로 맞춘다.
export function applyChatMove(char: character | groupChat, oldIdx: number, targetFolderId: string | null, targetChatIdx: number | null, after: boolean): Chat[] | null {
    const dragged = char.chats[oldIdx]
    if (!dragged) {
        return null
    }
    const containers = buildChatContainers(char)
    for (const container of containers) {
        const at = container.chats.indexOf(dragged)
        if (at >= 0) {
            container.chats.splice(at, 1)
            break
        }
    }
    const target = containers.find((c) => c.folderId === targetFolderId)
    if (!target) {
        return null
    }
    let insertAt = target.chats.length
    if (targetChatIdx !== null) {
        const targetChat = char.chats[targetChatIdx]
        const pos = target.chats.indexOf(targetChat)
        if (pos >= 0) {
            insertAt = after ? pos + 1 : pos
        }
    }
    target.chats.splice(insertAt, 0, dragged)
    const newChats: Chat[] = []
    for (const container of containers) {
        for (const chat of container.chats) {
            chat.folderId = container.folderId === null ? (null as unknown as undefined) : container.folderId
            newChats.push(chat)
        }
    }
    return newChats
}

// 원본: reference/src/lib/SideBars/SideChatList.svelte:83-120 (폴더 onEnd)
// 끌린 폴더를 targetIdx 앞/뒤로 옮기고, 폴더 채팅을 새 폴더 순서대로, 그 뒤 폴더 없는 채팅을 모은다. 채팅의 folderId 는 바꾸지 않는다.
export function applyFolderMove(char: character | groupChat, oldIdx: number, targetIdx: number, after: boolean): { folders: ChatFolder[], chats: Chat[] } | null {
    const dragged = char.chatFolders[oldIdx]
    if (!dragged) {
        return null
    }
    const folders = [...char.chatFolders]
    folders.splice(oldIdx, 1)
    let insertAt = targetIdx
    if (oldIdx < targetIdx) {
        insertAt -= 1
    }
    if (after) {
        insertAt += 1
    }
    if (insertAt < 0) {
        insertAt = 0
    }
    if (insertAt > folders.length) {
        insertAt = folders.length
    }
    folders.splice(insertAt, 0, dragged)
    const newChats: Chat[] = []
    for (const folder of folders) {
        for (const chat of char.chats) {
            if (chat.folderId === folder.id) {
                newChats.push(chat)
            }
        }
    }
    for (const chat of char.chats) {
        if (chat.folderId == null) {
            newChats.push(chat)
        }
    }
    return { folders, chats: newChats }
}

// 끌기 데이터(원본에는 없다. LoreBookList 의 dragData 와 같은 JSON 모양). 끌린 항목의 종류와 배열 순번을 담는다.
interface DragData {
    kind: 'chat' | 'folder'
    idx: number
}

function parseDragData(raw: unknown): DragData | null {
    if (typeof raw !== 'string') {
        return null
    }
    try {
        const parsed = JSON.parse(raw) as unknown
        if (!isRecord(parsed) || (parsed.kind !== 'chat' && parsed.kind !== 'folder') || typeof parsed.idx !== 'number' || !Number.isInteger(parsed.idx) || parsed.idx < 0) {
            return null
        }
        return { kind: parsed.kind, idx: parsed.idx }
    } catch {
        return null
    }
}

function parseTypes(raw: unknown): string[] {
    if (!isRecord(raw) || !isRecord(raw.fields)) {
        throw new ActionInputError('끌기 입력이 틀렸다')
    }
    const types = raw.fields.dataTransferTypes
    if (!Array.isArray(types) || !types.every((t) => typeof t === 'string')) {
        throw new ActionInputError('dataTransferTypes 가 글 목록이 아니다')
    }
    return types as string[]
}

interface DropInput {
    types: string[]
    clientY: number
    dragData: string | null
    rectTop: number
    rectHeight: number
}

function parseDropInput(raw: unknown): DropInput {
    const types = parseTypes(raw)
    const fields = (raw as { fields: Record<string, unknown> }).fields
    const clientY = fields.clientY
    if (typeof clientY !== 'number' || !Number.isFinite(clientY)) {
        throw new ActionInputError('clientY 가 숫자가 아니다')
    }
    const dragData = typeof fields.dragData === 'string' ? fields.dragData : null
    const self = requireMeasure(parseInputMeasures(raw), 'self')
    return { types, clientY, dragData, rectTop: self.top, rectHeight: self.height }
}

interface DropContainerInput {
    types: string[]
    dragData: string | null
}

function parseDropContainerInput(raw: unknown): DropContainerInput {
    const types = parseTypes(raw)
    const fields = (raw as { fields: Record<string, unknown> }).fields
    const dragData = typeof fields.dragData === 'string' ? fields.dragData : null
    return { types, dragData }
}

interface DropChatArgs {
    targetIdx: number
}

function parseDropChatArgs(raw: unknown): DropChatArgs {
    if (!isRecord(raw) || typeof raw.targetIdx !== 'number' || !Number.isInteger(raw.targetIdx) || raw.targetIdx < 0) {
        throw new ActionInputError('targetIdx 가 0 이상의 정수가 아니다')
    }
    return { targetIdx: raw.targetIdx }
}

interface DropChatContainerArgs {
    folderIdx: number | null
}

function parseDropChatContainerArgs(raw: unknown): DropChatContainerArgs {
    if (!isRecord(raw)) {
        throw new ActionInputError('인자가 틀렸다')
    }
    if (raw.folderIdx === null) {
        return { folderIdx: null }
    }
    if (typeof raw.folderIdx !== 'number' || !Number.isInteger(raw.folderIdx) || raw.folderIdx < 0) {
        throw new ActionInputError('folderIdx 가 0 이상의 정수 또는 null 이 아니다')
    }
    return { folderIdx: raw.folderIdx }
}

interface DropFolderArgs {
    targetIdx: number
}

function parseDropFolderArgs(raw: unknown): DropFolderArgs {
    if (!isRecord(raw) || typeof raw.targetIdx !== 'number' || !Number.isInteger(raw.targetIdx) || raw.targetIdx < 0) {
        throw new ActionInputError('targetIdx 가 0 이상의 정수가 아니다')
    }
    return { targetIdx: raw.targetIdx }
}

// 원본: reference/src/lib/SideBars/SideChatList.svelte:39-158, 170-235, 247-345, 356-457, 466-518 (핸들러 전부)
export function registerSideChatListActions(registry: ActionRegistry, deps: SideChatListActionDeps): void {
    const A = SIDE_CHAT_LIST_ACTION

    // 원본 139-158행. 새 채팅을 chats 맨 앞에 넣고 0번으로 바꾼다. 그룹이면 원본처럼 chats[len](unshift 뒤의 마지막 요소)에 캐릭터 메시지를 넣는다.
    registry.register<null, null>({
        name: A.newChat,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const char = currentChar(deps, session)
            if (!char) {
                return
            }
            const len = char.chats.length
            char.chats.unshift({ message: [], note: '', name: `New Chat ${len + 1}`, localLore: [], fmIndex: -1, id: deps.ids.uuid() })
            if (char.type === 'group') {
                for (const c of char.characters) {
                    char.chats[len].message.push({ saying: c, role: 'char', data: findCharacterbyId(db, c, () => deps.ids.uuid()).firstMessage })
                }
            }
            deps.changeChatTo(session, 0)
            session.stores.ReloadGUIPointer.set(session.stores.ReloadGUIPointer.get() + 1)
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 170-175행. editMode 가 아니면 폴더를 접거나 편다.
    registry.register<IndexArgs, null>({
        name: A.toggleFolder,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const char = currentChar(deps, session)
            if (!char) {
                return
            }
            if (sideChatListLocalState(session.local).editMode.get()) {
                return
            }
            const folder = char.chatFolders[args.index]
            if (!folder) {
                return
            }
            folder.folded = !folder.folded
            session.stores.ReloadGUIPointer.set(session.stores.ReloadGUIPointer.get() + 1)
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 195-205행. 색을 고르면 folder.color 에 넣는다(원본처럼 두 번째 선택이 취소되면 undefined 가 된다).
    registry.register<IndexArgs, null>({
        name: A.changeFolderColor,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const char = currentChar(deps, session)
            if (!char) {
                return
            }
            const folder = char.chatFolders[args.index]
            if (!folder) {
                return
            }
            const lang = deps.getLanguage()
            const sel = parseInt(await session.dialog.alertSelect([lang.changeFolderColor, lang.cancel]))
            if (sel === 0) {
                const colors = ['red', 'green', 'blue', 'yellow', 'indigo', 'purple', 'pink', 'default']
                const colorSel = parseInt(await session.dialog.alertSelect(colors))
                folder.color = colors[colorSel]
                notifyDatabaseChanged('characters')
            }
        },
    })

    // 원본 212-214, 308-310, 420-422, 476-478행. editMode 를 뒤집는다(화면 상태만 바꾼다).
    registry.register<null, null>({
        name: A.toggleEditMode,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            const state = sideChatListLocalState(session.local)
            state.editMode.set(!state.editMode.get())
        },
    })

    // 원본 221-235행. 확인을 받으면 폴더를 지우고 그 폴더의 채팅 folderId 를 null 로 만든다.
    registry.register<IndexArgs, null>({
        name: A.removeFolder,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const char = currentChar(deps, session)
            if (!char) {
                return
            }
            const folder = char.chatFolders[args.index]
            if (!folder) {
                return
            }
            const lang = deps.getLanguage()
            const confirmed = await session.dialog.alertConfirm(`${lang.removeConfirm}${folder.name}`)
            if (!confirmed) {
                return
            }
            session.stores.ReloadGUIPointer.set(session.stores.ReloadGUIPointer.get() + 1)
            char.chatFolders.splice(args.index, 1)
            for (const chat of char.chats) {
                if (chat.folderId === folder.id) {
                    chat.folderId = null as unknown as undefined
                }
            }
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 247-252, 356-360행. editMode 가 아니면 그 채팅으로 바꾼다.
    registry.register<IndexArgs, null>({
        name: A.selectChat,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            if (sideChatListLocalState(session.local).editMode.get()) {
                return
            }
            deps.changeChatTo(session, args.index)
            session.stores.ReloadGUIPointer.set(session.stores.ReloadGUIPointer.get() + 1)
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 263-301, 374-413행. 메뉴에서 고른 일을 한다. 다중 사용자 방(2)은 제외 기능이라 아무것도 하지 않는다.
    registry.register<IndexArgs, null>({
        name: A.chatMenu,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const char = currentChar(deps, session)
            if (!char) {
                return
            }
            const chat = char.chats[args.index]
            if (!chat) {
                return
            }
            const lang = deps.getLanguage()
            const option = await session.dialog.alertChatOptions()
            if (option === 0) {
                const newChat = structuredClone(chat)
                newChat.name = deps.createChatCopyName(session, newChat.name, 'Copy')
                newChat.id = deps.ids.uuid()
                char.chats.unshift(newChat)
                deps.changeChatTo(session, 0)
                notifyDatabaseChanged('characters')
            } else if (option === 1) {
                if (chat.bindedPersona) {
                    const confirmed = await session.dialog.alertConfirm(lang.doYouWantToUnbindCurrentPersona)
                    if (confirmed) {
                        chat.bindedPersona = ''
                        session.dialog.alertNormal(lang.personaUnbindedSuccess)
                        notifyDatabaseChanged('characters')
                    }
                } else {
                    const confirmed = await session.dialog.alertConfirm(lang.doYouWantToBindCurrentPersona)
                    if (confirmed) {
                        const persona = db.personas[db.selectedPersona]
                        if (!persona.id) {
                            persona.id = deps.ids.uuid()
                        }
                        chat.bindedPersona = persona.id
                        session.dialog.alertNormal(lang.personaBindedSuccess)
                        notifyDatabaseChanged('characters')
                    }
                }
            }
        },
    })

    // 원본 317-320, 429-432행. 그 채팅을 내보낸다.
    registry.register<IndexArgs, null>({
        name: A.exportChat,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session, args }) {
            await deps.exportChat(session, args.index)
        },
    })

    // 원본 327-341, 439-453행. 채팅이 하나뿐이면 오류를 알리고, 아니면 확인을 받아 지운다.
    registry.register<IndexArgs, null>({
        name: A.removeChat,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const char = currentChar(deps, session)
            if (!char) {
                return
            }
            const chat = char.chats[args.index]
            if (!chat) {
                return
            }
            const lang = deps.getLanguage()
            if (char.chats.length === 1) {
                session.dialog.alertError(lang.errors.onlyOneChat)
                return
            }
            const confirmed = await session.dialog.alertConfirm(`${lang.removeConfirm}${chat.name}`)
            if (!confirmed) {
                return
            }
            deps.changeChatTo(session, 0)
            session.stores.ReloadGUIPointer.set(session.stores.ReloadGUIPointer.get() + 1)
            char.chats.splice(args.index, 1)
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 466-468행. 모든 채팅을 내보낸다.
    registry.register<null, null>({
        name: A.exportAllChats,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session }) {
            await deps.exportAllChats(session)
        },
    })

    // 원본 471-473행. 채팅을 가져온다.
    registry.register<null, null>({
        name: A.importChat,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            await deps.importChat(session)
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 481-485행. 가지 창을 연다.
    registry.register<null, null>({
        name: A.openBranches,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            session.stores.alertStore.set({ type: 'branches', msg: '' })
        },
    })

    // 원본 489-491행. 책갈피 목록을 연다.
    registry.register<null, null>({
        name: A.openBookmarkList,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            session.stores.bookmarkListOpen.set(true)
        },
    })

    // 원본 494-507행. 새 폴더를 chatFolders 맨 앞에 넣는다.
    registry.register<null, null>({
        name: A.addFolder,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session, notifyDatabaseChanged }) {
            const char = currentChar(deps, session)
            if (!char) {
                return
            }
            if (!char.chatFolders) {
                char.chatFolders = []
            }
            const length = char.chatFolders.length
            char.chatFolders.unshift({ id: deps.ids.uuid(), name: `New Folder ${length + 1}`, folded: false })
            session.stores.ReloadGUIPointer.set(session.stores.ReloadGUIPointer.get() + 1)
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 186행 (bind:value)
    registry.register<IndexArgs, string>({
        name: A.setFolderName,
        parseArgs: parseIndexArgs,
        parseInput: parseText,
        run({ session, args, input, notifyDatabaseChanged }) {
            const char = currentChar(deps, session)
            if (!char) {
                return
            }
            const folder = char.chatFolders[args.index]
            if (!folder) {
                return
            }
            folder.name = input
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 254, 365행 (bind:value)
    registry.register<IndexArgs, string>({
        name: A.setChatName,
        parseArgs: parseIndexArgs,
        parseInput: parseText,
        run({ session, args, input, notifyDatabaseChanged }) {
            const char = currentChar(deps, session)
            if (!char) {
                return
            }
            const chat = char.chats[args.index]
            if (!chat) {
                return
            }
            chat.name = input
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 518행 (bind:check)
    registry.register<null, boolean>({
        name: A.setOrderByOrder,
        parseArgs: parseNone,
        parseInput: parseBoolean,
        run({ session, input, notifyDatabaseChanged }) {
            const char = currentChar(deps, session)
            if (!char) {
                return
            }
            ;(char as groupChat).orderByOrder = input
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 43-79행 (채팅 onEnd). 채팅 위에 놓았을 때. 놓은 자리가 항목의 위쪽 절반이면 그 항목 앞에, 아래쪽 절반이면 뒤에 넣는다.
    registry.register<DropChatArgs, DropInput>({
        name: A.dropChat,
        parseArgs: parseDropChatArgs,
        parseInput: parseDropInput,
        run({ session, args, input, notifyDatabaseChanged }) {
            if (!input.types.includes(SIDE_CHAT_DRAG_TYPE)) {
                return
            }
            const drag = parseDragData(input.dragData)
            if (!drag || drag.kind !== 'chat') {
                return
            }
            const char = currentChar(deps, session)
            if (!char) {
                return
            }
            const oldIdx = drag.idx
            const targetIdx = args.targetIdx
            if (oldIdx >= char.chats.length || targetIdx >= char.chats.length) {
                return
            }
            if (oldIdx === targetIdx) {
                return
            }
            const targetFolderId = char.chats[targetIdx].folderId ?? null
            const after = input.clientY >= input.rectTop + input.rectHeight / 2
            const newChats = applyChatMove(char, oldIdx, targetFolderId, targetIdx, after)
            if (!newChats) {
                return
            }
            const currentChat = char.chats[char.chatPage]
            char.chats.splice(0, char.chats.length, ...newChats)
            deps.changeChatTo(session, newChats.indexOf(currentChat))
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 43-79행 (채팅 onEnd). 컨테이너의 빈 자리에 놓았을 때. 그 컨테이너의 끝에 넣는다.
    registry.register<DropChatContainerArgs, DropContainerInput>({
        name: A.dropChatContainer,
        parseArgs: parseDropChatContainerArgs,
        parseInput: parseDropContainerInput,
        run({ session, args, input, notifyDatabaseChanged }) {
            if (!input.types.includes(SIDE_CHAT_DRAG_TYPE)) {
                return
            }
            const drag = parseDragData(input.dragData)
            if (!drag || drag.kind !== 'chat') {
                return
            }
            const char = currentChar(deps, session)
            if (!char) {
                return
            }
            const oldIdx = drag.idx
            if (oldIdx >= char.chats.length) {
                return
            }
            const targetFolderId = args.folderIdx === null ? null : (char.chatFolders[args.folderIdx]?.id ?? null)
            const newChats = applyChatMove(char, oldIdx, targetFolderId, null, true)
            if (!newChats) {
                return
            }
            const currentChat = char.chats[char.chatPage]
            char.chats.splice(0, char.chats.length, ...newChats)
            deps.changeChatTo(session, newChats.indexOf(currentChat))
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 85-118행 (폴더 onEnd). 폴더 머리 위에 놓았을 때. 놓은 자리가 위쪽 절반이면 그 폴더 앞에, 아래쪽 절반이면 뒤에 넣는다.
    registry.register<DropFolderArgs, DropInput>({
        name: A.dropFolder,
        parseArgs: parseDropFolderArgs,
        parseInput: parseDropInput,
        run({ session, args, input, notifyDatabaseChanged }) {
            if (!input.types.includes(SIDE_CHAT_DRAG_TYPE)) {
                return
            }
            const drag = parseDragData(input.dragData)
            if (!drag || drag.kind !== 'folder') {
                return
            }
            const char = currentChar(deps, session)
            if (!char) {
                return
            }
            const oldIdx = drag.idx
            const targetIdx = args.targetIdx
            if (oldIdx >= char.chatFolders.length || targetIdx >= char.chatFolders.length) {
                return
            }
            if (oldIdx === targetIdx) {
                return
            }
            const after = input.clientY >= input.rectTop + input.rectHeight / 2
            const result = applyFolderMove(char, oldIdx, targetIdx, after)
            if (!result) {
                return
            }
            const currentChat = char.chats[char.chatPage]
            char.chatFolders.splice(0, char.chatFolders.length, ...result.folders)
            char.chats.splice(0, char.chats.length, ...result.chats)
            deps.changeChatTo(session, result.chats.indexOf(currentChat))
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 85-118행 (폴더 onEnd). 폴더 컨테이너의 빈 자리에 놓았을 때. 폴더 목록의 끝에 넣는다.
    registry.register<null, DropContainerInput>({
        name: A.dropFolderContainer,
        parseArgs: parseNone,
        parseInput: parseDropContainerInput,
        run({ session, input, notifyDatabaseChanged }) {
            if (!input.types.includes(SIDE_CHAT_DRAG_TYPE)) {
                return
            }
            const drag = parseDragData(input.dragData)
            if (!drag || drag.kind !== 'folder') {
                return
            }
            const char = currentChar(deps, session)
            if (!char) {
                return
            }
            const oldIdx = drag.idx
            if (oldIdx >= char.chatFolders.length) {
                return
            }
            const result = applyFolderMove(char, oldIdx, char.chatFolders.length, false)
            if (!result) {
                return
            }
            const currentChat = char.chats[char.chatPage]
            char.chatFolders.splice(0, char.chatFolders.length, ...result.folders)
            char.chats.splice(0, char.chats.length, ...result.chats)
            deps.changeChatTo(session, result.chats.indexOf(currentChat))
            notifyDatabaseChanged('characters')
        },
    })
}
