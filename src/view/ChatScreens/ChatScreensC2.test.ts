// 원본: reference/src/lib/ChatScreens/Chats.svelte, Chat.svelte, Message.svelte
// 채팅 화면 컴포넌트(Chats, Chat, Message)의 단위 시험.
// Chat 은 실제 ChatBody 를 기본값으로 그리므로, 본문 파싱은 진짜 src/engine/render 를 쓴다(ChatBody.test.ts 와 같은 방식).
import { describe, expect, it } from 'vitest'
import { createJsdomWindow } from '../../adapters/render/jsdomWindow'
import { createRenderer } from '../../engine/render/renderer'
import type { RenderContext } from '../../engine/render/types'
import { createTestView } from '../core/view.testkit'
import { normalizeDatabase } from '../../domain/normalize'
import { createPresetTemplate } from '../../domain/preset'
import type { Database } from '../../domain/database'
import type { character } from '../../domain/character'
import { chatState } from '../../app/chat'
import { messageOriginOf } from '../../app/chat/state'
import { chatDraftState } from '../../app/actions/ChatScreens/ChatActions'
import { html } from '../core'
import type { Component } from '../core'
import { partialEditViewState } from '../../app/actions/ChatScreens/PartialEdit'
import { Chats } from './Chats'
import { Chat } from './Chat'
import { Message } from './Message'
import type { ChatComponentProps, ChatBodyProps } from './Chat'
import type { ChatBodyServiceExtension } from './ChatBody'

const jsdomWin = createJsdomWindow()

function renderCtx(): RenderContext {
    return {
        settings: { assetMaxDifference: 2 } as RenderContext['settings'],
        strings: { error: 'Error', cot: 'Chain of Thoughts', toolCalled: "Tool '{{tool}}' Called" },
        clientInfo: { screenWidth: 1280, screenHeight: 800, language: 'en-US', timeZone: 'UTC' },
        logger: { debug() {}, info() {}, warn() {}, error() {} },
        parseCbs: (t) => t,
        findCharacterById: () => { throw new Error('unused') },
        currentCharacter: { image: '' } as RenderContext['currentCharacter'],
        getUserIcon: () => '',
        getModuleAssets: () => [],
        getFileSrc: async (p) => 'SRC:' + p,
        inlays: { get: async () => null, createUrl: () => '' },
        runDisplayScripts: async (_c, d) => ({ data: d }),
    }
}

function testChar(): character {
    return {
        name: 'TestChar',
        image: '',
        firstMessage: 'Hello',
        alternateGreetings: [],
        chatPage: 0,
        chats: [{ id: 'chat1', name: 'Chat 1', message: [], bookmarks: [], bookmarkNames: {} }],
        largePortrait: false,
        chaId: 'test-char',
        type: 'character',
    } as unknown as character
}

function setup(db: Record<string, unknown> = {}, client?: { screenWidth: number, screenHeight: number, language: string, timeZone: string }) {
    const char = testChar()
    const normalized = normalizeDatabase({ characters: [char], useAutoSuggestions: false, ...db } as unknown as Database, createPresetTemplate())
    const t = createTestView({ db: normalized, client })
    // ChatBody 가 쓰는 서비스(원본 함수 자리)를 진짜 렌더러로 채운다.
    const renderer = createRenderer({ window: jsdomWin })
    const rctx = renderCtx()
    const slots = t.ctx.services as typeof t.ctx.services & Partial<ChatBodyServiceExtension>
    slots.risuChatParser = (text) => text
    const parseMarkdown: ChatBodyServiceExtension['parseMarkdown'] = (data, charArg, mode, chatID, cbs) => renderer.parseMarkdown(rctx, data, charArg, mode, chatID, cbs)
    slots.parseMarkdown = parseMarkdown
    slots.postTranslationParse = (data) => renderer.postTranslationParse(rctx, data)
    slots.trimMarkdown = (data) => renderer.trimMarkdown(rctx, data)
    slots.addMetadataToElement = (data, modelShortName) => renderer.addMetadataToElement(rctx, data, modelShortName)
    slots.translateHTML = async (h) => `<p>tr:${h}</p>`
    slots.getModuleAssets = () => []
    t.session.stores.selectedCharID.set(0)
    return { ...t, char }
}

describe('Message', () => {
    it('TODO stub 은 빈 출력을 돌려준다', async () => {
        const t = setup()
        const out = await Message({
            characterIcon: '', characterName: '', characterIconType: 'normal',
            onCopy: () => {}, onBookmark: () => {}, onRegenerate: () => {}, onDegenerate: () => {},
            onRemove: () => {}, onDisableButtonClick: () => {}, onCutButtonClick: () => {},
            pagesString: '', isTranslation: false, isBookmarked: false, isComment: false,
            isDisabled: false, message: '',
        }, t.ctx)
        expect(out.html).toBe('')
    })
})

describe('Chat', () => {
    const baseProps: ChatComponentProps = {
        message: 'Hello world',
        isLastMemory: false,
        idx: 0,
        totalLength: 1,
        name: 'TestChar',
        role: 'char',
    }

    it('창(팝업)처럼 글 없이 그리면 고치기 단추는 빈 글 대신 DB 의 그 메시지 글을 넘긴다', async () => {
        const t = setup()
        t.session.stores.selectedCharID.set(0)
        t.ctx.getDatabase()!.characters[0].chats[0].message = [{ role: 'char', data: 'plain db text', time: 1 }]
        const out = (await Chat({ idx: 0, isLastMemory: false, role: 'char', name: 'TestChar' }, t.ctx)).html
        expect(out).toContain('plain db text')
    })

    it('기본 테마에서 메시지 본문과 이름을 그린다', async () => {
        const t = setup()
        const out = (await Chat(baseProps, t.ctx)).html
        expect(out).toContain('Hello world')
        expect(out).toContain('TestChar')
        expect(out).toContain('risu-chat')
    })

    it('disabled === true 일 때 위아래 점선을 그린다', async () => {
        const t = setup()
        const out = (await Chat({ ...baseProps, disabled: true }, t.ctx)).html
        expect(out).toContain('border-dashed')
        expect(out).toContain('border-blue-500')
    })

    it('disabled === allBefore 일 때 아래쪽 점선이 amber 다', async () => {
        const t = setup()
        const out = (await Chat({ ...baseProps, disabled: 'allBefore' }, t.ctx)).html
        expect(out).toContain('border-amber-500')
    })

    it('주석 메시지는 주석 글을 그린다', async () => {
        const t = setup()
        const out = (await Chat({ ...baseProps, message: 'a comment', isComment: true }, t.ctx)).html
        expect(out).toContain('a comment')
        expect(out).toContain('italic')
    })

    it('빈 메시지(idx === -1)는 noMessage 를 그린다', async () => {
        const t = setup()
        const out = (await Chat({ ...baseProps, message: '', idx: -1 }, t.ctx)).html
        expect(out).toContain('Type something to start the chat.')
    })

    it('mobilechat 테마에서 말풍선을 그린다', async () => {
        const t = setup({ theme: 'mobilechat' })
        const out = (await Chat(baseProps, t.ctx)).html
        expect(out).toContain('bg-gray-100')
        expect(out).toContain('rounded-lg')
    })

    it('cardboard 테마에서 카드를 그린다', async () => {
        const t = setup({ theme: 'cardboard' })
        const out = (await Chat(baseProps, t.ctx)).html
        expect(out).toContain('bg-linear-to-b')
    })

    it('생성 정보가 있으면 모델 이름 단추를 그린다', async () => {
        const t = setup({ requestInfoInsideChat: true })
        const out = (await Chat({ ...baseProps, messageGenerationInfo: { model: 'gpt4', inputTokens: 100 } }, t.ctx)).html
        expect(out).toContain('lucide-bot')
        expect(out).toContain('GPT-4')
    })

    it('고치기 모드에서 입력칸을 그린다', async () => {
        const t = setup()
        t.ctx.getDatabase()!.characters[0].chats[0].message.push({ role: 'char', data: 'Hello world' })
        // 편집은 시작한 메시지에만 보인다. 시작할 때의 원점(편집이 가리키는 메시지)을 같이 적는다(원본: 시작할 때 컴포넌트가 이미 있다).
        chatState(t.session.local, 0).editOrigin.set(messageOriginOf(t.ctx.getDatabase()!, 0, 0))
        chatState(t.session.local, 0).editMode.set(true)
        const out = (await Chat(baseProps, t.ctx)).html
        expect(out).toContain('textarea')
    })

    it('편집을 시작한 메시지가 바뀌었으면(원점이 다르면) 고치기 입력칸을 그리지 않는다', async () => {
        const t = setup()
        t.ctx.getDatabase()!.characters[0].chats[0].message.push({ role: 'char', data: 'Hello world' })
        chatState(t.session.local, 0).editOrigin.set(messageOriginOf(t.ctx.getDatabase()!, 0, 0))
        chatState(t.session.local, 0).editMode.set(true)
        // 같은 번호의 메시지 글이 바뀌었다(지우기·순서 바뀜 등)
        t.ctx.getDatabase()!.characters[0].chats[0].message[0].data = 'other'
        const out = (await Chat(baseProps, t.ctx)).html
        expect(out).not.toContain('textarea')
    })

    it('본문은 실제 ChatBody 자리에 원본 인자로 그린다', async () => {
        const t = setup()
        const seen: ChatBodyProps[] = []
        const stub: Component<ChatBodyProps> = async (p) => {
            seen.push(p)
            return html`<i data-test-body>BODY</i>`
        }
        const out = (await Chat({ ...baseProps, chatBody: stub }, t.ctx)).html
        expect(out).toContain('BODY')
        expect(seen).toHaveLength(1)
        expect(seen[0].msgDisplay).toBe('Hello world')
        expect(seen[0].role).toBe('char')
        expect(seen[0].name).toBe('TestChar')
        expect(seen[0].idx).toBe(0)
        expect(seen[0].firstMessage).toBe(false)
    })

    it('본문 span 에 원본처럼 prose-invert 를 단다', async () => {
        const t = setup()
        const out = (await Chat(baseProps, t.ctx)).html
        expect(out).toContain('prose-invert')
    })

    it('생성 정보가 없어도 genInfo 바깥 div 를 그린다', async () => {
        const t = setup()
        const out = (await Chat(baseProps, t.ctx)).html
        expect(out).not.toContain('lucide-bot')
    })

    it('삼선 메뉴·메시지 비활성화·Cut Messages for AI 없이 분기 버튼과 전체 단추·모델명이 본문 아래 우하단에 배치된다', async () => {
        const t = setup({ requestInfoInsideChat: true })
        const out = (await Chat({ ...baseProps, messageGenerationInfo: { model: 'gpt4', inputTokens: 100 } }, t.ctx)).html
        expect(out).not.toContain('button-icon-menu')
        expect(out).not.toContain('toggleMessageDisabled')
        expect(out).not.toContain('toggleDisableAbove')
        expect(out).toContain('button-icon-branch')
        expect(out).toContain('button-icon-edit')
        expect(out).toContain('lucide-bot')
        // 본문(Hello world) 뒤에 모델명과 편집·분기 단추가 온다(우하단 배치)
        expect(out.indexOf('Hello world')).toBeLessThan(out.indexOf('lucide-bot'))
        expect(out.indexOf('Hello world')).toBeLessThan(out.indexOf('button-icon-edit'))
        expect(out.indexOf('Hello world')).toBeLessThan(out.indexOf('button-icon-branch'))
    })

    it('rerolls 는 removeMessage 가 아니라 onReroll/unReroll 참조를 부른다', async () => {
        const t = setup()
        const out = (await Chat({
            ...baseProps,
            rerollIcon: true,
            onReroll: { name: 'test#onReroll' },
            onRegenerate: { name: 'test#onRegenerate' },
            unReroll: { name: 'test#unReroll' },
        }, t.ctx)).html
        expect(out).toContain('data-act="test#onReroll"')
        expect(out).toContain('data-act="test#onRegenerate"')
        expect(out).toContain('data-act="test#unReroll"')
        const regenBtn = out.match(/<button[^>]*button-icon-regenerate[^>]*>/)?.[0] ?? ''
        expect(regenBtn).toContain('test#onRegenerate')
        const rerollBtn = out.match(/<button[^>]*button-icon-reroll[^>]*>/)?.[0] ?? ''
        expect(rerollBtn).toContain('test#onReroll')
        expect(rerollBtn).not.toContain('removeMessage')
    })

    it('스와이프가 꺼져 있으면 화살표 없이 재생성 단추 하나만 그리고 onRegenerate 를 부른다. onRegenerate 가 없으면 그리지 않는다', async () => {
        const t = setup({ swipe: false })
        const props = { ...baseProps, rerollIcon: true, onReroll: { name: 'test#onReroll' }, unReroll: { name: 'test#unReroll' } }
        const out = (await Chat({ ...props, onRegenerate: { name: 'test#onRegenerate' } }, t.ctx)).html
        const rerollBtn = out.match(/<button[^>]*button-icon-reroll[^>]*>/)?.[0] ?? ''
        expect(rerollBtn).toContain('data-act="test#onRegenerate"')
        expect(out).not.toContain('button-icon-unreroll')
        expect(out).not.toContain('button-icon-regenerate')
        expect(out).not.toContain('test#onReroll')
        expect(out).not.toContain('test#unReroll')

        const none = (await Chat(props, t.ctx)).html
        expect(none).not.toContain('button-icon-reroll')
        expect(none).not.toContain('test#onReroll')
    })

    it('놀이터 캐릭터의 senderIcon 은 rounded 일 때 rounded-md 와 rounded-full 을 모두 단다', async () => {
        const t = setup({ roundIcons: true })
        t.db.characters[0].chaId = '§playground'
        const out = (await Chat(baseProps, t.ctx)).html
        expect(out).toContain('rounded-md')
        expect(out).toContain('rounded-full')
    })

    it('부분 고치기가 켜져 있으면 PartialEditController 를 잇는다', async () => {
        const t = setup({ enableBlockPartialEdit: true })
        partialEditViewState(t.session.local, 0).blockButton.set({
            html: '<p>x</p>', innerHTML: 'x', visible: true, active: true,
            rect: { left: 0, top: 0, right: 10, bottom: 10, width: 10, height: 10 },
        })
        const out = (await Chat(baseProps, t.ctx)).html
        expect(out).toContain('partial-edit-btn-edit')
        expect(out).toContain('partial-edit-btn-delete')
    })
})

describe('Chats', () => {
    it('메시지 목록을 flex flex-col-reverse 로 그린다', async () => {
        const t = setup()
        const messages = [
            { role: 'user', data: 'msg1', chatId: 'c1' },
            { role: 'char', data: 'msg2', chatId: 'c2' },
        ]
        const out = (await Chats({
            messages: messages as never,
            currentCharacter: t.char,
            onReroll: { name: 'test#reroll' },
            unReroll: { name: 'test#unReroll' },
            currentUsername: 'User',
            userIcon: '',
            loadPages: 10,
        }, t.ctx)).html
        expect(out).toContain('flex-col-reverse')
        expect(out).toContain('msg1')
        expect(out).toContain('msg2')
    })

    it('메시지마다 data-item 을 단다', async () => {
        const t = setup()
        const messages = [
            { role: 'user', data: 'msg1', chatId: 'c1' },
            { role: 'char', data: 'msg2', chatId: 'c2' },
        ]
        const out = (await Chats({
            messages: messages as never,
            currentCharacter: t.char,
            onReroll: { name: 'test#reroll' },
            unReroll: { name: 'test#unReroll' },
            currentUsername: 'User',
            userIcon: '',
            loadPages: 10,
        }, t.ctx)).html
        expect(out).toContain('data-item="0"')
        expect(out).toContain('data-item="1"')
    })

    it('loadPages 만큼만 그린다', async () => {
        const t = setup()
        const messages = Array.from({ length: 5 }, (_, i) => ({ role: 'char', data: `msg${i}`, chatId: `c${i}` }))
        const out = (await Chats({
            messages: messages as never,
            currentCharacter: t.char,
            onReroll: { name: 'test#reroll' },
            unReroll: { name: 'test#unReroll' },
            currentUsername: 'User',
            userIcon: '',
            loadPages: 2,
        }, t.ctx)).html
        expect(out).toContain('msg4')
        expect(out).toContain('msg3')
        expect(out).not.toContain('msg0')
    })
})
