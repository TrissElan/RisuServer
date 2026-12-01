// 북마크 창(원본 reference/src/lib/Others/BookmarkList.svelte)의 이벤트 핸들러에 해당하는 동작과, 이 창이 들고 있는 상태.
//
// 원본 핸들러 → 동작
//   바깥 배경 onclick (e.target === e.currentTarget 일 때 close. 119-123행)                       → close (화면: self)
//   바깥 배경 onkeydown (대상이 자신이고 Enter 또는 빈칸. 124-128행)                             → close (화면: self, keys Enter·빈칸)
//   창 전체 window keydown (Escape 면 close. 56-66행)                                            → close (화면: 문서 키 입력 dockeydown)
//   닫기 단추 onclick (close. 145-147행)                                                         → close
//   모두 펼치기·접기 단추 onclick (toggleExpandAll. 134-138행)                                   → toggleExpandAll
//   항목 머리 onclick·Enter (toggleExpand(chatId). 157-162행)                                    → toggleExpand (인자 chatId)
//   가기 단추 onclick (stopPropagation, goToChat(originalIndex). 166-168행)                      → goToChat (인자 chatId)
//   연필 단추 onclick (stopPropagation, editName(chatId). 169-171행)                             → editName (인자 chatId)
//   휴지통 단추 onclick (stopPropagation, removeBookmark(chatId). 172-174행)                     → removeBookmark (인자 chatId)
//
// 옮긴 방식
// - 원본의 $state expandedBookmarks(Set) 는 ctx.local 에 id 의 배열로 둔다(순서는 쓰지 않는다). expandAll 도 ctx.local 이다.
// - 원본의 $derived messageMap·bookmarkedMessages 는 bookmarkEntries() 가 계산한다. 화면과 동작이 같은 함수를 쓴다.
// - 가기의 번호(originalIndex)는 브라우저가 보내지 않는다. 서버가 chatId 로 지금 채팅에서 다시 찾는다.
// - 브라우저가 보낸 chatId 는 지금 채팅의 bookmarks 에 있는 것만 받는다(아니면 아무것도 하지 않는다).
// - 원본 editName 의 alertInput 은 session.dialog.alertInput 으로 한다. 빈 글·공백이면 아무것도 바꾸지 않는다.
//
// 잇는 방법(조립을 맡은 작업자가 읽는다)
// - 등록: registerBookmarkListActions(registry, { getDatabase, getLanguage }). getDatabase 는 DB 를 돌려주는 함수, getLanguage 는 지금 고른 언어 표.
// - 화면 함수 호출: await BookmarkList({}, ctx). props 는 없다. 창을 여는 쪽(사이드바의 책갈피 단추)이 bookmarkListOpen 을 세운 뒤 그린다.
// - 화면의 영역 id: regionId(BOOKMARK_LIST).
// - 의존 타입 BookmarkListActionDeps 는 이 파일에 있다.
import type { Chat, MessageGenerationInfo } from '../../../domain/chat'
import type { character, groupChat } from '../../../domain/character'
import type { Database } from '../../../domain/database'
import type { LanguageTable } from '../../../shared/lang'
import { ActionInputError } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import type { LocalStateAccess } from '../../session/localState'
import type { Session } from '../../session/session'
import { isRecord, parseNone } from '../core/args'

export const BOOKMARK_LIST = 'lib/Others/BookmarkList.svelte'

export const BOOKMARK_LIST_ACTION = {
    close: `${BOOKMARK_LIST}#close`,
    toggleExpand: `${BOOKMARK_LIST}#toggleExpand`,
    toggleExpandAll: `${BOOKMARK_LIST}#toggleExpandAll`,
    editName: `${BOOKMARK_LIST}#editName`,
    removeBookmark: `${BOOKMARK_LIST}#removeBookmark`,
    goToChat: `${BOOKMARK_LIST}#goToChat`,
} as const

// 원본: reference/src/lib/Others/BookmarkList.svelte:53-54 의 $state expandedBookmarks·expandAll
export function bookmarkListLocalState(local: LocalStateAccess) {
    return {
        expandedBookmarks: local.store<string[]>(BOOKMARK_LIST, 'expandedBookmarks', () => []),
        expandAll: local.store(BOOKMARK_LIST, 'expandAll', () => false),
    }
}

export interface BookmarkEntry {
    chatId: string
    // 원본 originalIndex: 메시지 목록에서 그 chatId 의 번호(같은 chatId 가 여럿이면 마지막 것. 원본 messageMap 의 덮어쓰기와 같다)
    index: number
    // 원본 $derived messageMap 의 메시지(saying 이 없으면 '')
    saying: string
    data: string
    role: string | null
    generationInfo: MessageGenerationInfo | null
}

// 원본: BookmarkList.svelte:15-51 (messageMap, bookmarkedMessages). 북마크 id 순서대로, 메시지가 있는 것만 돌려준다.
export function bookmarkEntries(chat: Chat | undefined): BookmarkEntry[] {
    if (!chat) {
        return []
    }
    const map = new Map<string, { index: number, message: Chat['message'][number] }>()
    chat.message.forEach((message, index) => {
        if (message.chatId !== undefined) {
            map.set(message.chatId, { index, message })
        }
    })
    const out: BookmarkEntry[] = []
    for (const id of chat.bookmarks ?? []) {
        const found = map.get(id)
        if (!found) {
            continue
        }
        out.push({
            chatId: id,
            index: found.index,
            saying: found.message.saying ?? '',
            data: found.message.data,
            role: found.message.role ?? null,
            generationInfo: found.message.generationInfo ?? null,
        })
    }
    return out
}

export interface BookmarkListActionDeps {
    // 원본의 DBState.db. 동작이 지금 DB 를 읽고 고친다.
    getDatabase(): Database
    // 원본 language 스토어. alertInput 의 글에 쓴다.
    getLanguage(): LanguageTable
}

// 원본이 DBState.db.characters[$selectedCharID] 로 읽던 캐릭터와 지금 채팅
function currentChat(deps: BookmarkListActionDeps, session: Session): { char: character | groupChat, chat: Chat } | null {
    const char = deps.getDatabase().characters[session.stores.selectedCharID.get()]
    if (!char) {
        return null
    }
    const chat = char.chats[char.chatPage]
    if (!chat) {
        return null
    }
    return { char, chat }
}

interface ChatIdArgs {
    chatId: string
}

function parseChatIdArgs(raw: unknown): ChatIdArgs {
    if (!isRecord(raw) || typeof raw.chatId !== 'string' || raw.chatId === '') {
        throw new ActionInputError('chatId 가 글이 아니다')
    }
    return { chatId: raw.chatId }
}

// 지금 채팅의 북마크인지(화면과 서버 상태가 어긋나 없는 id 가 와도 아무것도 하지 않는다)
function isBookmarked(chat: Chat, chatId: string): boolean {
    return (chat.bookmarks ?? []).includes(chatId)
}

// 원본: reference/src/lib/Others/BookmarkList.svelte:55-113 (핸들러 전부)
export function registerBookmarkListActions(registry: ActionRegistry, deps: BookmarkListActionDeps): void {
    const A = BOOKMARK_LIST_ACTION

    // 원본 11행 close. 바깥 배경, Escape, 닫기 단추가 모두 부른다.
    registry.register<null, null>({
        name: A.close,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            session.stores.bookmarkListOpen.set(false)
        },
    })

    // 원본 86-91행
    registry.register<null, null>({
        name: A.toggleExpandAll,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            const state = bookmarkListLocalState(session.local)
            const next = !state.expandAll.get()
            state.expandAll.set(next)
            if (next) {
                state.expandedBookmarks.set([])
            }
        },
    })

    // 원본 68-84행. 모두 펼친 상태에서 하나를 누르면 나머지는 펼친 채로 그 하나만 접는다.
    registry.register<ChatIdArgs, null>({
        name: A.toggleExpand,
        parseArgs: parseChatIdArgs,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session, args }) {
            const current = currentChat(deps, session)
            if (!current) {
                return
            }
            const state = bookmarkListLocalState(session.local)
            if (state.expandAll.get()) {
                state.expandAll.set(false)
                const allIds = bookmarkEntries(current.chat).map((entry) => entry.chatId)
                state.expandedBookmarks.set(allIds.filter((id) => id !== args.chatId))
                return
            }
            const expanded = state.expandedBookmarks.get()
            if (expanded.includes(args.chatId)) {
                state.expandedBookmarks.set(expanded.filter((id) => id !== args.chatId))
            } else {
                state.expandedBookmarks.set([...expanded, args.chatId])
            }
        },
    })

    // 원본 93-99행. 기존 이름을 기본값으로 묻고, 글이 있으면 바꾼다.
    registry.register<ChatIdArgs, null>({
        name: A.editName,
        parseArgs: parseChatIdArgs,
        parseInput: parseNone,
        async run({ session, args, notifyDatabaseChanged }) {
            const first = currentChat(deps, session)
            if (!first || !isBookmarked(first.chat, args.chatId)) {
                return
            }
            const current = first.chat.bookmarkNames?.[args.chatId] || ''
            const newName = await session.dialog.alertInput(deps.getLanguage().bookmarkAskNameOrCancel, [], current)
            // 묻는 동안 채팅이 바뀌었을 수 있으니 다시 찾는다.
            const now = currentChat(deps, session)
            if (!newName || newName.trim() === '' || !now || !isBookmarked(now.chat, args.chatId)) {
                return
            }
            now.chat.bookmarkNames ??= {}
            now.chat.bookmarkNames[args.chatId] = newName
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 101-108행. 북마크 목록에서 빼고 이름도 지운다.
    registry.register<ChatIdArgs, null>({
        name: A.removeBookmark,
        parseArgs: parseChatIdArgs,
        parseInput: parseNone,
        run({ session, args, notifyDatabaseChanged }) {
            const current = currentChat(deps, session)
            if (!current || !isBookmarked(current.chat, args.chatId)) {
                return
            }
            const bookmarks = current.chat.bookmarks ?? []
            bookmarks.splice(bookmarks.indexOf(args.chatId), 1)
            if (current.chat.bookmarkNames) {
                delete current.chat.bookmarkNames[args.chatId]
            }
            notifyDatabaseChanged('characters')
        },
    })

    // 원본 110-113행. 그 메시지 번호로 스크롤을 요청하고 창을 닫는다. 번호는 서버가 chatId 로 다시 찾는다.
    registry.register<ChatIdArgs, null>({
        name: A.goToChat,
        parseArgs: parseChatIdArgs,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session, args }) {
            const current = currentChat(deps, session)
            if (!current || !isBookmarked(current.chat, args.chatId)) {
                return
            }
            const entry = bookmarkEntries(current.chat).find((e) => e.chatId === args.chatId)
            if (!entry) {
                return
            }
            session.stores.ScrollToMessageStore.value = entry.index
            session.stores.bookmarkListOpen.set(false)
        },
    })
}
