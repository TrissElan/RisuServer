import { describe, expect, it } from 'vitest'
import { CHAT_LIST_ACTION as A, chatListLocalState } from '../../app/actions/Others/ChatListActions'
import type { Chat } from '../../domain/chat'
import type { character, groupChat } from '../../domain/character'
import type { Database } from '../../domain/database'
import { createTestView } from '../core/view.testkit'
import { ChatList } from './ChatList'

// 기대값은 원본 reference/src/lib/Others/ChatList.svelte 의 마크업을 읽어 구했다.
// 원본과 같은 모양인지는 parity/viewOthersChatList.test.ts 가 원본을 mount 해 견준다.

function chat(over: Partial<Chat> = {}): Chat {
    return { message: [], note: '', name: 'Chat 1', localLore: [], fmIndex: -1, id: 'c1', ...over }
}

function makeDb(overrides: Record<string, unknown> = {}): Database {
    const char = {
        type: 'character',
        name: 'Alice',
        chats: [chat()],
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
        customPromptTemplateToggle: '',
        globalChatVariables: {},
        jailbreak: '',
        jailbreakToggle: false,
        hypaV3: false,
        hypaV3Presets: [],
        hypaV3PresetId: 0,
        promptTemplate: undefined,
        modules: [],
        enabledModules: [],
        moduleIntergration: '',
        ...overrides,
    } as unknown as Database
}

function setupView(db: Database = makeDb(), charIndex = 0) {
    const t = createTestView({ db })
    t.session.stores.selectedCharID.set(charIndex)
    return t
}

async function render(db: Database = makeDb(), charIndex = 0, close?: { name: string }): Promise<string> {
    const t = setupView(db, charIndex)
    return (await ChatList({ close }, t.ctx)).html
}

describe('ChatList 화면', () => {
    it('창과 머리, 채팅 항목, 아래 도구 줄을 그린다(원본 18-105행)', async () => {
        const got = await render()
        expect(got).toContain('<div class="absolute w-full h-full z-40 bg-black/50 flex justify-center items-center">')
        expect(got).toContain('Chat List')
        expect(got).toContain('<span>Chat 1</span>')
        expect(got).toContain(`data-act="${A.close}"`)
        expect(got).toContain(`data-act="${A.selectChat}"`)
        expect(got).toContain(`data-act="${A.exportChat}"`)
        expect(got).toContain(`data-act="${A.removeChat}"`)
        expect(got).toContain(`data-act="${A.newChat}"`)
        expect(got).toContain(`data-act="${A.importChat}"`)
        expect(got).toContain(`data-act="${A.toggleEditMode}"`)
    })

    it('범위 class 를 안쪽 상자에 단다(원본 107-111행)', async () => {
        const got = await render()
        expect(got).toContain('break-any rounded-md flex flex-col max-w-3xl w-72 max-h-full overflow-y-auto svelte-1i9b6sz')
    })

    it('지금 채팅에 bg-selected 를 단다(원본 34행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chats = [chat({ id: 'c1', name: 'A' }), chat({ id: 'c2', name: 'B' })]
        char.chatPage = 1
        const got = await render(db)
        expect(got).toContain('class="flex items-center text-textcolor border-t-1 border-solid border-0 border-darkborderc p-2 cursor-pointer"')
        expect(got).toContain('class="flex items-center text-textcolor border-t-1 border-solid border-0 border-darkborderc p-2 cursor-pointer bg-selected"')
    })

    it('editMode 면 이름을 TextInput 으로 그리고 setChatName 을 단다(원본 35-39행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chats = [chat({ id: 'c1', name: 'In Edit' })]
        const t = setupView(db)
        chatListLocalState(t.session.local).editMode.set(true)
        const got = (await ChatList({}, t.ctx)).html
        expect(got).toContain('value="In Edit"')
        expect(got).toContain(`data-act-input="${A.setChatName}" data-args-input="{&quot;index&quot;:0}"`)
        expect(got).not.toContain('<span>In Edit</span>')
    })

    it('close 동작 참조를 닫기·고르기·새 채팅 인자에 싣는다(원본 23, 29-34, 71-90행)', async () => {
        const got = await render(makeDb(), 0, { name: 'test#close' })
        expect(got).toContain(`data-act="${A.close}" data-args="{&quot;close&quot;:{&quot;name&quot;:&quot;test#close&quot;}}"`)
        expect(got).toContain(`data-act="${A.selectChat}" data-args="{&quot;index&quot;:0,&quot;close&quot;:{&quot;name&quot;:&quot;test#close&quot;}}"`)
        expect(got).toContain(`data-act="${A.newChat}" data-args="{&quot;close&quot;:{&quot;name&quot;:&quot;test#close&quot;}}"`)
    })

    it('내려받기·휴지통은 stopPropagation 을 단다(원본 42, 50행)', async () => {
        const got = await render()
        expect(got).toContain(`data-act="${A.exportChat}" data-args="{&quot;index&quot;:0}" data-stop`)
        expect(got).toContain(`data-act="${A.removeChat}" data-args="{&quot;index&quot;:0}" data-stop`)
    })

    it('그룹도 같은 목록을 그린다(원본 28-69행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as groupChat
        ;(char as unknown as Record<string, unknown>).type = 'group'
        ;(char as unknown as Record<string, unknown>).characters = []
        ;(char as unknown as Record<string, unknown>).chats = [chat({ id: 'c1', name: 'Group Chat' })]
        const got = await render(db)
        expect(got).toContain('<span>Group Chat</span>')
        expect(got).toContain(`data-act="${A.selectChat}"`)
    })
})
