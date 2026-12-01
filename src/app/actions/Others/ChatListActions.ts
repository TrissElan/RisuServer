// 채팅 목록(원본 reference/src/lib/Others/ChatList.svelte)의 이벤트 핸들러에 해당하는 동작과, 이 목록이 들고 있는 상태.
//
// 원본 핸들러 → 동작
//   닫기 단추 onclick (close. 23-25행)                                                              → close (인자 close: 부모의 동작 참조)
//   채팅 단추 onclick (editMode 가 아니면 changeChatTo(i), close. 29-34행)                          → selectChat (인자 index, close)
//   채팅 내려받기 div onclick (e.stopPropagation, exportChat(i). 41-46행)                            → exportChat (인자 index)
//   채팅 휴지통 div onclick (e.stopPropagation, 하나뿐이면 오류, 확인 뒤 changeChatTo(0)·splice. 49-64행) → removeChat (인자 index)
//   더하기 단추 onclick (chats.unshift, 그룹이면 chats[len] 에 메시지, changeChatTo(len), close. 71-90행) → newChat (인자 close)
//   올리기 단추 onclick (importChat. 93-95행)                                                        → importChat
//   연필 단추 onclick (editMode = !editMode. 98-100행)                                               → toggleEditMode
//   채팅 이름 TextInput bind:value (36행)                                                            → setChatName (인자 index)
//
// 원본은 DBState.db.characters[$selectedCharID] 를 직접 읽고 고친다. 서버판은 동작이 그 세션의 선택된 캐릭터를 DB 에서 찾아 고친다.
// 원본의 changeChatTo·exportChat·importChat 은 이미 옮겨진 src/app/chat·src/app/characters 의 함수를 인자로 받은 의존으로 부른다.
// 원본 ChatList 는 SideChatList 와 달리 새 채팅을 만든 뒤 changeChatTo(len)(옛 마지막 채팅)으로 바꾸고, 그룹 메시지도 chats[len](옛 마지막 채팅)에 넣는다.
// 그 동작을 그대로 옮긴다(개선하지 않는다).
import type { character, groupChat } from '../../../domain/character'
import { findCharacterbyId } from '../../../domain/characterLookup'
import type { Database } from '../../../domain/database'
import type { IdGenerator } from '../../../ports/id'
import type { Logger } from '../../../ports/logger'
import type { LanguageTable } from '../../../shared/lang'
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import type { Session } from '../../session/session'
import { callActionRef } from '../core/callRef'
import type { ActionRef } from '../core/callRef'
import { isRecord, parseActionRef, parseNone, parseText } from '../core/args'

export const CHAT_LIST = 'lib/Others/ChatList.svelte'

export const CHAT_LIST_ACTION = {
    close: `${CHAT_LIST}#close`,
    selectChat: `${CHAT_LIST}#selectChat`,
    exportChat: `${CHAT_LIST}#exportChat`,
    removeChat: `${CHAT_LIST}#removeChat`,
    newChat: `${CHAT_LIST}#newChat`,
    importChat: `${CHAT_LIST}#importChat`,
    toggleEditMode: `${CHAT_LIST}#toggleEditMode`,
    setChatName: `${CHAT_LIST}#setChatName`,
} as const

// 원본: reference/src/lib/Others/ChatList.svelte:13 의 $state editMode. 컴포넌트 하나에 하나이다.
export function chatListLocalState(local: LocalStateAccess) {
    return {
        editMode: local.store(CHAT_LIST, 'editMode', () => false),
    }
}

export interface ChatListActionDeps {
    logger: Logger
    getDatabase: () => Database
    getLanguage: () => LanguageTable
    ids: Pick<IdGenerator, 'uuid'>
    // 원본: changeChatTo (reference/src/ts/globalApi.svelte.ts:2618-2637, src/app/chat/navigation.ts). 세션의 선택된 캐릭터의 채팅을 index 로 바꾼다.
    changeChatTo(session: Session, index: number): void
    // 원본: exportChat (reference/src/ts/characters.ts:192-369, src/app/characters/chatExport.ts). 파일 내려받기·클립보드 쓰기까지 마친다.
    exportChat(session: Session, index: number): Promise<void>
    // 원본: importChat (reference/src/ts/characters.ts:371-505, src/app/characters/chatImport.ts). 파일 고르기까지 마친다.
    importChat(session: Session): Promise<void>
}

// 원본이 DBState.db.characters[$selectedCharID] 로 읽던 캐릭터. 없으면 undefined.
function currentChar(deps: ChatListActionDeps, session: Session): character | groupChat | undefined {
    return deps.getDatabase().characters[session.stores.selectedCharID.get()]
}

interface IndexArgs {
    index: number
}

// 음수·소수·글은 여기서 거절한다(ActionInputError). 개수 범위(채팅 수 미만)는 바뀔 수 있는 DB 를 봐야 하므로 실행할 때 hasChatAt 로 본다.
function parseIndexArgs(raw: unknown): IndexArgs {
    if (!isRecord(raw) || typeof raw.index !== 'number' || !Number.isInteger(raw.index) || raw.index < 0) {
        throw new ActionInputError('index 가 0 이상의 정수가 아니다')
    }
    return { index: raw.index }
}

// 지금 선택된 캐릭터에 index 번째 채팅이 있는지(0 이상 채팅 수 미만). 없으면 동작은 아무것도 하지 않는다.
function hasChatAt(deps: ChatListActionDeps, session: Session, index: number): boolean {
    const char = currentChar(deps, session)
    return char !== undefined && index >= 0 && index < char.chats.length
}

interface CloseArgs {
    close: ActionRef | null
}

function parseCloseArgs(raw: unknown): CloseArgs {
    if (raw === null || raw === undefined) {
        return { close: null }
    }
    if (!isRecord(raw)) {
        throw new ActionInputError('인자가 틀렸다')
    }
    return { close: parseActionRef(raw.close) }
}

interface SelectChatArgs extends CloseArgs {
    index: number
}

function parseSelectChatArgs(raw: unknown): SelectChatArgs {
    const { index } = parseIndexArgs(raw)
    return { index, close: parseActionRef((raw as Record<string, unknown>).close) }
}

// 원본: reference/src/lib/Others/ChatList.svelte:18-105 (이벤트 핸들러 전부)
export function registerChatListActions(registry: ActionRegistry, deps: ChatListActionDeps): void {
    const A = CHAT_LIST_ACTION
    const callClose = (session: Session, who: string, ref: ActionRef | null) =>
        callActionRef(registry, deps.logger, session, who, ref, null)

    // 원본 23-25행. 부모의 close 동작을 부른다.
    registry.register<CloseArgs, null>({
        name: A.close,
        parseArgs: parseCloseArgs,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session, args }) {
            await callClose(session, A.close, args.close)
        },
    })

    // 원본 29-34행. editMode 가 아니면 그 채팅으로 바꾸고 close 를 부른다.
    registry.register<SelectChatArgs, null>({
        name: A.selectChat,
        parseArgs: parseSelectChatArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            if (chatListLocalState(session.local).editMode.get()) {
                return
            }
            // 화면과 서버 상태가 어긋나 없는 채팅 번호가 와도(예: 다른 세션이 채팅을 지운 뒤) 아무것도 하지 않는다.
            if (!hasChatAt(deps, session, args.index)) {
                return
            }
            deps.changeChatTo(session, args.index)
            notifyDatabaseChanged('characters')
            await callClose(session, A.selectChat, args.close)
        },
    })

    // 원본 41-46행. 그 채팅을 내보낸다. 없는 채팅 번호면 아무것도 하지 않는다.
    registry.register<IndexArgs, null>({
        name: A.exportChat,
        parseArgs: parseIndexArgs,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session, args }) {
            if (!hasChatAt(deps, session, args.index)) {
                return
            }
            await deps.exportChat(session, args.index)
        },
    })

    // 원본 49-64행. 채팅이 하나뿐이면 오류를 알리고, 아니면 확인을 받아 지운다.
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
            char.chats.splice(args.index, 1)
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 71-90행. 새 채팅을 chats 맨 앞에 넣고, 그룹이면 chats[len](옛 마지막 채팅)에 캐릭터 메시지를 넣은 뒤 changeChatTo(len) 으로 바꾸고 close 를 부른다.
    registry.register<CloseArgs, null>({
        name: A.newChat,
        parseArgs: parseCloseArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const db = deps.getDatabase()
            const char = currentChar(deps, session)
            if (!char) {
                return
            }
            const len = char.chats.length
            char.chats.unshift({ message: [], note: '', name: `New Chat ${len + 1}`, localLore: [], fmIndex: -1 })
            if (char.type === 'group') {
                for (const c of char.characters) {
                    char.chats[len].message.push({ saying: c, role: 'char', data: findCharacterbyId(db, c, () => deps.ids.uuid()).firstMessage })
                }
            }
            deps.changeChatTo(session, len)
            notifyDatabaseChanged('characters')
            await callClose(session, A.newChat, args.close)
        },
    })

    // 원본 93-95행. 채팅을 가져온다.
    registry.register<null, null>({
        name: A.importChat,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session, notifyDatabaseChanged }) {
            await deps.importChat(session)
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 98-100행. editMode 를 뒤집는다(화면 상태만 바꾼다).
    registry.register<null, null>({
        name: A.toggleEditMode,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            const state = chatListLocalState(session.local)
            state.editMode.set(!state.editMode.get())
        },
    })

    // 원본 36행 (bind:value)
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
}
