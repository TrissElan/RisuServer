import { describe, expect, it } from 'vitest'
import { createActionRegistry } from '../../session/actions'
import { createTestSession } from '../../session/session.testkit'
import { languageFor } from '../../../shared/lang'
import {
    BOOKMARK_LIST_ACTION as A,
    bookmarkEntries,
    bookmarkListLocalState,
    registerBookmarkListActions,
} from './BookmarkListActions'
import type { Chat } from '../../../domain/chat'
import type { Database } from '../../../domain/database'

// 기대값은 원본 reference/src/lib/Others/BookmarkList.svelte 의 핸들러(55-113행)를 읽어 구했다.
// 원본과 같은 모양인지는 parity/viewOthersBookmarkList.test.ts 가 원본을 mount 해 견준다.

function msg(chatId: string, data: string, over: Record<string, unknown> = {}): Chat['message'][number] {
    return { chatId, data, role: 'char', saying: '', ...over } as Chat['message'][number]
}

function chat(over: Partial<Chat> = {}): Chat {
    return { message: [], note: '', name: 'Chat 1', localLore: [], fmIndex: -1, id: 'c1', ...over } as Chat
}

function makeDb(chats: Chat[], overrides: Record<string, unknown> = {}): Database {
    const char = {
        type: 'character',
        name: 'Alice',
        chats,
        chatFolders: [],
        chatPage: 0,
        chaId: 'id-1',
        globalLore: [],
        supaMemory: false,
        customModuleToggle: '',
    }
    return {
        usePlainFetch: false,
        language: 'en',
        characters: [char],
        personas: [],
        selectedPersona: 0,
        username: 'User',
        customSidebarItems: [],
        ...overrides,
    } as unknown as Database
}

function setup(db: Database) {
    const t = createTestSession({ db })
    t.session.stores.selectedCharID.set(0)
    const registry = createActionRegistry({ logger: t.logger })
    registerBookmarkListActions(registry, {
        getDatabase: () => t.db,
        getLanguage: () => languageFor('en'),
    })
    const run = async (name: string, args: unknown, input: unknown = null) => {
        const result = registry.start(t.session, name, args, input)
        if (result.status === 'started') {
            await result.done
        }
        return result
    }
    return { ...t, registry, run }
}

// 알림창이 뜨기를 기다렸다가 답을 넣는다(입력 창의 답은 alertStore 에 글로 넣는다).
async function answerWhen(t: ReturnType<typeof setup>, type: string, msgText: string): Promise<void> {
    for (let i = 0; i < 500; i++) {
        if (t.session.stores.alertStore.get().type === type) {
            t.session.stores.alertStore.set({ type: 'none', msg: msgText })
            return
        }
        await new Promise<void>((resolve) => setTimeout(resolve, 0))
    }
    throw new Error(`알림 ${type} 이 뜨지 않았다`)
}

function sampleChat(): Chat {
    return chat({
        bookmarks: ['m2', 'm1', 'missing'],
        bookmarkNames: { m1: 'First' },
        message: [
            msg('m1', 'hello there, this is the first message of the chat'),
            msg('m2', 'second'),
        ],
    })
}

describe('BookmarkList 동작: 닫기', () => {
    it('close 는 bookmarkListOpen 을 끈다(원본 11행)', async () => {
        const t = setup(makeDb([sampleChat()]))
        t.session.stores.bookmarkListOpen.set(true)
        await t.run(A.close, null)
        expect(t.session.stores.bookmarkListOpen.get()).toBe(false)
    })
})

describe('BookmarkList 동작: 펼치기', () => {
    it('하나를 누르면 펼쳐지고 한 번 더 누르면 접힌다(원본 68-84행)', async () => {
        const t = setup(makeDb([sampleChat()]))
        const state = bookmarkListLocalState(t.session.local)
        await t.run(A.toggleExpand, { chatId: 'm1' })
        expect(state.expandedBookmarks.get()).toEqual(['m1'])
        await t.run(A.toggleExpand, { chatId: 'm1' })
        expect(state.expandedBookmarks.get()).toEqual([])
    })

    it('모두 펼친 상태에서 하나를 누르면 모두 펼침을 끄고 그 하나만 접는다(원본 69-74행)', async () => {
        const t = setup(makeDb([sampleChat()]))
        const state = bookmarkListLocalState(t.session.local)
        await t.run(A.toggleExpandAll, null)
        expect(state.expandAll.get()).toBe(true)
        await t.run(A.toggleExpand, { chatId: 'm1' })
        expect(state.expandAll.get()).toBe(false)
        // 북마크 id 중 메시지가 있는 것만 남는다(m2 만 펼쳐진다)
        expect(state.expandedBookmarks.get()).toEqual(['m2'])
    })

    it('모두 펼치기는 켜고 끌 때마다 바뀌며, 켤 때 펼친 목록을 비운다(원본 86-91행)', async () => {
        const t = setup(makeDb([sampleChat()]))
        const state = bookmarkListLocalState(t.session.local)
        await t.run(A.toggleExpand, { chatId: 'm2' })
        await t.run(A.toggleExpandAll, null)
        expect(state.expandAll.get()).toBe(true)
        expect(state.expandedBookmarks.get()).toEqual([])
        await t.run(A.toggleExpandAll, null)
        expect(state.expandAll.get()).toBe(false)
    })

    it('chatId 가 글이 아니면 거절한다', async () => {
        const t = setup(makeDb([sampleChat()]))
        const result = await t.run(A.toggleExpand, { chatId: 5 })
        expect(result).toEqual({ status: 'rejected', reason: 'invalid_args' })
    })
})

describe('BookmarkList 동작: 이름 고치기', () => {
    it('글을 넣으면 그 이름으로 바꾸고 DB 바뀜을 알린다(원본 93-99행)', async () => {
        const db = makeDb([sampleChat()])
        const t = setup(db)
        const p = t.run(A.editName, { chatId: 'm1' })
        await answerWhen(t, 'input', 'Renamed')
        await p
        expect((db.characters[0] as any).chats[0].bookmarkNames.m1).toBe('Renamed')
    })

    it('빈 글이나 공백이면 이름을 바꾸지 않는다', async () => {
        const db = makeDb([sampleChat()])
        const t = setup(db)
        const p = t.run(A.editName, { chatId: 'm1' })
        await answerWhen(t, 'input', '   ')
        await p
        expect((db.characters[0] as any).chats[0].bookmarkNames.m1).toBe('First')
    })

    it('북마크가 아닌 chatId 는 묻지도 않고 아무것도 하지 않는다', async () => {
        const db = makeDb([sampleChat()])
        const t = setup(db)
        await t.run(A.editName, { chatId: 'm9' })
        expect(t.session.stores.alertStore.get().type).toBe('none')
    })
})

describe('BookmarkList 동작: 지우기', () => {
    it('북마크 목록과 이름에서 뺀다(원본 101-108행)', async () => {
        const db = makeDb([sampleChat()])
        const t = setup(db)
        await t.run(A.removeBookmark, { chatId: 'm1' })
        const c = (db.characters[0] as any).chats[0]
        expect(c.bookmarks).toEqual(['m2', 'missing'])
        expect(c.bookmarkNames.m1).toBeUndefined()
    })

    it('북마크가 아닌 chatId 는 아무것도 바꾸지 않는다', async () => {
        const db = makeDb([sampleChat()])
        const t = setup(db)
        await t.run(A.removeBookmark, { chatId: 'm9' })
        expect((db.characters[0] as any).chats[0].bookmarks).toEqual(['m2', 'm1', 'missing'])
    })
})

describe('BookmarkList 동작: 그 메시지로 가기', () => {
    it('메시지 번호를 스크롤 요청에 넣고 창을 닫는다(원본 110-113행)', async () => {
        const t = setup(makeDb([sampleChat()]))
        t.session.stores.bookmarkListOpen.set(true)
        await t.run(A.goToChat, { chatId: 'm2' })
        expect(t.session.stores.ScrollToMessageStore.value).toBe(1)
        expect(t.session.stores.bookmarkListOpen.get()).toBe(false)
    })

    it('번호는 서버가 chatId 로 다시 찾는다(없는 북마크는 아무것도 하지 않는다)', async () => {
        const t = setup(makeDb([sampleChat()]))
        t.session.stores.bookmarkListOpen.set(true)
        await t.run(A.goToChat, { chatId: 'missing' })
        expect(t.session.stores.ScrollToMessageStore.value).toBe(-1)
        expect(t.session.stores.bookmarkListOpen.get()).toBe(true)
    })
})

describe('BookmarkList 항목 계산: bookmarkEntries', () => {
    it('북마크 id 순서대로, 메시지가 있는 것만, 같은 chatId 는 마지막 번호로 준다(원본 messageMap)', () => {
        const entries = bookmarkEntries(chat({
            bookmarks: ['b', 'a', 'gone'],
            message: [msg('a', 'x'), msg('b', 'y'), msg('a', 'z', { saying: 'who' })],
        }))
        expect(entries.map((e) => [e.chatId, e.index, e.saying])).toEqual([['b', 1, ''], ['a', 2, 'who']])
    })

    it('채팅이 없으면 빈 목록', () => {
        expect(bookmarkEntries(undefined)).toEqual([])
    })
})
