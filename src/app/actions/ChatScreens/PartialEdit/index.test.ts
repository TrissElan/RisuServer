import { describe, expect, it } from 'vitest'
import { createJsdomWindow } from '../../../../adapters/render/jsdomWindow'
import { chatState, partialEditState } from '../../../chat'
import { charMsg, createChatTestEnv, testChar, userMsg } from '../../../chat/chat.testkit'
import { createActionRegistry } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import { ELEMENT_MEASURE_KEYS } from '../../core/args'
import type { ChatScreensActionDeps } from '../deps'
import { PARTIAL_EDIT_ACTION as A, blockButtonStyle, canShowDragSelection, dragButtonStyle, editTextHeight, hasTextContent, isMouseInButtonZone, isMouseOnBlockButton, partialEditViewState, registerPartialEditActions } from './index'
import type { PartialEditRect } from './index'

const RECT: PartialEditRect = { left: 100, top: 80, right: 220, bottom: 120, width: 120, height: 40 }

function measure(scrollHeight: number) {
    return Object.fromEntries(ELEMENT_MEASURE_KEYS.map((key) => [key, key === 'scrollHeight' ? scrollHeight : 0]))
}

interface Setup extends ReturnType<typeof createChatTestEnv> {
    registry: ActionRegistry
    run(name: string, args?: unknown, input?: unknown): Promise<void>
}

function setup(data = 'before **bold text** after\n\nrepeat target\n\nrepeat target'): Setup {
    const env = createChatTestEnv({
        characters: [testChar('Alice', [userMsg(data)])],
        deps: { htmlWindow: createJsdomWindow },
    })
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
    }
    registerPartialEditActions(registry, deps)
    return Object.assign(env, {
        registry,
        async run(name: string, args: unknown = null, input: unknown = null) {
            const result = registry.start(env.session, name, args, input)
            expect(result.status).toBe('started')
            if (result.status === 'started') await result.done
        },
    })
}

async function showDrag(t: Setup, text: string): Promise<void> {
    await t.run(A.showDragButton, { idx: 0, text, rect: RECT })
}

describe('메시지 번호 범위 검사 (원본 Chats.svelte 의 0 이상 메시지 수 미만, DefaultChatScreen 의 인사말 -1)', () => {
    it.each([-2, 1, 1000000000, 0.5, 'x', null])('범위 밖 번호 %s 는 지역 상태를 만들지 않는다', async (idx) => {
        const t = setup()
        const before = t.session.local.keys().length
        const result = t.registry.start(t.session, A.setViewport, { idx, visible: true }, null)
        if (result.status === 'started') await result.done
        expect(t.session.local.keys().length).toBe(before)
    })

    it('범위 안 번호(0, 인사말 -1)는 지역 상태를 만든다', async () => {
        const t = setup()
        const before = t.session.local.keys().length
        await t.run(A.setViewport, { idx: 0, visible: true })
        const afterZero = t.session.local.keys().length
        expect(afterZero).toBeGreaterThan(before)
        await t.run(A.setViewport, { idx: -1, visible: true })
        expect(t.session.local.keys().length).toBeGreaterThan(afterZero)
    })

    it('release 는 범위 밖 번호여도 오류로 끝나지 않고, 그 번호의 진행 중 찾기 번호를 새로 만들지 않는다', async () => {
        const t = setup()
        const keysBefore = t.session.local.keys().length
        await t.run(A.release, { idx: 1 })
        await t.run(A.release, { idx: 0 })
        expect(t.use.ctx.rt.matchingRequestIds.has(0)).toBe(false)
        expect(t.use.ctx.rt.matchingRequestIds.has(1)).toBe(false)
        expect(t.session.local.keys().length).toBe(keysBefore)
    })

    it('release 는 범위 밖 번호라도 이미 있던 진행 중 찾기 번호만 올린다', async () => {
        const t = setup()
        t.use.ctx.rt.matchingRequestIds.set(1, 4)
        const keysBefore = t.session.local.keys().length
        await t.run(A.release, { idx: 1 })
        expect(t.use.ctx.rt.matchingRequestIds.get(1)).toBe(5)
        expect(t.session.local.keys().length).toBe(keysBefore)
    })

    it('캐릭터를 고르지 않았으면 번호 0 은 거절하고 -1 만 받는다', async () => {
        const t = setup()
        t.session.stores.selectedCharID.set(5)
        const before = t.session.local.keys().length
        const zero = t.registry.start(t.session, A.setViewport, { idx: 0, visible: true }, null)
        if (zero.status === 'started') await zero.done
        expect(t.session.local.keys().length).toBe(before)
        await t.run(A.setViewport, { idx: -1, visible: true })
        expect(t.session.local.keys().length).toBeGreaterThan(before)
    })
})

describe('원본 화면 계산', () => {
    it('블록·드래그 단추의 위치와 높이·마우스 영역을 원본 식대로 계산한다', () => {
        expect(blockButtonStyle(RECT)).toEqual({ position: 'fixed', top: '44px', left: '100px', display: 'flex', gap: '4px', 'z-index': '1000' })
        expect(dragButtonStyle(RECT)).toEqual({ position: 'fixed', top: '124px', left: '124px', display: 'flex', gap: '4px', 'z-index': '1000' })
        expect(editTextHeight(20)).toBe('60px')
        expect(editTextHeight(92)).toBe('92px')
        expect(isMouseOnBlockButton(100, 80, RECT)).toBe(true)
        expect(isMouseOnBlockButton(99, 80, RECT)).toBe(false)
        expect(isMouseOnBlockButton(100, 80, null)).toBe(false)
        expect(isMouseInButtonZone(100, 36, RECT)).toBe(true)
        expect(isMouseInButtonZone(100, 35, RECT)).toBe(false)
        expect(isMouseInButtonZone(100, 80, RECT)).toBe(false)
    })

    it('버튼을 제외한 글과 드래그 최소 조건을 검사한다', () => {
        const win = createJsdomWindow()
        expect(hasTextContent(win, '<p> <button>지우기</button> 본문</p>')).toBe(true)
        expect(hasTextContent(win, '<p> <button>지우기</button></p>')).toBe(false)
        expect(canShowDragSelection('12345', RECT)).toBe(true)
        expect(canShowDragSelection('1234', RECT)).toBe(false)
        expect(canShowDragSelection('     ', RECT)).toBe(false)
        expect(canShowDragSelection('12345', { ...RECT, width: 0, height: 0 })).toBe(false)
    })
})

describe('부분 수정 동작', () => {
    it('고른 글을 찾아 수정하고 입력칸 높이를 거쳐 DB 에 저장한다', async () => {
        const t = setup()
        await showDrag(t, 'bold text')
        await t.run(A.startDragEdit, { idx: 0, translatedView: false, firstMessage: false })
        const state = partialEditState(t.session.local, 0)
        const view = partialEditViewState(t.session.local, 0)
        expect(state.isEditing.get()).toBe(true)
        expect(state.editText.get()).toBe('bold text')
        expect(view.dragButton.get()?.visible).toBe(false)
        expect(view.dragButton.get()?.text).toBe('')
        await t.run(A.adjustHeight, { idx: 0 }, { value: 'changed', measures: { self: measure(92) } })
        expect(state.editText.get()).toBe('changed')
        expect(view.editHeight.get()).toBe('92px')
        await t.run(A.handleSave, { idx: 0 })
        expect(t.messages()[0].data).toBe('before **changed** after\n\nrepeat target\n\nrepeat target')
        expect(state.isEditing.get()).toBe(false)
        expect(view.editHeight.get()).toBe('60px')
    })

    it('같은 글이 여러 번 나오면 후보를 고르고, Escape 는 취소한다', async () => {
        const t = setup()
        await showDrag(t, 'repeat target')
        await t.run(A.startDragEdit, { idx: 0 })
        const state = partialEditState(t.session.local, 0)
        expect(state.matchingState.get().mode).toBe('edit')
        expect(state.matchingState.get().foundMatches).toHaveLength(2)
        await t.run(A.selectMatchAtIndex, { idx: 0, index: 1 })
        expect(state.isEditing.get()).toBe(true)
        expect(state.matchingState.get().selectedRange?.start).toBe(state.matchingState.get().foundMatches[1].start)
        await t.run(A.handleKeydown, { idx: 0 }, { fields: { key: 'Escape', ctrlKey: false, metaKey: false } })
        expect(state.isEditing.get()).toBe(false)
        expect(state.matchingState.get().selectedRange).toBeNull()
    })

    it('원문에서 찾지 못하면 실패 창을 띄우고 단추는 숨기지 않는다', async () => {
        const t = setup()
        await showDrag(t, 'zzzzzzzzzzzzzzzzzzzz')
        await t.run(A.startDragDelete, { idx: 0 })
        const state = partialEditState(t.session.local, 0)
        expect(state.showMatchFailedModal.get()).toBe(true)
        expect(partialEditViewState(t.session.local, 0).dragButton.get()?.visible).toBe(true)
        await t.run(A.closeMatchFailedModal, { idx: 0 })
        expect(state.showMatchFailedModal.get()).toBe(false)
    })

    it('삭제는 확인 뒤 범위를 지우고 줄바꿈 세 개 이상을 두 개로 줄인다', async () => {
        const t = setup('before\n\ntarget phrase\n\n\nafter')
        await showDrag(t, 'target phrase')
        await t.run(A.startDragDelete, { idx: 0 })
        expect(partialEditState(t.session.local, 0).isConfirmingDelete.get()).toBe(true)
        await t.run(A.handleConfirmDelete, { idx: 0 })
        expect(t.messages()[0].data).toBe('before\n\nafter')
        expect(partialEditState(t.session.local, 0).isConfirmingDelete.get()).toBe(false)
    })

    it('HTML 블록을 원문에서 찾고 Ctrl+Enter 로 저장한다', async () => {
        const t = setup('앞 bold text 뒤')
        await t.run(A.showBlockButton, { idx: 0, html: '<p>앞 <strong>bold text</strong> 뒤</p>', innerHTML: '앞 <strong>bold text</strong> 뒤', rect: RECT })
        await t.run(A.startBlockEdit, { idx: 0 })
        expect(partialEditState(t.session.local, 0).isEditing.get()).toBe(true)
        await t.run(A.adjustHeight, { idx: 0 }, '바뀜')
        await t.run(A.handleKeydown, { idx: 0 }, { fields: { key: 'Enter', ctrlKey: true, metaKey: false } })
        expect(t.messages()[0].data).toBe('바뀜')
        expect(partialEditViewState(t.session.local, 0).blockButton.get()?.visible).toBe(false)
    })

    it('번역 보기에서는 원문 DB 대신 번역 캐시를 고친다', async () => {
        const t = setup('original message')
        t.db.translatorType = 'llm'
        chatState(t.session.local, 0).translated.set(true)
        chatState(t.session.local, 0).msgDisplay.set('translated source')
        t.deps.parseMarkdown = async () => 'cache-key'
        t.deps.getLLMCache = async (key) => key === 'cache-key' ? 'translated target phrase' : null
        const writes: [string, string][] = []
        t.deps.setLLMCache = async (key, data) => { writes.push([key, data]) }
        await showDrag(t, 'target phrase')
        await t.run(A.startDragEdit, { idx: 0, translatedView: true })
        expect(partialEditState(t.session.local, 0).matchingState.get().sourceType).toBe('translation')
        await t.run(A.adjustHeight, { idx: 0 }, 'changed')
        await t.run(A.handleSave, { idx: 0 })
        expect(writes).toEqual([['cache-key', 'translated changed']])
        expect(t.messages()[0].data).toBe('original message')
        expect(chatState(t.session.local, 0).chatBodyRevision.get()).toBe(1)
    })

    it('보이지 않게 되면 두 단추를 숨기고 진행 중 찾기를 무효로 끝낸다', async () => {
        const t = setup()
        await t.run(A.showBlockButton, { idx: 0, html: '<p>bold text</p>', innerHTML: 'bold text', rect: RECT })
        await showDrag(t, 'bold text')
        await t.run(A.setViewport, { idx: 0, visible: false })
        const view = partialEditViewState(t.session.local, 0)
        expect(view.blockButton.get()?.visible).toBe(false)
        expect(view.dragButton.get()?.visible).toBe(false)
        // 진행 중 찾기가 있었던 번호만 release 가 올린다(찾기가 시작될 때 이 번호의 찾기 번호가 만들어진다)
        t.use.ctx.rt.matchingRequestIds.set(0, 0)
        const before = t.use.ctx.rt.matchingRequestIds.get(0) ?? 0
        await t.run(A.release, { idx: 0 })
        expect(t.use.ctx.rt.matchingRequestIds.get(0)).toBe(before + 1)
    })
})

// 부분 수정의 원점: 시작한 메시지가 지금 것과 같을 때만 저장한다. 번호(idx)만 같은 다른 메시지에는 아무것도 쓰지 않는다.
describe('부분 수정의 원점', () => {
    const TARGET = 'before **bold text** after\n\nrepeat target\n\nrepeat target'

    // 같은 캐릭터에 채팅 두 개(A: chat-a, B: chat-b). B 의 0번 메시지는 A 와 글이 다르다.
    function setupTwoChats(): Setup {
        const t = setup(TARGET)
        const chatA = t.db.characters[0].chats[0]
        chatA.id = 'chat-a'
        const chatB = structuredClone(chatA)
        chatB.id = 'chat-b'
        chatB.name = 'Chat 2'
        chatB.message = [charMsg('B original')]
        t.db.characters[0].chats.push(chatB)
        return t
    }

    async function startEditOnFirst(t: Setup): Promise<void> {
        await showDrag(t, 'bold text')
        await t.run(A.startDragEdit, { idx: 0, translatedView: false, firstMessage: false })
        expect(partialEditState(t.session.local, 0).isEditing.get()).toBe(true)
        await t.run(A.adjustHeight, { idx: 0 }, 'changed')
    }

    it('채팅을 바꾼 뒤 저장하면 다른 채팅의 같은 번호 메시지를 바꾸지 않고 편집 상태를 버린다', async () => {
        const t = setupTwoChats()
        await startEditOnFirst(t)
        t.db.characters[0].chatPage = 1
        await t.run(A.handleSave, { idx: 0 })
        expect(t.db.characters[0].chats[1].message[0].data).toBe('B original')
        expect(t.db.characters[0].chats[0].message[0].data).toBe(TARGET)
        expect(partialEditState(t.session.local, 0).isEditing.get()).toBe(false)
        expect(partialEditState(t.session.local, 0).origin.get()).toBeNull()
    })

    it('채팅을 바꾼 뒤 지우기를 확인해도 다른 채팅 메시지는 그대로다', async () => {
        const t = setupTwoChats()
        await showDrag(t, 'bold text')
        await t.run(A.startDragDelete, { idx: 0 })
        expect(partialEditState(t.session.local, 0).isConfirmingDelete.get()).toBe(true)
        t.db.characters[0].chatPage = 1
        await t.run(A.handleConfirmDelete, { idx: 0 })
        expect(t.db.characters[0].chats[1].message[0].data).toBe('B original')
        expect(t.db.characters[0].chats[0].message[0].data).toBe(TARGET)
    })

    it('캐릭터를 바꾼 뒤 저장하면 다른 캐릭터의 메시지를 바꾸지 않는다', async () => {
        const t = setup(TARGET)
        t.db.characters.push(testChar('Bob', [userMsg('bob message')]))
        await startEditOnFirst(t)
        t.session.stores.selectedCharID.set(1)
        await t.run(A.handleSave, { idx: 0 })
        expect(t.db.characters[1].chats[0].message[0].data).toBe('bob message')
        expect(t.db.characters[0].chats[0].message[0].data).toBe(TARGET)
    })

    it('시작한 메시지 앞의 메시지를 지우면 번호가 밀려도 다른 메시지를 고치지 않는다', async () => {
        const t = setup(TARGET)
        t.db.characters[0].chats[0].message = [userMsg('intro'), userMsg('unique phrase here'), userMsg('end')]
        await t.run(A.showDragButton, { idx: 1, text: 'unique phrase here', rect: RECT })
        await t.run(A.startDragEdit, { idx: 1, translatedView: false, firstMessage: false })
        expect(partialEditState(t.session.local, 1).isEditing.get()).toBe(true)
        await t.run(A.adjustHeight, { idx: 1 }, 'changed')
        t.db.characters[0].chats[0].message.splice(0, 1)
        await t.run(A.handleSave, { idx: 1 })
        expect(t.db.characters[0].chats[0].message.map((m) => m.data)).toEqual(['unique phrase here', 'end'])
    })

    it('채팅 id 가 없는 두 채팅에 같은 글이 있어도 채팅을 바꾸면 저장하지 않는다', async () => {
        const t = setupTwoChats()
        const [chatA, chatB] = t.db.characters[0].chats
        Reflect.deleteProperty(chatA, 'id')
        Reflect.deleteProperty(chatB, 'id')
        chatB.message = structuredClone(chatA.message)
        await startEditOnFirst(t)
        t.db.characters[0].chatPage = 1
        await t.run(A.handleSave, { idx: 0 })
        expect(chatB.message[0].data).toBe(TARGET)
        expect(chatA.message[0].data).toBe(TARGET)
    })

    it('다른 채팅에서 새로 찾을 때 이전 채팅의 수정 창을 이어받지 않는다', async () => {
        const t = setupTwoChats()
        await startEditOnFirst(t)
        t.db.characters[0].chatPage = 1
        t.db.characters[0].chats[1].message[0].data = 'repeat target\n\nrepeat target'
        await showDrag(t, 'repeat target')
        await t.run(A.startDragEdit, { idx: 0, translatedView: false, firstMessage: false })
        const state = partialEditState(t.session.local, 0)
        expect(state.isEditing.get()).toBe(false)
        expect(state.matchingState.get().mode).toBe('edit')
        expect(state.matchingState.get().foundMatches).toHaveLength(2)
        expect(state.origin.get()?.chatId).toBe('chat-b')
    })

    it('같은 채팅에서는 그대로 저장된다', async () => {
        const t = setupTwoChats()
        await startEditOnFirst(t)
        await t.run(A.handleSave, { idx: 0 })
        expect(t.db.characters[0].chats[0].message[0].data).toBe('before **changed** after\n\nrepeat target\n\nrepeat target')
        expect(t.db.characters[0].chats[1].message[0].data).toBe('B original')
    })
})
