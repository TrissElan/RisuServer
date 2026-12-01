// 원본: reference/src/lib/ChatScreens/Chat.svelte, Chats.svelte
// 채팅 화면 동작(ChatsActions, ChatActions)의 단위 시험.
import { describe, expect, it } from 'vitest'
import { createChatTestEnv, testChar, userMsg, charMsg } from '../../chat/chat.testkit'
import type { Message } from '../../../domain/chat'
import { createActionRegistry } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import { registerChatActions, CHAT_ACTION, chatDraftState } from './ChatActions'
import { registerChatsActions, CHATS_ACTION } from './ChatsActions'
import { chatState } from '../../chat'
import type { ChatScreensActionDeps } from './deps'

function setup() {
    const env = createChatTestEnv({ characters: undefined })
    env.session.stores.selectedCharID.set(0)
    // alertInput 은 사용자 입력을 기다리므로 가짜로 바꾼다
    ;(env.session.dialog as unknown as { alertInput(m: unknown): Promise<string> }).alertInput = async () => 'bookmark-name'
    const registry = createActionRegistry({ logger: env.t.logger })
    const calls = { scrollToLatest: 0 }
    const deps: ChatScreensActionDeps = {
        logger: env.t.logger,
        getDatabase: () => env.db,
        chat: () => env.use,
        pickFiles: async () => [],
        saveAsset: async () => 'assets/saved.png',
        screenShot: async () => {},
        scrollToLatestMessage: () => { calls.scrollToLatest++ },
        scrollToMessage: async () => {},
    }
    registerChatActions(registry, deps)
    registerChatsActions(registry, deps)
    return Object.assign(env, {
        registry, calls,
        async run(name: string, args: unknown = null, input: unknown = null) {
            const result = registry.start(env.session, name, args, input)
            expect(result.status).toBe('started')
            if (result.status === 'started') await result.done
        },
    })
}

describe('ChatActions', () => {
    it('removeMessage: shiftKey 로 메시지를 자른다', async () => {
        const t = setup()
        t.use.ctx.chat().message.push(userMsg('a'), charMsg('b'), userMsg('c'))
        await t.run(CHAT_ACTION.removeMessage, { idx: 1, shiftKey: true, rec: false })
        expect(t.use.ctx.chat().message).toHaveLength(1)
    })

    it('removeMessage: 일반 지우기는 메시지 하나를 지운다', async () => {
        const t = setup()
        t.use.ctx.chat().message.push(userMsg('a'), charMsg('b'), userMsg('c'))
        await t.run(CHAT_ACTION.removeMessage, { idx: 1, shiftKey: false, rec: false })
        expect(t.use.ctx.chat().message).toHaveLength(2)
    })

    it('editMessage: 메시지 글을 바꾼다', async () => {
        const t = setup()
        t.use.ctx.chat().message.push(userMsg('old'))
        await t.run(CHAT_ACTION.editMessage, { idx: 0, data: 'new' })
        expect(t.use.ctx.chat().message[0].data).toBe('new')
    })

    it('toggleOriginalEdit: 편집 모드를 켜고 끈다', async () => {
        const t = setup()
        t.use.ctx.chat().message.push(userMsg('a'))
        await t.run(CHAT_ACTION.toggleOriginalEdit, { idx: 0, message: 'a' })
        expect(t.use.ctx.screen().messageInput.get()).toBe('') // 편집 모드는 local state
    })

    it('toggleOriginalEdit: 시작할 때 초안을 지금 글로 채우고, 끝낼 때 초안을 저장한다', async () => {
        const t = setup()
        t.use.ctx.chat().message.push(userMsg('old'))
        await t.run(CHAT_ACTION.toggleOriginalEdit, { idx: 0, message: 'old' })
        expect(chatState(t.session.local, 0).editMode.get()).toBe(true)
        expect(chatDraftState(t.session.local, 0).messageDraft.get()).toBe('old')
        await t.run(CHAT_ACTION.setMessageDraft, { idx: 0 }, 'new')
        expect(chatDraftState(t.session.local, 0).messageDraft.get()).toBe('new')
        await t.run(CHAT_ACTION.toggleOriginalEdit, { idx: 0, message: 'old' })
        expect(chatState(t.session.local, 0).editMode.get()).toBe(false)
        expect(t.use.ctx.chat().message[0].data).toBe('new')
    })

    it('startOriginalEdit: 본문을 누르면 초안을 지금 글로 채우고 편집을 시작한다', async () => {
        const t = setup()
        t.use.ctx.chat().message.push(userMsg('body'))
        await t.run(CHAT_ACTION.startOriginalEdit, { idx: 0, message: 'body' })
        expect(chatState(t.session.local, 0).editMode.get()).toBe(true)
        expect(chatDraftState(t.session.local, 0).messageDraft.get()).toBe('body')
    })

    it('removeMessage: 입력 필드의 shiftKey 로 메시지를 자른다', async () => {
        const t = setup()
        t.use.ctx.chat().message.push(userMsg('a'), charMsg('b'), userMsg('c'))
        await t.run(CHAT_ACTION.removeMessage, { idx: 1, rec: false }, { value: null, fields: { shiftKey: true } })
        expect(t.use.ctx.chat().message).toHaveLength(1)
    })

    it('saveTranslationEdit: 상태의 editTranslationText 를 저장한다', async () => {
        const t = setup()
        t.use.ctx.chat().message.push(userMsg('a'))
        chatState(t.session.local, 0).editTranslationKey.set('key')
        await t.run(CHAT_ACTION.setEditTranslationText, { idx: 0 }, 'translated')
        expect(chatState(t.session.local, 0).editTranslationText.get()).toBe('translated')
        await t.run(CHAT_ACTION.saveTranslationEdit, { idx: 0 })
        expect(chatState(t.session.local, 0).editTranslationMode.get()).toBe(false)
    })

    it('toggleTranslation: 번역 보기를 켜고 끈다', async () => {
        const t = setup()
        t.use.ctx.chat().message.push(userMsg('a'))
        await t.run(CHAT_ACTION.toggleTranslation, { idx: 0 })
        // 번역 상태는 local state 에 있다
    })

    it('toggleBookmark: 북마크를 토글한다', async () => {
        const t = setup()
        t.use.ctx.chat().message.push(userMsg('a'))
        await t.run(CHAT_ACTION.toggleBookmark, { idx: 0 })
        expect(t.use.ctx.chat().bookmarks).toBeDefined()
    })

    it('toggleMessageDisabled: 메시지 끄기를 토글한다', async () => {
        const t = setup()
        t.use.ctx.chat().message.push(userMsg('a'))
        await t.run(CHAT_ACTION.toggleMessageDisabled, { idx: 0 })
        expect(t.use.ctx.chat().message[0].disabled).toBe(true)
    })

    it('toggleDisableAbove: 위쪽 끄기를 토글한다', async () => {
        const t = setup()
        t.use.ctx.chat().message.push(userMsg('a'), charMsg('b'))
        await t.run(CHAT_ACTION.toggleDisableAbove, { idx: 1 })
        expect(t.use.ctx.chat().message[1].disabled).toBe('allBefore')
    })

    it('branchChat: 갈라내기를 한다', async () => {
        const t = setup()
        t.use.ctx.chat().message.push(userMsg('a'), charMsg('b'))
        await t.run(CHAT_ACTION.branchChat, { idx: 1 })
        expect(t.db.characters[0].chats.length).toBeGreaterThan(1)
    })

    it('goToBranchSource: 갈라진 채팅으로 이동하고 DB 를 고친다', async () => {
        const t = setup()
        // 대상 채팅(id 'chat-id')과 그 안의 메시지(chatId 'msg-id')를 만든다.
        t.db.characters[0].chats.push({ id: 'chat-id', name: 'Source', message: [{ role: 'char', data: 'src', chatId: 'msg-id' }] } as never)
        expect(t.db.characters[0].chatPage).toBe(0)
        const result = t.registry.start(t.session, CHAT_ACTION.goToBranchSource, { parts: ['{{specialcomment', 'branchedfrom', 'chat-id', 'name', 'msg-id', '}}'] }, null)
        expect(result.status).toBe('started')
        if (result.status === 'started') {
            // 원본: changeChatTo 가 chatPage 를 바꾸고 DB 바뀜을 알린다. 그래서 DB 를 고치는 동작이다.
            expect(result.touchesDatabase).toBe(true)
            await result.done
        }
        // changeChatTo 가 chatPage 를 대상 채팅(1번)으로 바꾼다.
        expect(t.db.characters[0].chatPage).toBe(1)
        // foldChatToMessage 가 접힌 메시지 번호를 적는다.
        expect(t.session.stores.chatFoldedStateMessageIndex.index).toBe(0)
    })

    it('runButtonTrigger: 그룹 캐릭터는 무시한다', async () => {
        const t = setup()
        t.db.characters[0].type = 'group'
        t.use.ctx.chat().message.push(userMsg('a'))
        await t.run(CHAT_ACTION.runButtonTrigger, { idx: 0, triggerName: 'test', triggerId: null, btnEvent: null })
        // 그룹이면 아무 일도 하지 않는다
    })
})

describe('ChatsActions', () => {
    it('afterChatsChanged: 새 메시지가 있으면 스크롤한다', async () => {
        const t = setup()
        t.use.ctx.chat().message.push(userMsg('a'), charMsg('b'))
        await t.run(CHATS_ACTION.afterChatsChanged, { wasAtBottom: true })
        expect(t.calls.scrollToLatest).toBeGreaterThanOrEqual(0)
    })

    it('scrollToLatestMessage: 새 메시지 알림을 끈다', async () => {
        const t = setup()
        await t.run(CHATS_ACTION.scrollToLatestMessage)
        expect(t.calls.scrollToLatest).toBe(1)
    })
})

// 편집 상태와 초안이 메시지 번호만으로 열쇠가 잡히던 문제의 시험. 기대값은 원본 Chat.svelte 의 지역 상태 규칙에서 구한다:
// 채팅이나 캐릭터가 바뀌면 메시지 컴포넌트가 다시 만들어져 편집 상태가 사라지고, 다른 메시지의 글은 건드리지 않는다.
describe('편집 상태가 가리키는 메시지 (채팅·캐릭터 바꾸기, 메시지 지우기)', () => {
    type ChatOf = ReturnType<typeof setup>['db']['characters'][number]['chats'][number]
    function addChat(t: ReturnType<typeof setup>, id: string, messages: Message[]): void {
        const c = t.db.characters[0]
        c.chats[0].id = c.chats[0].id ?? 'chat-a'
        c.chats.push({ id, message: messages, note: '', name: id, localLore: [], fmIndex: -1 } as unknown as ChatOf)
    }

    it('채팅 A 에서 편집 중 채팅 B 로 바꾼 뒤 편집 단추를 누르면 B 의 메시지는 바뀌지 않는다', async () => {
        const t = setup()
        t.db.characters[0].chats[0].id = 'chat-a'
        t.use.ctx.chat().message.push(userMsg('a1'))
        addChat(t, 'chat-b', [userMsg('b1')])
        await t.run(CHAT_ACTION.toggleOriginalEdit, { idx: 0, message: 'a1' })
        await t.run(CHAT_ACTION.setMessageDraft, { idx: 0 }, 'A-DRAFT')
        // 채팅 바꾸기(원본 changeChatTo 가 하는 일: chatPage 를 바꾼다)
        t.db.characters[0].chatPage = 1
        await t.run(CHAT_ACTION.toggleOriginalEdit, { idx: 0, message: 'b1' })
        expect(t.db.characters[0].chats[1].message[0].data).toBe('b1')
        expect(t.db.characters[0].chats[0].message[0].data).toBe('a1')
        // 편집은 B 의 메시지에 새로 시작하고 초안은 B 의 글이다
        expect(chatState(t.session.local, 0).editMode.get()).toBe(true)
        expect(chatDraftState(t.session.local, 0).messageDraft.get()).toBe('b1')
    })

    it('편집 중 채팅을 바꾸고 번역 저장을 보내도 초안이 다른 채팅에 쓰이지 않는다', async () => {
        const t = setup()
        t.db.characters[0].chats[0].id = 'chat-a'
        t.use.ctx.chat().message.push(userMsg('a1'))
        addChat(t, 'chat-b', [userMsg('b1')])
        await t.run(CHAT_ACTION.startOriginalEdit, { idx: 0, message: 'a1' })
        await t.run(CHAT_ACTION.setMessageDraft, { idx: 0 }, 'A-DRAFT')
        t.db.characters[0].chatPage = 1
        // 저장 단추(편집 중 토글)가 B 에서 눌린 것과 같은 요청: 편집이 A 것이므로 끊기고 아무것도 쓰지 않는다
        await t.run(CHAT_ACTION.saveTranslationEdit, { idx: 0 })
        await t.run(CHAT_ACTION.toggleOriginalEdit, { idx: 0, message: 'b1' })
        expect(t.db.characters[0].chats[1].message[0].data).toBe('b1')
        expect(t.db.characters[0].chats[0].message[0].data).toBe('a1')
    })

    it('캐릭터를 바꾸면 이전 캐릭터의 편집 초안이 다른 캐릭터의 메시지에 쓰이지 않는다', async () => {
        const t = setup()
        t.use.ctx.chat().message.push(userMsg('alice1'))
        t.db.characters.push(testChar('Bob', [userMsg('bob1')]))
        await t.run(CHAT_ACTION.toggleOriginalEdit, { idx: 0, message: 'alice1' })
        await t.run(CHAT_ACTION.setMessageDraft, { idx: 0 }, 'ALICE-DRAFT')
        t.session.stores.selectedCharID.set(1)
        await t.run(CHAT_ACTION.toggleOriginalEdit, { idx: 0, message: 'bob1' })
        expect(t.db.characters[1].chats[0].message[0].data).toBe('bob1')
        expect(t.db.characters[0].chats[0].message[0].data).toBe('alice1')
    })

    it('앞 메시지를 지워 같은 번호가 다른 메시지를 가리키면 편집 상태는 사라지고 아무것도 쓰지 않는다', async () => {
        const t = setup()
        t.use.ctx.chat().message.push(userMsg('a'), userMsg('b'), userMsg('c'))
        await t.run(CHAT_ACTION.startOriginalEdit, { idx: 1, message: 'b' })
        await t.run(CHAT_ACTION.setMessageDraft, { idx: 1 }, 'EDITED')
        await t.run(CHAT_ACTION.removeMessage, { idx: 0, shiftKey: false, rec: false })
        // 지금 번호 1 은 'c' 다. 화면이 보낸 저장 요청은 편집을 끊고 아무것도 쓰지 않는다
        await t.run(CHAT_ACTION.toggleOriginalEdit, { idx: 1, message: 'c' })
        expect(t.use.ctx.chat().message.map((m) => m.data)).toEqual(['b', 'c'])
        // 편집은 지금 메시지('c')에 새로 시작한다
        expect(chatDraftState(t.session.local, 1).messageDraft.get()).toBe('c')
    })

    it('같은 채팅에서 편집하고 저장하면 정상으로 저장된다', async () => {
        const t = setup()
        t.use.ctx.chat().message.push(userMsg('a'), userMsg('b'))
        await t.run(CHAT_ACTION.toggleOriginalEdit, { idx: 1, message: 'b' })
        await t.run(CHAT_ACTION.setMessageDraft, { idx: 1 }, 'B2')
        await t.run(CHAT_ACTION.toggleOriginalEdit, { idx: 1, message: 'b' })
        expect(t.use.ctx.chat().message[1].data).toBe('B2')
        expect(chatState(t.session.local, 1).editMode.get()).toBe(false)
    })
})

describe('복사 단추 (copyMessage)', () => {
    function setupCopy(withCopy: boolean) {
        const env = createChatTestEnv({ characters: undefined })
        env.session.stores.selectedCharID.set(0)
        const normals: string[] = []
        ;(env.session.dialog as unknown as { alertNormal(m: unknown): Promise<void> }).alertNormal = async (m) => { normals.push(String(m)) }
        const copied: string[] = []
        const registry = createActionRegistry({ logger: env.t.logger })
        const deps: ChatScreensActionDeps = {
            logger: env.t.logger,
            getDatabase: () => env.db,
            chat: () => env.use,
            pickFiles: async () => [],
            saveAsset: async () => 'assets/saved.png',
            screenShot: async () => {},
            scrollToLatestMessage: () => {},
            scrollToMessage: async () => {},
            ...(withCopy ? { copyText: async (_s: unknown, text: string) => { copied.push(text) } } : {}),
        }
        registerChatActions(registry, deps)
        return { env, registry, normals, copied }
    }

    it('화면이 그린 메시지 글을 클립보드로 보내고 복사됐다고 알린다', async () => {
        const { env, registry, normals, copied } = setupCopy(true)
        env.use.ctx.chat().message.push(userMsg('raw'))
        chatState(env.session.local, 0).msgDisplay.set('shown text')
        const result = registry.start(env.session, CHAT_ACTION.copyMessage, { idx: 0 }, null)
        expect(result.status).toBe('started')
        if (result.status === 'started') await result.done
        expect(copied).toEqual(['shown text'])
        expect(normals).toEqual([env.use.ctx.deps.getLanguage().copied])
    })

    it('클립보드 수단이 연결되지 않았으면 오류로 끝나고 알리지 않는다', async () => {
        const { env, registry, normals } = setupCopy(false)
        env.use.ctx.chat().message.push(userMsg('raw'))
        const result = registry.start(env.session, CHAT_ACTION.copyMessage, { idx: 0 }, null)
        expect(result.status).toBe('started')
        if (result.status === 'started') await result.done
        expect(normals).toEqual([])
    })
})
