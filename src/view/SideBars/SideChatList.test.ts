import { describe, expect, it } from 'vitest'
import { createActionRegistry } from '../../app/session/actions'
import {
    SIDE_CHAT_DRAG_TYPE,
    SIDE_CHAT_LIST_ACTION as A,
    applyChatMove,
    applyFolderMove,
    buildChatContainers,
    registerSideChatListActions,
    sideChatListLocalState,
} from '../../app/actions/SideBars/SideChatListActions'
import type { Chat, ChatFolder } from '../../domain/chat'
import type { character, groupChat } from '../../domain/character'
import type { Database } from '../../domain/database'
import { createTestView } from '../core/view.testkit'
import { SideChatList } from './SideChatList'

// 기대값은 원본 reference/src/lib/SideBars/SideChatList.svelte 의 마크업과 핸들러를 읽어 구했다.
// 원본과 같은 모양인지는 parity/viewSideBarSideChatList.test.ts 가 원본을 mount 해 견준다.

function chat(over: Partial<Chat> = {}): Chat {
    return { message: [], note: '', name: 'Chat 1', localLore: [], fmIndex: -1, id: 'c1', ...over }
}

function folder(over: Partial<ChatFolder> = {}): ChatFolder {
    return { id: 'f1', name: 'Folder 1', folded: false, ...over }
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

async function render(db: Database = makeDb(), charIndex = 0): Promise<string> {
    const t = setupView(db, charIndex)
    return (await SideChatList({ chara: t.db.characters[charIndex] }, t.ctx)).html
}

interface Calls {
    changeChatTo: number[]
    exportChat: number[]
    exportAllChats: number
    importChat: number
}

function setupActions(db: Database = makeDb(), charIndex = 0) {
    const t = setupView(db, charIndex)
    const calls: Calls = { changeChatTo: [], exportChat: [], exportAllChats: 0, importChat: 0 }
    const registry = createActionRegistry({ logger: t.logger })
    registerSideChatListActions(registry, {
        getDatabase: () => t.db,
        getLanguage: () => t.ctx.language,
        ids: { uuid: () => 'new-id' },
        changeChatTo(session, index) {
            calls.changeChatTo.push(index)
            const char = t.db.characters[session.stores.selectedCharID.get()]
            if (index >= 0 && char) {
                char.chatPage = index
            }
        },
        createChatCopyName: (_session, name) => `${name} (Copy)`,
        exportChat: async (_session, page) => { calls.exportChat.push(page) },
        exportAllChats: async () => { calls.exportAllChats += 1 },
        importChat: async () => { calls.importChat += 1 },
    })
    const run = async (name: string, args: unknown, input: unknown = null) => {
        const result = registry.start(t.session, name, args, input)
        if (result.status === 'started') {
            await result.done
        }
        return result
    }
    return { ...t, registry, run, calls }
}

// 알림창이 뜨기를 기다렸다가 그 종류의 답을 넣는다.
async function answerWhen(t: ReturnType<typeof setupActions>, type: string, msg: string): Promise<void> {
    for (let i = 0; i < 500; i++) {
        if (t.session.stores.alertStore.get().type === type) {
            t.session.stores.alertStore.set({ type: 'none', msg })
            return
        }
        await new Promise<void>((resolve) => setTimeout(resolve, 0))
    }
    throw new Error(`알림 ${type} 이 뜨지 않았다`)
}

async function runDialog(t: ReturnType<typeof setupActions>, name: string, args: unknown, answers: { type: string, msg: string }[]) {
    const result = t.registry.start(t.session, name, args, null)
    if (result.status !== 'started') {
        return result
    }
    for (const answer of answers) {
        await answerWhen(t, answer.type, answer.msg)
    }
    await result.done
    return result
}

const measure = (top: number, height: number) => ({
    self: {
        clientWidth: 100, clientHeight: height, scrollWidth: 100, scrollHeight: height, scrollTop: 0, scrollLeft: 0,
        offsetWidth: 100, offsetHeight: height, offsetTop: top, offsetLeft: 0, left: 0, top, right: 100, bottom: top + height, width: 100, height,
    },
})

const dropInput = (kind: 'chat' | 'folder', idx: number, clientY: number, top: number, height: number) => ({
    value: null,
    fields: { dataTransferTypes: [SIDE_CHAT_DRAG_TYPE], dragData: JSON.stringify({ kind, idx }), clientY },
    measures: measure(top, height),
})

const containerInput = (kind: 'chat' | 'folder', idx: number) => ({
    value: null,
    fields: { dataTransferTypes: [SIDE_CHAT_DRAG_TYPE], dragData: JSON.stringify({ kind, idx }) },
})

describe('SideChatList 화면', () => {
    it('새 채팅 단추와 아래 도구 줄을 그린다(원본 139-158, 464-515행)', async () => {
        const got = await render()
        expect(got).toContain('<div class="flex flex-col w-full h-[calc(100%-2rem)] max-h-[calc(100%-2rem)]">')
        expect(got).toContain('New Chat')
        expect(got).toContain(`data-act="${A.newChat}"`)
        expect(got).toContain(`data-act="${A.exportAllChats}"`)
        expect(got).toContain(`data-act="${A.importChat}"`)
        expect(got).toContain(`data-act="${A.openBranches}"`)
        expect(got).toContain(`data-act="${A.openBookmarkList}"`)
        expect(got).toContain(`data-act="${A.addFolder}"`)
    })

    it('폴더가 없는 채팅을 risu-chat 컨테이너에 그린다(원본 353-460행)', async () => {
        const got = await render()
        expect(got).toContain('class="risu-chat flex flex-col"')
        expect(got).toContain('data-risu-chat-idx="0"')
        expect(got).toContain('<span>Chat 1</span>')
        expect(got).toContain(`data-act="${A.selectChat}" data-args="{&quot;index&quot;:0}"`)
        expect(got).toContain(`data-act="${A.chatMenu}" data-args="{&quot;index&quot;:0}"`)
        expect(got).toContain(`data-act="${A.exportChat}" data-args="{&quot;index&quot;:0}" data-stop`)
        expect(got).toContain(`data-act="${A.removeChat}" data-args="{&quot;index&quot;:0}" data-stop`)
    })

    it('폴더와 그 안의 채팅을 그린다(원본 165-350행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chatFolders = [folder({ id: 'f1', name: 'Folder 1' })]
        char.chats = [chat({ id: 'c1', name: 'In Folder', folderId: 'f1' }), chat({ id: 'c2', name: 'Outside' })]
        const got = await render(db)
        expect(got).toContain('data-risu-chat-folder-idx="0"')
        expect(got).toContain('<span>Folder 1</span>')
        expect(got).toContain('risu-chats flex items-center')
        expect(got).toContain('<span>In Folder</span>')
        expect(got).toContain('<span>Outside</span>')
        expect(got).toContain(`data-act="${A.toggleFolder}" data-args="{&quot;index&quot;:0}"`)
        expect(got).toContain(`data-act="${A.changeFolderColor}" data-args="{&quot;index&quot;:0}" data-stop`)
        expect(got).toContain(`data-act="${A.removeFolder}" data-args="{&quot;index&quot;:0}" data-stop`)
    })

    it('빈 폴더는 Empty 를 그린다(원본 242-244행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chatFolders = [folder({ id: 'f1', name: 'Empty Folder' })]
        const got = await render(db)
        expect(got).toContain('<span class="no-sort flex justify-center text-textcolor2">Empty</span><div></div>')
    })

    it('접힌 폴더는 hidden class 를 단다(원본 241행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chatFolders = [folder({ id: 'f1', folded: true })]
        const got = await render(db)
        expect(got).toContain('risu-chat flex flex-col w-full text-textcolor border-solid border-0 border-darkborderc p-2 cursor-pointer rounded-md hidden')
    })

    it('폴더 색이 있으면 bg-<색>-900 class 를 단다(원본 177-183행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chatFolders = [folder({ id: 'f1', color: 'red' })]
        const got = await render(db)
        expect(got).toContain('bg-red-900')
    })

    it('editMode 면 이름을 TextInput 으로 그린다(원본 185-189, 253-257, 364-368행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chatFolders = [folder({ id: 'f1', name: 'Folder 1' })]
        char.chats = [chat({ id: 'c1', name: 'In Folder', folderId: 'f1' })]
        const t = setupView(db)
        sideChatListLocalState(t.session.local).editMode.set(true)
        const got = (await SideChatList({ chara: t.db.characters[0] }, t.ctx)).html
        expect(got).toContain('value="Folder 1"')
        expect(got).toContain('value="In Folder"')
        expect(got).toContain(`data-act-input="${A.setFolderName}" data-args-input="{&quot;index&quot;:0}"`)
        expect(got).toContain(`data-act-input="${A.setChatName}" data-args-input="{&quot;index&quot;:0}"`)
    })

    it('그룹이면 orderByOrder 체크를 그린다(원본 516-520행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as groupChat
        ;(char as unknown as Record<string, unknown>).type = 'group'
        ;(char as unknown as Record<string, unknown>).characters = []
        ;(char as unknown as Record<string, unknown>).orderByOrder = true
        const got = await render(db)
        expect(got).toContain('Talk by Order')
        expect(got).toContain(`&quot;bind&quot;:{&quot;name&quot;:&quot;${A.setOrderByOrder}&quot;}`)
    })

    it('chaId 가 §playground 면 Toggles 를 그리지 않는다(원본 512-514행)', async () => {
        const db = makeDb()
        ;(db.characters[0] as unknown as Record<string, unknown>).chaId = '§playground'
        const got = await render(db)
        expect(got).not.toContain('Local Toggles')
    })

    it('chaId 가 §playground 가 아니면 Toggles 를 그린다(원본 512-514행)', async () => {
        const got = await render()
        expect(got).toContain('Local Toggles')
    })

    it('끌기 표시(draggable, dragstart, dragover, drop)를 단다', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chatFolders = [folder({ id: 'f1' })]
        char.chats = [chat({ id: 'c1', folderId: 'f1' })]
        const got = await render(db)
        expect(got).toContain('draggable="true"')
        expect(got).toContain(`data-client-dragstart="drag-set-data"`)
        expect(got).toContain(`data-act-drop="${A.dropChat}"`)
        expect(got).toContain(`data-act-drop="${A.dropChatContainer}"`)
        expect(got).toContain(`data-act-drop="${A.dropFolder}"`)
        expect(got).toContain(`data-act-drop="${A.dropFolderContainer}"`)
    })
})

describe('SideChatList 동작: 새 채팅·폴더', () => {
    it('newChat 은 새 채팅을 맨 앞에 넣고 0번으로 바꾼다(원본 139-158행)', async () => {
        const t = setupActions()
        await t.run(A.newChat, null)
        const char = t.db.characters[0] as unknown as character
        expect(char.chats).toHaveLength(2)
        expect(char.chats[0]).toMatchObject({ message: [], note: '', name: 'New Chat 2', localLore: [], fmIndex: -1, id: 'new-id' })
        expect(t.calls.changeChatTo).toEqual([0])
        expect(char.chatPage).toBe(0)
    })

    it('newChat 은 그룹이면 원본처럼 chats[len] 에 캐릭터 메시지를 넣는다(원본 146-154행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as groupChat
        ;(char as unknown as Record<string, unknown>).type = 'group'
        ;(char as unknown as Record<string, unknown>).characters = ['g1']
        ;(char as unknown as Record<string, unknown>).chats = [chat({ id: 'old', name: 'Old' })]
        ;(db.characters as unknown as unknown[]).push({ type: 'character', chaId: 'g1', firstMessage: 'hello', name: 'G' })
        const t = setupActions(db)
        await t.run(A.newChat, null)
        // 원본은 unshift 뒤 chats[len](마지막 요소 = 옛 마지막 채팅)에 메시지를 넣는다.
        expect(char.chats[1].message).toEqual([{ saying: 'g1', role: 'char', data: 'hello' }])
        expect(char.chats[0].message).toEqual([])
    })

    it('addFolder 는 새 폴더를 맨 앞에 넣는다(원본 494-507행)', async () => {
        const t = setupActions()
        await t.run(A.addFolder, null)
        const char = t.db.characters[0] as unknown as character
        expect(char.chatFolders).toEqual([{ id: 'new-id', name: 'New Folder 1', folded: false }])
    })

    it('setFolderName·setChatName 은 이름을 쓴다(원본 186, 254, 365행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chatFolders = [folder({ id: 'f1' })]
        const t = setupActions(db)
        await t.run(A.setFolderName, { index: 0 }, 'Renamed')
        expect(char.chatFolders[0].name).toBe('Renamed')
        await t.run(A.setChatName, { index: 0 }, 'Chat Renamed')
        expect(char.chats[0].name).toBe('Chat Renamed')
    })

    it('setOrderByOrder 는 그룹의 값을 쓴다(원본 518행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as groupChat
        ;(char as unknown as Record<string, unknown>).type = 'group'
        ;(char as unknown as Record<string, unknown>).characters = []
        const t = setupActions(db)
        await t.run(A.setOrderByOrder, null, true)
        expect((char as unknown as Record<string, unknown>).orderByOrder).toBe(true)
    })
})

describe('SideChatList 동작: 폴더', () => {
    it('toggleFolder 는 editMode 가 아니면 folded 를 뒤집는다(원본 170-175행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chatFolders = [folder({ id: 'f1', folded: false })]
        const t = setupActions(db)
        await t.run(A.toggleFolder, { index: 0 })
        expect(char.chatFolders[0].folded).toBe(true)
    })

    it('toggleFolder 는 editMode 면 아무것도 하지 않는다(원본 171행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chatFolders = [folder({ id: 'f1', folded: false })]
        const t = setupActions(db)
        sideChatListLocalState(t.session.local).editMode.set(true)
        await t.run(A.toggleFolder, { index: 0 })
        expect(char.chatFolders[0].folded).toBe(false)
    })

    it('changeFolderColor 는 고른 색을 쓴다(원본 195-205행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chatFolders = [folder({ id: 'f1' })]
        const t = setupActions(db)
        await runDialog(t, A.changeFolderColor, { index: 0 }, [
            { type: 'select', msg: '0' },
            { type: 'select', msg: '2' },
        ])
        expect(char.chatFolders[0].color).toBe('blue')
    })

    it('removeFolder 는 확인을 받으면 폴더를 지우고 채팅 folderId 를 null 로 만든다(원본 221-235행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chatFolders = [folder({ id: 'f1' })]
        char.chats = [chat({ id: 'c1', folderId: 'f1' })]
        const t = setupActions(db)
        await runDialog(t, A.removeFolder, { index: 0 }, [{ type: 'ask', msg: 'yes' }])
        expect(char.chatFolders).toEqual([])
        expect(char.chats[0].folderId).toBeNull()
    })

    it('removeFolder 는 확인을 받지 못하면 그대로 둔다(원본 224행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chatFolders = [folder({ id: 'f1' })]
        const t = setupActions(db)
        await runDialog(t, A.removeFolder, { index: 0 }, [{ type: 'ask', msg: 'no' }])
        expect(char.chatFolders).toHaveLength(1)
    })
})

describe('SideChatList 동작: 채팅', () => {
    it('selectChat 은 editMode 가 아니면 그 채팅으로 바꾼다(원본 247-252, 356-360행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chats = [chat({ id: 'c1' }), chat({ id: 'c2' })]
        const t = setupActions(db)
        await t.run(A.selectChat, { index: 1 })
        expect(t.calls.changeChatTo).toEqual([1])
        expect(char.chatPage).toBe(1)
    })

    it('selectChat 은 editMode 면 아무것도 하지 않는다(원본 248행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chats = [chat({ id: 'c1' }), chat({ id: 'c2' })]
        const t = setupActions(db)
        sideChatListLocalState(t.session.local).editMode.set(true)
        await t.run(A.selectChat, { index: 1 })
        expect(t.calls.changeChatTo).toEqual([])
    })

    it('toggleEditMode 는 editMode 를 뒤집는다(원본 212-214, 308-310, 420-422, 476-478행)', async () => {
        const t = setupActions()
        const state = sideChatListLocalState(t.session.local)
        expect(state.editMode.get()).toBe(false)
        await t.run(A.toggleEditMode, null)
        expect(state.editMode.get()).toBe(true)
        await t.run(A.toggleEditMode, null)
        expect(state.editMode.get()).toBe(false)
    })

    it('chatMenu 0 은 채팅을 복사해 맨 앞에 넣는다(원본 266-274, 377-385행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chats = [chat({ id: 'c1', name: 'Original' })]
        const t = setupActions(db)
        await runDialog(t, A.chatMenu, { index: 0 }, [{ type: 'chatOptions', msg: '0' }])
        expect(char.chats).toHaveLength(2)
        expect(char.chats[0]).toMatchObject({ id: 'new-id', name: 'Original (Copy)' })
        expect(t.calls.changeChatTo).toEqual([0])
    })

    it('chatMenu 1 은 페르소나를 묶는다(원본 386-407행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chats = [chat({ id: 'c1', bindedPersona: '' })]
        ;(db as unknown as Record<string, unknown>).personas = [{ name: 'P', icon: '', personaPrompt: '' }]
        ;(db as unknown as Record<string, unknown>).selectedPersona = 0
        const t = setupActions(db)
        await runDialog(t, A.chatMenu, { index: 0 }, [{ type: 'chatOptions', msg: '1' }, { type: 'ask', msg: 'yes' }])
        expect(char.chats[0].bindedPersona).toBe('new-id')
        expect((db.personas[0] as unknown as Record<string, unknown>).id).toBe('new-id')
    })

    it('chatMenu 1 은 페르소나 묶음을 푼다(원본 276-282행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chats = [chat({ id: 'c1', bindedPersona: 'p1' })]
        const t = setupActions(db)
        await runDialog(t, A.chatMenu, { index: 0 }, [{ type: 'chatOptions', msg: '1' }, { type: 'ask', msg: 'yes' }])
        expect(char.chats[0].bindedPersona).toBe('')
    })

    it('chatMenu 2(다중 사용자 방)는 제외 기능이라 아무것도 하지 않는다', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chats = [chat({ id: 'c1' })]
        const t = setupActions(db)
        await runDialog(t, A.chatMenu, { index: 0 }, [{ type: 'chatOptions', msg: '2' }])
        expect(char.chats).toHaveLength(1)
        expect(t.calls.changeChatTo).toEqual([])
    })

    it('exportChat 은 그 순번을 내보낸다(원본 317-320, 429-432행)', async () => {
        const t = setupActions()
        await t.run(A.exportChat, { index: 0 })
        expect(t.calls.exportChat).toEqual([0])
    })

    it('removeChat 은 채팅이 하나뿐이면 오류를 알린다(원본 329-332, 441-444행)', async () => {
        const t = setupActions()
        await t.run(A.removeChat, { index: 0 })
        expect(t.session.stores.alertStore.get().type).toBe('error')
        expect((t.db.characters[0] as unknown as character).chats).toHaveLength(1)
    })

    it('removeChat 은 확인을 받으면 지운다(원본 333-340, 445-452행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chats = [chat({ id: 'c1', name: 'A' }), chat({ id: 'c2', name: 'B' })]
        const t = setupActions(db)
        await runDialog(t, A.removeChat, { index: 1 }, [{ type: 'ask', msg: 'yes' }])
        expect(char.chats.map((c) => c.name)).toEqual(['A'])
        expect(t.calls.changeChatTo).toEqual([0])
    })

    it('exportAllChats·importChat 은 의존을 부른다(원본 466-473행)', async () => {
        const t = setupActions()
        await t.run(A.exportAllChats, null)
        await t.run(A.importChat, null)
        expect(t.calls.exportAllChats).toBe(1)
        expect(t.calls.importChat).toBe(1)
    })

    it('openBranches 는 branches 알림을 띄운다(원본 481-485행)', async () => {
        const t = setupActions()
        await t.run(A.openBranches, null)
        expect(t.session.stores.alertStore.get()).toEqual({ type: 'branches', msg: '' })
    })

    it('openBookmarkList 는 bookmarkListOpen 을 켠다(원본 489-491행)', async () => {
        const t = setupActions()
        await t.run(A.openBookmarkList, null)
        expect(t.session.stores.bookmarkListOpen.get()).toBe(true)
    })
})

describe('SideChatList 동작: 끌어서 순서 바꾸기', () => {
    it('dropChat: 같은 컨테이너 안에서 뒤로 옮긴다(원본 43-79행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chats = [chat({ id: 'a', name: 'A' }), chat({ id: 'b', name: 'B' }), chat({ id: 'c', name: 'C' })]
        const t = setupActions(db)
        // A(0)를 B(1) 아래쪽 절반에 놓는다 → [B, A, C]
        await t.run(A.dropChat, { targetIdx: 1 }, dropInput('chat', 0, 90, 0, 100))
        expect(char.chats.map((c) => c.name)).toEqual(['B', 'A', 'C'])
    })

    it('dropChat: 폴더로 옮기면 folderId 를 그 폴더로 바꾼다(원본 50-58행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chatFolders = [folder({ id: 'f1' })]
        char.chats = [chat({ id: 'a', name: 'A' }), chat({ id: 'b', name: 'B', folderId: 'f1' })]
        const t = setupActions(db)
        // A(0)를 폴더의 B(1) 위쪽 절반에 놓는다 → 폴더 안 B 앞
        await t.run(A.dropChat, { targetIdx: 1 }, dropInput('chat', 0, 10, 0, 100))
        expect(char.chats.map((c) => c.name)).toEqual(['A', 'B'])
        expect(char.chats[0].folderId).toBe('f1')
    })

    it('dropChat: 자기 자신 위에 놓으면 아무것도 하지 않는다', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chats = [chat({ id: 'a', name: 'A' }), chat({ id: 'b', name: 'B' })]
        const t = setupActions(db)
        await t.run(A.dropChat, { targetIdx: 0 }, dropInput('chat', 0, 90, 0, 100))
        expect(char.chats.map((c) => c.name)).toEqual(['A', 'B'])
    })

    it('dropChatContainer: 폴더 없는 컨테이너 끝에 넣는다(원본 60-68행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chats = [chat({ id: 'a', name: 'A' }), chat({ id: 'b', name: 'B' }), chat({ id: 'c', name: 'C' })]
        const t = setupActions(db)
        await t.run(A.dropChatContainer, { folderIdx: null }, containerInput('chat', 0))
        expect(char.chats.map((c) => c.name)).toEqual(['B', 'C', 'A'])
    })

    it('dropChatContainer: 폴더 컨테이너 끝에 넣고 folderId 를 바꾼다', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chatFolders = [folder({ id: 'f1' })]
        char.chats = [chat({ id: 'a', name: 'A' }), chat({ id: 'b', name: 'B', folderId: 'f1' })]
        const t = setupActions(db)
        await t.run(A.dropChatContainer, { folderIdx: 0 }, containerInput('chat', 0))
        expect(char.chats.map((c) => c.name)).toEqual(['B', 'A'])
        expect(char.chats[1].folderId).toBe('f1')
    })

    it('dropFolder: 폴더 순서를 바꾸고 채팅을 새 폴더 순서로 모은다(원본 85-118행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chatFolders = [folder({ id: 'f1', name: 'F1' }), folder({ id: 'f2', name: 'F2' })]
        char.chats = [chat({ id: 'a', name: 'A', folderId: 'f1' }), chat({ id: 'b', name: 'B', folderId: 'f2' }), chat({ id: 'c', name: 'C' })]
        const t = setupActions(db)
        // F1(0)을 F2(1) 아래쪽 절반에 놓는다 → [F2, F1]
        await t.run(A.dropFolder, { targetIdx: 1 }, dropInput('folder', 0, 90, 0, 100))
        expect(char.chatFolders.map((f) => f.name)).toEqual(['F2', 'F1'])
        expect(char.chats.map((c) => c.name)).toEqual(['B', 'A', 'C'])
    })

    it('dropFolderContainer: 폴더를 끝에 넣는다', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chatFolders = [folder({ id: 'f1', name: 'F1' }), folder({ id: 'f2', name: 'F2' })]
        const t = setupActions(db)
        await t.run(A.dropFolderContainer, null, containerInput('folder', 0))
        expect(char.chatFolders.map((f) => f.name)).toEqual(['F2', 'F1'])
    })

    it('다른 끌기 종류면 무시한다', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chats = [chat({ id: 'a', name: 'A' }), chat({ id: 'b', name: 'B' })]
        const t = setupActions(db)
        await t.run(A.dropChat, { targetIdx: 1 }, { value: null, fields: { dataTransferTypes: ['text/plain'], dragData: null, clientY: 90 }, measures: measure(0, 100) })
        expect(char.chats.map((c) => c.name)).toEqual(['A', 'B'])
    })
})

describe('applyChatMove·applyFolderMove', () => {
    it('buildChatContainers 는 폴더 채팅을 먼저, 폴더 없는 채팅을 뒤에 모은다', () => {
        const char = { chatFolders: [folder({ id: 'f1' })], chats: [chat({ id: 'a', folderId: 'f1' }), chat({ id: 'b' })] } as unknown as character
        const containers = buildChatContainers(char)
        expect(containers.map((c) => c.folderId)).toEqual(['f1', null])
        expect(containers[0].chats.map((c) => c.id)).toEqual(['a'])
        expect(containers[1].chats.map((c) => c.id)).toEqual(['b'])
    })

    it('applyChatMove 는 폴더 없는 채팅을 폴더로 옮기고 folderId 를 맞춘다', () => {
        const char = { chatFolders: [folder({ id: 'f1' })], chats: [chat({ id: 'a' }), chat({ id: 'b', folderId: 'f1' })] } as unknown as character
        const result = applyChatMove(char, 0, 'f1', 1, false)
        expect(result?.map((c) => c.id)).toEqual(['a', 'b'])
        expect(result?.[0].folderId).toBe('f1')
    })

    it('applyFolderMove 는 폴더를 옮기고 채팅을 새 순서로 모은다', () => {
        const char = {
            chatFolders: [folder({ id: 'f1' }), folder({ id: 'f2' })],
            chats: [chat({ id: 'a', folderId: 'f1' }), chat({ id: 'b', folderId: 'f2' }), chat({ id: 'c' })],
        } as unknown as character
        const result = applyFolderMove(char, 0, 1, true)
        expect(result?.folders.map((f) => f.id)).toEqual(['f2', 'f1'])
        expect(result?.chats.map((c) => c.id)).toEqual(['b', 'a', 'c'])
    })
})
