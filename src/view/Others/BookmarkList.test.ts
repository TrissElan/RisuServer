import { describe, expect, it } from 'vitest'
import { BOOKMARK_LIST_ACTION as A, bookmarkListLocalState } from '../../app/actions/Others/BookmarkListActions'
import type { Chat } from '../../domain/chat'
import type { Database } from '../../domain/database'
import { createTestView } from '../core/view.testkit'
import { BookmarkList } from './BookmarkList'

// 기대값은 원본 reference/src/lib/Others/BookmarkList.svelte 의 마크업(117-213행)을 읽어 구했다.
// 원본과 같은 모양인지는 parity/viewOthersBookmarkList.test.ts 가 원본을 mount 해 견준다.

function chat(over: Partial<Chat> = {}): Chat {
    return { message: [], note: '', name: 'Chat 1', localLore: [], fmIndex: -1, id: 'c1', ...over } as Chat
}

function makeDb(chats: Chat[], type: 'character' | 'group' = 'character'): Partial<Database> {
    const char = {
        type,
        name: 'Alice',
        image: '',
        chats,
        chatFolders: [],
        chatPage: 0,
        chaId: 'id-1',
        globalLore: [],
        supaMemory: false,
        customModuleToggle: '',
        characters: [],
    }
    return { characters: [char], username: 'User', personas: [] } as unknown as Partial<Database>
}

function setup(chats: Chat[], type: 'character' | 'group' = 'character') {
    const t = createTestView({ db: makeDb(chats, type) })
    t.session.stores.selectedCharID.set(0)
    // 펼친 Chat 이 쓰는 본문 서비스. 본문 변환은 이 시험의 일이 아니므로 글을 그대로 돌려준다(ChatBody.test.ts 와 같은 방식으로 채운다).
    const slots = t.ctx.services as typeof t.ctx.services & Record<string, unknown>
    slots.risuChatParser = (text: string) => text
    slots.parseMarkdown = async (data: string) => data
    slots.postTranslationParse = (data: string) => data
    slots.trimMarkdown = (data: string) => data
    slots.addMetadataToElement = (data: string) => data
    slots.translateHTML = async (data: string) => data
    slots.getModuleAssets = () => []
    return t
}

describe('BookmarkList 화면', () => {
    it('북마크가 없으면 없다는 글만 보인다(원본 151-152행)', async () => {
        const t = setup([chat({ message: [], bookmarks: [] })])
        const html = (await BookmarkList({}, t.ctx)).html
        expect(html).toContain('No Bookmarks')
        expect(html).not.toContain('flex flex-col gap-2')
    })

    it('이름이 없는 북마크는 글 앞 30자와 ...으로 보인다(원본 164행)', async () => {
        const long = 'x'.repeat(40)
        const t = setup([chat({
            bookmarks: ['a'],
            message: [{ chatId: 'a', data: long, role: 'char' } as never],
        })])
        const html = (await BookmarkList({}, t.ctx)).html
        expect(html).toContain('x'.repeat(30) + '...')
        expect(html).not.toContain('x'.repeat(31))
    })

    it('이름이 있는 북마크는 그 이름이 보이고, 메시지가 없는 북마크 id 는 건너뛴다', async () => {
        const t = setup([chat({
            bookmarks: ['a', 'gone'],
            bookmarkNames: { a: 'My Name' },
            message: [{ chatId: 'a', data: 'hello', role: 'char' } as never],
        })])
        const html = (await BookmarkList({}, t.ctx)).html
        expect(html).toContain('My Name')
        expect(html.split('border border-darkborderc rounded-lg').length - 1).toBe(1)
    })

    it('펼치지 않은 항목에는 Chat 이 없다(원본 178행의 {#if} 거짓 갈래)', async () => {
        const t = setup([chat({
            bookmarks: ['a'],
            message: [{ chatId: 'a', data: 'hello', role: 'char' } as never],
        })])
        const html = (await BookmarkList({}, t.ctx)).html
        expect(html).not.toContain('border-t border-darkborderc')
    })

    it('항목을 펼치면 그 아래에 펼친 내용이 보인다', async () => {
        const t = setup([chat({
            bookmarks: ['a'],
            message: [{ chatId: 'a', data: 'hello', role: 'char' } as never],
        })])
        bookmarkListLocalState(t.session.local).expandedBookmarks.set(['a'])
        const html = (await BookmarkList({}, t.ctx)).html
        expect(html).toContain('p-1 border-t border-darkborderc')
    })

    it('모두 펼치기가 켜져 있으면 모든 항목이 펼쳐지고 단추가 접기 모양이다(원본 139-143행)', async () => {
        const t = setup([chat({
            bookmarks: ['a'],
            message: [{ chatId: 'a', data: 'hello', role: 'char' } as never],
        })])
        bookmarkListLocalState(t.session.local).expandAll.set(true)
        const html = (await BookmarkList({}, t.ctx)).html
        expect(html).toContain('p-1 border-t border-darkborderc')
        expect(html).toContain('Collapse All')
    })

    it('닫기와 Esc 와 바깥 배경 동작이 붙는다', async () => {
        const t = setup([chat({ bookmarks: [], message: [] })])
        const html = (await BookmarkList({}, t.ctx)).html
        expect(html).toContain(`data-act="${A.close}"`)
        expect(html).toContain(`data-act-dockeydown="${A.close}"`)
        expect(html).toContain(`data-key-dockeydown="Escape"`)
    })

    it('그룹 채팅에서도 그린다', async () => {
        const t = setup([chat({ bookmarks: ['a'], message: [{ chatId: 'a', data: 'hi', role: 'char', saying: '' } as never] })], 'group')
        const html = (await BookmarkList({}, t.ctx)).html
        expect(html).toContain('hi...')
    })
})
