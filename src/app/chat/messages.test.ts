// 메시지 하나에 하는 일(지우기, 고치기, 북마크, 갈라내기, 끄기, 트리거)과 이동·불러오기 범위.
// 원본: reference/src/lib/ChatScreens/Chat.svelte:106-137,394-443,937-1005, reference/src/ts/globalApi.svelte.ts:2598-2650, reference/src/lib/ChatScreens/Chats.svelte:70-95
import { describe, expect, it } from 'vitest'
import { charMsg, createChatTestEnv, testChar, userMsg } from './chat.testkit'
import { computeChatsWindow } from './index'
import { createChatCopyName } from './navigation'
import { chatState } from './state'

function withDialog(e: ReturnType<typeof createChatTestEnv>, answers: { confirm?: boolean[], input?: string[] }) {
    const confirms = [...(answers.confirm ?? [])]
    const inputs = [...(answers.input ?? [])]
    const asked: string[] = []
    const dialog = e.session.dialog as unknown as { alertConfirm(m: string): Promise<boolean>, alertInput(m: string, a?: unknown[], d?: string): Promise<string> }
    dialog.alertConfirm = async (m) => { asked.push('confirm:' + m); return confirms.shift() ?? false }
    dialog.alertInput = async (m, _a, d) => { asked.push('input:' + m + ':' + (d ?? '')); return inputs.shift() ?? '' }
    return asked
}

const three = () => [userMsg('a'), charMsg('b'), userMsg('c')]

describe('지우기', () => {
    // 원본 Chat.svelte:106-133
    it('askRemoval 이 꺼져 있으면 묻지 않고 그 메시지 하나를 지운다', async () => {
        const e = createChatTestEnv({ characters: [testChar('Alice', three())] })
        const asked = withDialog(e, {})
        await e.use.removeMessage(1, { shiftKey: false, rec: false })
        expect(asked).toEqual([])
        expect(e.messages().map((m) => m.data)).toEqual(['a', 'c'])
        expect(e.notified.saved).toBeGreaterThan(0)
    })

    it('askRemoval 이 켜져 있고 아니오라고 답하면 지우지 않는다', async () => {
        const e = createChatTestEnv({ db: { askRemoval: true }, characters: [testChar('Alice', three())] })
        const asked = withDialog(e, { confirm: [false] })
        await e.use.removeMessage(1, { shiftKey: false, rec: false })
        expect(asked).toHaveLength(1)
        expect(e.messages()).toHaveLength(3)
    })

    it('instantRemove 이거나 길게 눌렀으면 한 번 더 묻는다: 예는 그 메시지만, 아니오는 그 뒤 전부 지운다', async () => {
        const e = createChatTestEnv({ db: { instantRemove: true }, characters: [testChar('Alice', three())] })
        withDialog(e, { confirm: [true] })
        await e.use.removeMessage(1, { shiftKey: false, rec: false })
        expect(e.messages().map((m) => m.data)).toEqual(['a', 'c'])
        const e2 = createChatTestEnv({ characters: [testChar('Alice', three())] })
        withDialog(e2, { confirm: [false] })
        await e2.use.removeMessage(1, { shiftKey: false, rec: true })
        expect(e2.messages().map((m) => m.data)).toEqual(['a'])
    })

    it('Shift 를 누르고 지우면 묻지 않고 그 메시지부터 뒤 전부를 지운다', async () => {
        const e = createChatTestEnv({ db: { askRemoval: true }, characters: [testChar('Alice', three())] })
        const asked = withDialog(e, {})
        await e.use.removeMessage(1, { shiftKey: true, rec: false })
        expect(asked).toEqual([])
        expect(e.messages().map((m) => m.data)).toEqual(['a'])
    })
})

describe('고치기', () => {
    // 원본 Chat.svelte:135-153
    it('편집을 끝낼 때 메시지에 쓰고 편집 상태를 끈다', () => {
        const e = createChatTestEnv({ characters: [testChar('Alice', three())] })
        e.use.toggleOriginalEdit(1, 'ignored')
        e.use.toggleOriginalEdit(1, 'B2')
        expect(e.messages()[1].data).toBe('B2')
    })

    it('편집 중이 아닐 때 시작만 하면 메시지는 그대로다', () => {
        const e = createChatTestEnv({ characters: [testChar('Alice', three())] })
        e.use.toggleOriginalEdit(1, 'x')
        expect(e.messages()[1].data).toBe('b')
    })

    it('편집 상태에서 쓰지 않고 나갈 수 있다', () => {
        const e = createChatTestEnv({ characters: [testChar('Alice', three())] })
        e.use.startOriginalEdit(1)
        e.use.leaveEditModeWithoutSave(1)
        e.use.toggleOriginalEdit(1, 'now')
        e.use.toggleOriginalEdit(1, 'now2')
        expect(e.messages()[1].data).toBe('now2')
    })
})

describe('북마크', () => {
    // 원본 Chat.svelte:394-443
    it('이름을 적으면 그 이름으로, 비우면 뒤쪽 줄에서 만든 이름으로 북마크한다. 다시 누르면 푼다', async () => {
        const e = createChatTestEnv({ characters: [testChar('Alice', [userMsg('x'), charMsg('first line\n!skip\nuseful line here')])] })
        withDialog(e, { input: ['My name', ''] })
        await e.use.toggleBookmark(0)
        const chat = e.use.ctx.chat()
        const id0 = e.messages()[0].chatId as string
        expect(id0).toBeTruthy()
        expect(chat.bookmarks).toEqual([id0])
        expect(chat.bookmarkNames?.[id0]).toBe('My name')
        expect(e.use.isBookmarked(0)).toBe(true)
        await e.use.toggleBookmark(1)
        const id1 = e.messages()[1].chatId as string
        // 줄 3개 → 뒤쪽 절반(Math.floor(3*0.5)=1 번째부터): '!skip' 은 건너뛰고 'useful line here'
        expect(chat.bookmarkNames?.[id1]).toBe('Alice| useful line here...')
        await e.use.toggleBookmark(0)
        expect(chat.bookmarks).toEqual([id1])
        expect(chat.bookmarkNames?.[id0]).toBeUndefined()
    })

    it('없는 메시지는 아무것도 하지 않는다', async () => {
        const e = createChatTestEnv({ characters: [testChar('Alice', three())] })
        await e.use.toggleBookmark(9)
        expect(e.use.ctx.chat().bookmarks).toBeUndefined()
    })
})

describe('갈라내기', () => {
    // 원본 Chat.svelte:948-978
    it('그 메시지까지 복사한 새 채팅을 맨 앞에 두고 그 채팅으로 옮긴다', async () => {
        const chars = [testChar('Alice', three())]
        chars[0].chats[0].id = 'chat-1'
        const e = createChatTestEnv({ characters: chars })
        await e.use.branchChat(1)
        const char = e.use.ctx.char()
        expect(char.chats).toHaveLength(2)
        expect(char.chatPage).toBe(0)
        const branch = char.chats[0]
        expect(branch.name).toBe('Chat 1 (Branch)')
        expect(branch.id).not.toBe('chat-1')
        expect(branch.message.map((m) => m.data).slice(0, 2)).toEqual(['a', 'b'])
        const last = branch.message[2]
        expect(last.isComment).toBe(true)
        expect(last.disabled).toBe(true)
        expect(last.data.startsWith('{{specialcomment::branchedfrom::chat-1::Chat 1::')).toBe(true)
    })

    it('createFolderOnBranch 이면 폴더를 만들어 원래 채팅을 넣는다', async () => {
        const e = createChatTestEnv({ db: { createFolderOnBranch: true }, characters: [testChar('Alice', three())] })
        await e.use.branchChat(0)
        const char = e.use.ctx.char()
        expect(char.chatFolders?.[0].name).toBe('Branches of Chat 1')
        expect(char.chats[1].folderId).toBe(char.chatFolders?.[0].id)
    })

    // 브라우저가 보낸 번호가 범위 밖이면 아무것도 만들지 않는다(폴더도). 음수·소수·개수 이상 모두 같다.
    it('번호가 범위 밖(음수, 개수 이상, 소수)이면 채팅도 폴더도 만들지 않는다', async () => {
        const e = createChatTestEnv({ db: { createFolderOnBranch: true }, characters: [testChar('Alice', three())] })
        for (const bad of [-1, 3, 99, 1.5]) {
            await e.use.branchChat(bad)
        }
        const char = e.use.ctx.char()
        expect(char.chats).toHaveLength(1)
        expect(char.chatFolders ?? []).toHaveLength(0)
        expect(char.chats[0].folderId).toBeUndefined()
        expect(e.messages().map((m) => m.data)).toEqual(['a', 'b', 'c'])
    })
})

describe('끄기', () => {
    // 원본 Chat.svelte:985-1005
    it('이 메시지 끄기/켜기, 위쪽 전부 끄기/켜기', async () => {
        const e = createChatTestEnv({ characters: [testChar('Alice', three())] })
        await e.use.toggleMessageDisabled(1)
        expect(e.messages()[1].disabled).toBe(true)
        await e.use.toggleMessageDisabled(1)
        expect(e.messages()[1].disabled).toBe(false)
        await e.use.toggleDisableAbove(2)
        expect(e.messages()[2].disabled).toBe('allBefore')
        await e.use.toggleDisableAbove(2)
        expect(e.messages()[2].disabled).toBe(false)
    })

    // 범위 밖 번호는 오류 없이 아무것도 바꾸지 않는다(원본은 번호가 언제나 맞다고 믿는다)
    it('범위 밖 번호로 끄기/켜기를 해도 아무것도 바꾸지 않는다', async () => {
        const e = createChatTestEnv({ characters: [testChar('Alice', three())] })
        await expect(e.use.toggleMessageDisabled(3)).resolves.toBeUndefined()
        await expect(e.use.toggleMessageDisabled(-1)).resolves.toBeUndefined()
        await expect(e.use.toggleDisableAbove(7)).resolves.toBeUndefined()
        expect(e.messages().map((m) => m.disabled)).toEqual([undefined, undefined, undefined])
    })
})

describe('트리거', () => {
    // 원본 Chat.svelte:306-386
    it('버튼: risu-trigger 는 manual 트리거로, risu-btn 은 Lua 로 보내고 돌려준 채팅으로 바꾼다', async () => {
        const calls: unknown[] = []
        const newChat = { message: [userMsg('new')], name: 'Chat 1', note: '', localLore: [] }
        const e = createChatTestEnv({
            deps: {
                runTrigger: async (_c, mode, arg) => { calls.push(['trigger', mode, arg.manualName, arg.triggerId]); return { chat: newChat } as never },
                runLuaInteractionTrigger: async (type, _c, key) => { calls.push(['lua', type, key]); return undefined },
            },
        })
        await e.use.runButtonTrigger(0, { triggerName: 'go', triggerId: 'tid', btnEvent: null })
        expect(calls).toEqual([['trigger', 'manual', 'go', 'tid']])
        expect(e.messages().map((m) => m.data)).toEqual(['new'])
        await e.use.runButtonTrigger(0, { triggerName: null, triggerId: null, btnEvent: 'ev' })
        expect(calls[1]).toEqual(['lua', 'button', 'ev'])
        expect(e.messages().map((m) => m.data)).toEqual(['new'])
    })

    it('폼: 이벤트 이름이 없으면 아무것도 하지 않는다', async () => {
        let called = 0
        const e = createChatTestEnv({ deps: { runLuaInteractionTrigger: async () => { called += 1; return undefined } } })
        await e.use.runFormTrigger(0, { formEvent: null, data: {} })
        await e.use.runFormTrigger(0, { formEvent: 'f', data: { a: 1 } })
        expect(called).toBe(1)
    })
})

describe('채팅 바꾸기와 불러오기 범위', () => {
    // 원본 globalApi.svelte.ts:2618-2650
    it('changeChatTo: 번호나 id 로 옮긴다. 못 찾으면 그대로다', () => {
        const char = testChar('Alice', three())
        char.chats.push({ ...char.chats[0], id: 'second', name: 'Chat 2' })
        const e = createChatTestEnv({ characters: [char] })
        e.use.changeChatTo('second')
        expect(e.use.ctx.char().chatPage).toBe(1)
        e.use.changeChatTo('nope')
        expect(e.use.ctx.char().chatPage).toBe(1)
        e.use.changeChatTo(0)
        expect(e.use.ctx.char().chatPage).toBe(0)
    })

    it('복사 이름은 이미 있는 이름을 피해 번호를 올린다', () => {
        const char = testChar('Alice', three())
        char.chats.push({ ...char.chats[0], name: 'Chat 1 (Branch)' })
        const e = createChatTestEnv({ characters: [char] })
        expect(createChatCopyName(e.use.ctx, 'Chat 1', 'Branch')).toBe('Chat 1 (Branch 2)')
        expect(createChatCopyName(e.use.ctx, 'Chat 1 (Branch)', 'Branch')).toBe('Chat 1 (Branch 2)')
        expect(createChatCopyName(e.use.ctx, 'Chat 1', 'Copy')).toBe('Chat 1 (Copy)')
    })

    // 원본 Chats.svelte:70-95
    it('computeChatsWindow: 접힌 채팅이면 접은 번호부터 그린다', () => {
        expect(computeChatsWindow({}, undefined, 10, 4, -1)).toMatchObject({ loadStart: 9, loadEnd: 6, performanceMode: 'off', activeStreamingIndex: -1 })
        expect(computeChatsWindow({}, undefined, 10, 4, 5)).toMatchObject({ loadStart: 5, loadEnd: 1 })
        expect(computeChatsWindow({}, undefined, 10, 40, 5)).toMatchObject({ loadStart: 5, loadEnd: 0 })
        expect(computeChatsWindow({ streamingDisplayOptimizationMode: 'balanced' }, { isStreaming: true }, 10, 4, -1)).toMatchObject({ performanceMode: 'balanced', activeStreamingIndex: 9 })
    })

    // 원본 DefaultChatScreen.svelte:573-586
    it('위로 스크롤해 100 아래로 오면 불러오는 쪽수를 늘린다', () => {
        const msgs = Array.from({ length: 80 }, (_, i) => userMsg(String(i)))
        const e = createChatTestEnv({ characters: [testChar('Alice', msgs)] })
        const st = e.use.ctx.screen()
        const before = st.loadPages.get()
        e.use.onChatScrolled({ scrolled: 500, isAtBottom: false })
        expect(st.loadPages.get()).toBe(before)
        e.use.onChatScrolled({ scrolled: 50, isAtBottom: false })
        expect(st.loadPages.get()).toBeGreaterThan(before)
    })

    // 원본 DefaultChatScreen.svelte:74-84
    it('메시지로 스크롤하려면 그 메시지가 들어올 만큼 쪽수를 늘린다', () => {
        const msgs = Array.from({ length: 200 }, (_, i) => userMsg(String(i)))
        const e = createChatTestEnv({ characters: [testChar('Alice', msgs)] })
        const r = e.use.beginScrollToMessage(10)
        expect(r.neededLoadPages).toBe(200 - 10 + 5)
        expect(e.use.ctx.screen().loadPages.get()).toBeGreaterThanOrEqual(195)
        expect(e.use.ctx.screen().isScrollingToMessage.get()).toBe(true)
        e.use.finishScrollToMessage()
        expect(e.use.ctx.screen().isScrollingToMessage.get()).toBe(false)
    })
})

describe('번역 고치기', () => {
    // 원본 Chat.svelte:219-253
    it('번역 캐시의 글을 불러와 고친 뒤 같은 열쇠로 다시 쓴다', async () => {
        const cache = new Map<string, string>([['shown', 'cached translation']])
        const e = createChatTestEnv({
            db: { translateBeforeHTMLFormatting: true } as never,
            characters: [testChar('Alice', three())],
            deps: {
                getLLMCache: async (k) => cache.get(k) ?? null,
                setLLMCache: async (k, v) => { cache.set(k, v) },
            },
        })
        const st = chatState(e.session.local, 1)
        st.msgDisplay.set('shown')
        await e.use.loadTranslationForEdit(1, false)
        expect(st.editTranslationMode.get()).toBe(true)
        expect(st.editTranslationText.get()).toBe('cached translation')
        expect(st.loadingTranslationEdit.get()).toBe(false)
        await e.use.saveTranslationEdit(1, 'edited')
        expect(cache.get('shown')).toBe('edited')
        expect(st.editTranslationMode.get()).toBe(false)
        expect(st.chatBodyRevision.get()).toBe(1)
    })

    it('부분 수정이 번역문을 고치면 원문은 건드리지 않고 번역 캐시만 고친다', async () => {
        const cache = new Map<string, string>()
        const e = createChatTestEnv({ characters: [testChar('Alice', three())], deps: { setLLMCache: async (k, v) => { cache.set(k, v) } } })
        await e.use.savePartialEdit(1, { newData: 'T', target: 'translation', translationKey: 'k' })
        expect(cache.get('k')).toBe('T')
        expect(e.messages()[1].data).toBe('b')
        await e.use.savePartialEdit(1, { newData: 'O', target: 'original' })
        expect(e.messages()[1].data).toBe('O')
        await e.use.savePartialEdit(-1, { newData: 'Z', target: 'original' })
        expect(e.messages().map((m) => m.data)).toEqual(['a', 'O', 'c'])
    })
})
