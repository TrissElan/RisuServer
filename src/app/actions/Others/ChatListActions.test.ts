import { describe, expect, it } from 'vitest'
import { createActionRegistry } from '../../session/actions'
import { createTestSession } from '../../session/session.testkit'
import { languageFor } from '../../../shared/lang'
import {
    CHAT_LIST_ACTION as A,
    chatListLocalState,
    registerChatListActions,
} from './ChatListActions'
import type { Chat } from '../../../domain/chat'
import type { character, groupChat } from '../../../domain/character'
import type { Database } from '../../../domain/database'

// 기대값은 원본 reference/src/lib/Others/ChatList.svelte 의 마크업과 핸들러를 읽어 구했다.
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

interface Calls {
    changeChatTo: number[]
    exportChat: number[]
    importChat: number
    close: number
}

function setupActions(db: Database = makeDb(), charIndex = 0) {
    const t = createTestSession({ db })
    t.session.stores.selectedCharID.set(charIndex)
    const calls: Calls = { changeChatTo: [], exportChat: [], importChat: 0, close: 0 }
    const registry = createActionRegistry({ logger: t.logger })
    // 부모가 주는 close 동작 참조의 대상. 원본의 close prop 자리이다.
    registry.register({
        name: 'test#close',
        touchesDatabase: false,
        run() {
            calls.close += 1
        },
    })
    registerChatListActions(registry, {
        logger: t.logger,
        getDatabase: () => t.db,
        getLanguage: () => languageFor('en'),
        ids: { uuid: () => 'new-id' },
        changeChatTo(session, index) {
            calls.changeChatTo.push(index)
            const char = t.db.characters[session.stores.selectedCharID.get()]
            if (index >= 0 && char) {
                char.chatPage = index
            }
            // 원본 changeChatTo 는 chatPage 를 바꾼 뒤 ReloadGUIPointer 를 올린다(globalApi.svelte.ts:2635-2636).
            // 이 갱신은 changeChatTo 가 유일한 주인이다. 동작이 따로 올리면 두 번 올라간다.
            session.stores.ReloadGUIPointer.set(session.stores.ReloadGUIPointer.get() + 1)
        },
        exportChat: async (_session, index) => { calls.exportChat.push(index) },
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

const closeRef = { name: 'test#close' }

describe('ChatList 동작: 닫기·고르기', () => {
    it('close 는 부모의 close 동작을 부른다(원본 23-25행)', async () => {
        const t = setupActions()
        await t.run(A.close, { close: closeRef })
        expect(t.calls.close).toBe(1)
    })

    it('selectChat 은 그 채팅으로 바꾸고 close 를 부른다(원본 29-34행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chats = [chat({ id: 'c1' }), chat({ id: 'c2' })]
        const t = setupActions(db)
        await t.run(A.selectChat, { index: 1, close: closeRef })
        expect(t.calls.changeChatTo).toEqual([1])
        expect(char.chatPage).toBe(1)
        // changeChatTo 가 한 번만 올린다. 동작이 따로 올리면 2 가 된다.
        expect(t.session.stores.ReloadGUIPointer.get()).toBe(1)
        expect(t.calls.close).toBe(1)
    })

    it('selectChat 은 editMode 면 아무것도 하지 않는다(원본 30행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chats = [chat({ id: 'c1' }), chat({ id: 'c2' })]
        const t = setupActions(db)
        chatListLocalState(t.session.local).editMode.set(true)
        await t.run(A.selectChat, { index: 1, close: closeRef })
        expect(t.calls.changeChatTo).toEqual([])
        expect(t.calls.close).toBe(0)
    })
})

describe('ChatList 동작: 내보내기·가져오기', () => {
    it('exportChat 은 그 순번을 내보낸다(원본 41-46행)', async () => {
        const t = setupActions()
        await t.run(A.exportChat, { index: 0 })
        expect(t.calls.exportChat).toEqual([0])
    })

    it('importChat 은 가져오기 의존을 부른다(원본 93-95행)', async () => {
        const t = setupActions()
        await t.run(A.importChat, null)
        expect(t.calls.importChat).toBe(1)
    })
})

describe('ChatList 동작: 지우기', () => {
    it('removeChat 은 채팅이 하나뿐이면 오류를 알린다(원본 51-54행)', async () => {
        const t = setupActions()
        await t.run(A.removeChat, { index: 0 })
        expect(t.session.stores.alertStore.get().type).toBe('error')
        expect((t.db.characters[0] as unknown as character).chats).toHaveLength(1)
    })

    it('removeChat 은 확인을 받지 못하면 그대로 둔다(원본 55-56행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chats = [chat({ id: 'c1', name: 'A' }), chat({ id: 'c2', name: 'B' })]
        const t = setupActions(db)
        await runDialog(t, A.removeChat, { index: 1 }, [{ type: 'ask', msg: 'no' }])
        expect(char.chats.map((c) => c.name)).toEqual(['A', 'B'])
        expect(t.calls.changeChatTo).toEqual([])
    })

    it('removeChat 은 확인을 받으면 changeChatTo(0) 뒤에 지운다(원본 56-61행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chats = [chat({ id: 'c1', name: 'A' }), chat({ id: 'c2', name: 'B' })]
        const t = setupActions(db)
        await runDialog(t, A.removeChat, { index: 1 }, [{ type: 'ask', msg: 'yes' }])
        expect(char.chats.map((c) => c.name)).toEqual(['A'])
        expect(t.calls.changeChatTo).toEqual([0])
        expect(char.chatPage).toBe(0)
        // changeChatTo 가 한 번만 올린다. 동작이 따로 올리면 2 가 된다.
        expect(t.session.stores.ReloadGUIPointer.get()).toBe(1)
    })
})

describe('ChatList 동작: 새 채팅', () => {
    it('newChat 은 새 채팅을 맨 앞에 넣고 changeChatTo(len) 으로 바꾼다(원본 71-90행)', async () => {
        const t = setupActions()
        await t.run(A.newChat, { close: closeRef })
        const char = t.db.characters[0] as unknown as character
        expect(char.chats).toHaveLength(2)
        // 원본은 id 를 넣지 않는다(SideChatList 와 다르다).
        expect(char.chats[0]).toEqual({ message: [], note: '', name: 'New Chat 2', localLore: [], fmIndex: -1 })
        // 원본은 새 채팅(0)이 아니라 옛 마지막 채팅(len=1)으로 바꾼다.
        expect(t.calls.changeChatTo).toEqual([1])
        expect(char.chatPage).toBe(1)
        // changeChatTo 가 한 번만 올린다. 동작이 따로 올리면 2 가 된다.
        expect(t.session.stores.ReloadGUIPointer.get()).toBe(1)
        expect(t.calls.close).toBe(1)
    })

    it('newChat 은 그룹이면 chats[len](옛 마지막 채팅)에 캐릭터 메시지를 넣는다(원본 78-86행)', async () => {
        const db = makeDb()
        const char = db.characters[0] as unknown as groupChat
        ;(char as unknown as Record<string, unknown>).type = 'group'
        ;(char as unknown as Record<string, unknown>).characters = ['g1']
        ;(char as unknown as Record<string, unknown>).chats = [chat({ id: 'old', name: 'Old' })]
        ;(db.characters as unknown as unknown[]).push({ type: 'character', chaId: 'g1', firstMessage: 'hello', name: 'G' })
        const t = setupActions(db)
        await t.run(A.newChat, { close: closeRef })
        // 원본은 unshift 뒤 chats[len](마지막 요소 = 옛 마지막 채팅)에 메시지를 넣는다.
        expect(char.chats[1].message).toEqual([{ saying: 'g1', role: 'char', data: 'hello' }])
        expect(char.chats[0].message).toEqual([])
        expect(t.calls.changeChatTo).toEqual([1])
    })
})

describe('ChatList 동작: 고치기·이름', () => {
    it('toggleEditMode 는 editMode 를 뒤집는다(원본 98-100행)', async () => {
        const t = setupActions()
        const state = chatListLocalState(t.session.local)
        expect(state.editMode.get()).toBe(false)
        await t.run(A.toggleEditMode, null)
        expect(state.editMode.get()).toBe(true)
        await t.run(A.toggleEditMode, null)
        expect(state.editMode.get()).toBe(false)
    })

    it('setChatName 은 그 채팅의 이름을 쓴다(원본 36행)', async () => {
        const t = setupActions()
        await t.run(A.setChatName, { index: 0 }, 'Renamed')
        expect((t.db.characters[0] as unknown as character).chats[0].name).toBe('Renamed')
    })
})

describe('ChatList 동작: DB 를 고치는지', () => {
    it('close·toggleEditMode·exportChat 은 고치지 않고, 나머지는 고친다', async () => {
        const t = setupActions()
        const flag = async (name: string, args: unknown, input: unknown = null) => {
            const result = t.registry.start(t.session, name, args, input)
            if (result.status !== 'started') {
                throw new Error(`${name} 이 거절됐다: ${result.reason}`)
            }
            await result.done
            return result.touchesDatabase
        }
        expect(await flag(A.close, { close: closeRef })).toBe(false)
        expect(await flag(A.toggleEditMode, null)).toBe(false)
        expect(await flag(A.exportChat, { index: 0 })).toBe(false)
        expect(await flag(A.selectChat, { index: 0, close: closeRef })).toBe(true)
        expect(await flag(A.removeChat, { index: 0 })).toBe(true)
        expect(await flag(A.newChat, { close: closeRef })).toBe(true)
        expect(await flag(A.importChat, null)).toBe(true)
        expect(await flag(A.setChatName, { index: 0 }, 'Renamed')).toBe(true)
    })
})

// 브라우저가 보낸 채팅 번호는 0 이상이고 채팅 수보다 작아야 한다. 그 밖의 값은 아무것도 하지 않는다.
// 원본은 번호를 목록에서 고르므로 범위 밖 번호가 올 일이 없다. 서버판은 어긋난 화면이나 조작된 요청을 받으므로 여기서 거른다.
describe('ChatList 동작: 채팅 번호 검사', () => {
    function twoChats() {
        const db = makeDb()
        const char = db.characters[0] as unknown as character
        char.chats = [chat({ id: 'c1' }), chat({ id: 'c2' })]
        return db
    }

    it('selectChat 은 채팅 수 이상의 번호면 chatPage 를 바꾸지 않고 close 도 부르지 않는다', async () => {
        const db = twoChats()
        const char = db.characters[0] as unknown as character
        const t = setupActions(db)
        await t.run(A.selectChat, { index: 2, close: closeRef })
        await t.run(A.selectChat, { index: 999, close: closeRef })
        expect(t.calls.changeChatTo).toEqual([])
        expect(char.chatPage).toBe(0)
        expect(t.calls.close).toBe(0)
    })

    it('exportChat 은 채팅 수 이상의 번호면 내보내지 않는다', async () => {
        const t = setupActions(twoChats())
        await t.run(A.exportChat, { index: 2 })
        expect(t.calls.exportChat).toEqual([])
    })

    it('음수, 소수, 글 번호는 동작을 시작하지 않고 chatPage 도 바꾸지 않는다', async () => {
        const db = twoChats()
        const char = db.characters[0] as unknown as character
        const t = setupActions(db)
        for (const bad of [-1, 1.5, 'x']) {
            await t.run(A.selectChat, { index: bad, close: closeRef })
            await t.run(A.exportChat, { index: bad })
        }
        expect(t.calls.changeChatTo).toEqual([])
        expect(t.calls.exportChat).toEqual([])
        expect(char.chatPage).toBe(0)
        expect(t.calls.close).toBe(0)
    })

    it('범위 안의 번호는 그대로 바꾼다', async () => {
        const db = twoChats()
        const char = db.characters[0] as unknown as character
        const t = setupActions(db)
        await t.run(A.selectChat, { index: 1, close: closeRef })
        expect(char.chatPage).toBe(1)
        expect(t.calls.changeChatTo).toEqual([1])
    })
})
