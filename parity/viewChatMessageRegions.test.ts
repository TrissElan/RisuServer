// 화면의 원본 교차 확인: Chats.svelte 메시지 목록의 영역(region) 동기화.
// 메시지 200개인 채팅에서 마지막 메시지 글만 바뀌었을 때 다시 그려 보내는 영역이 그 메시지뿐임을 확인한다.
// regionSync.ts 의 기준 비교(baseline)가 바뀐 내용만 보내는지, 후보 렌더 수와 보낸 영역 수를 구별해서 본다.
import { describe, expect, it } from 'vitest'
import { createTestView } from '../src/view/core/view.testkit'
import { normalizeDatabase } from '../src/domain/normalize'
import { createPresetTemplate } from '../src/domain/preset'
import type { Database } from '../src/domain/database'
import type { character } from '../src/domain/character'
import type { Message } from '../src/domain/chat'
import { Chats } from '../src/view/ChatScreens/Chats'
import type { ChatBodyServiceExtension } from '../src/view/ChatScreens/ChatBody'
import { splitRegionContents } from '../src/view/core/region'

function testChar(messages: Message[]): character {
    return {
        name: 'TestChar',
        image: '',
        firstMessage: 'Hello',
        alternateGreetings: [],
        chatPage: 0,
        chats: [{ id: 'chat1', name: 'Chat 1', message: messages, bookmarks: [], bookmarkNames: {} }],
        largePortrait: false,
        chaId: 'test-char',
        type: 'character',
    } as unknown as character
}

function makeMessages(count: number): Message[] {
    return Array.from({ length: count }, (_, i) => ({
        role: i % 2 === 0 ? 'user' : 'char',
        data: `message ${i}`,
        chatId: `msg-${i}`,
    })) as unknown as Message[]
}

// Chat 이 실제 ChatBody 를 그리므로 ChatBody 가 쓰는 서비스를 채운다(ChatScreens.test.ts 와 같은 최소 대역).
function setup(messages: Message[]) {
    const char = testChar(messages)
    const db = normalizeDatabase({ characters: [char], useAutoSuggestions: false } as unknown as Database, createPresetTemplate())
    const t = createTestView({ db })
    const slots = t.ctx.services as typeof t.ctx.services & Partial<ChatBodyServiceExtension>
    slots.risuChatParser = (text) => text
    slots.parseMarkdown = async (data) => `<p>${data}</p>`
    slots.postTranslationParse = async (data) => data
    slots.trimMarkdown = (data) => data
    slots.addMetadataToElement = (data) => data
    slots.translateHTML = async (h) => h
    slots.getModuleAssets = () => []
    t.session.stores.selectedCharID.set(0)
    return { t, char }
}

describe('Chats 영역 동기화: 200개 메시지에서 마지막 글만 바뀌면 그 영역만 보낸다', () => {
    it('메시지마다 영역이 있고, 마지막 메시지 글만 바뀌면 그 영역의 내용만 달라진다', async () => {
        const messages = makeMessages(200)
        const { t, char } = setup(messages)

        // 첫 렌더
        const out1 = (await Chats({
            messages,
            currentCharacter: char,
            onReroll: { name: 'test#reroll' },
            unReroll: { name: 'test#unReroll' },
            currentUsername: 'User',
            userIcon: '',
            loadPages: 200,
        }, t.ctx)).html

        // 영역이 200개 있는지 확인
        const regions1 = splitRegionContents(out1)
        expect(regions1.size).toBe(200)

        // 마지막 메시지(인덱스 199)의 글만 바꾼다
        messages[199] = { ...messages[199], data: 'updated last message' }
        char.chats[0].message = messages

        // 두 번째 렌더
        const out2 = (await Chats({
            messages,
            currentCharacter: char,
            onReroll: { name: 'test#reroll' },
            unReroll: { name: 'test#unReroll' },
            currentUsername: 'User',
            userIcon: '',
            loadPages: 200,
        }, t.ctx)).html

        const regions2 = splitRegionContents(out2)
        expect(regions2.size).toBe(200)

        // 바뀐 영역: 마지막 메시지(인덱스 199)의 영역만 달라져야 한다
        let changedCount = 0
        let changedId = ''
        for (const [id, content] of regions1) {
            const newContent = regions2.get(id)
            if (newContent !== content) {
                changedCount++
                changedId = id
            }
        }

        // 후보 렌더 수: 200개 모두 다시 그렸다(dep.db 에 걸려 있으므로)
        // 보낸 영역 수: 기준 비교로 바뀐 내용만 보내므로 1개뿐이다
        expect(changedCount).toBe(1)
        expect(changedId).toContain('199')
    })

    it('메시지 추가 시 새 메시지 영역만 추가된다', async () => {
        const messages = makeMessages(10)
        const { t, char } = setup(messages)

        const out1 = (await Chats({
            messages,
            currentCharacter: char,
            onReroll: { name: 'test#reroll' },
            unReroll: { name: 'test#unReroll' },
            currentUsername: 'User',
            userIcon: '',
            loadPages: 20,
        }, t.ctx)).html

        const regions1 = splitRegionContents(out1)
        expect(regions1.size).toBe(10)

        // 메시지 하나 추가
        messages.push({ role: 'char', data: 'new message', chatId: 'msg-new' } as unknown as Message)
        char.chats[0].message = messages

        const out2 = (await Chats({
            messages,
            currentCharacter: char,
            onReroll: { name: 'test#reroll' },
            unReroll: { name: 'test#unReroll' },
            currentUsername: 'User',
            userIcon: '',
            loadPages: 20,
        }, t.ctx)).html

        const regions2 = splitRegionContents(out2)
        expect(regions2.size).toBe(11)

        // 기존 10개 영역의 내용은 같아야 한다
        let changedCount = 0
        for (const [id, content] of regions1) {
            if (regions2.get(id) !== content) changedCount++
        }
        expect(changedCount).toBe(0)
    })

    it('loadPages 가 줄면 영역 수가 줄어든다', async () => {
        const messages = makeMessages(50)
        const { t, char } = setup(messages)

        const out1 = (await Chats({
            messages,
            currentCharacter: char,
            onReroll: { name: 'test#reroll' },
            unReroll: { name: 'test#unReroll' },
            currentUsername: 'User',
            userIcon: '',
            loadPages: 50,
        }, t.ctx)).html

        const regions1 = splitRegionContents(out1)
        expect(regions1.size).toBe(50)

        const out2 = (await Chats({
            messages,
            currentCharacter: char,
            onReroll: { name: 'test#reroll' },
            unReroll: { name: 'test#unReroll' },
            currentUsername: 'User',
            userIcon: '',
            loadPages: 10,
        }, t.ctx)).html

        const regions2 = splitRegionContents(out2)
        expect(regions2.size).toBe(10)
    })
})
