import { describe, expect, it } from 'vitest'
import { defaultChatScreenState } from '../../app/chat'
import { testChar } from '../../app/chat/chat.testkit'
import { chatScreenState } from '../../app/actions/ChatScreens/ChatScreenActions'
import type { character, groupChat } from '../../domain/character'
import type { Database } from '../../domain/database'
import { normalizeDatabase } from '../../domain/normalize'
import { createPresetTemplate } from '../../domain/preset'
import { html } from '../core'
import type { Html } from '../core'
import { createTestView } from '../core/view.testkit'
import type { PluginDefinedIconServiceExtension } from '../Others/PluginDefinedIcon'
import { BackgroundDom } from './BackgroundDom'
import { ChatScreen } from './ChatScreen'
import type { ChatBodyServiceExtension } from './ChatBody'
import { DefaultChatScreen } from './DefaultChatScreen'
import type { DefaultChatScreenProps } from './DefaultChatScreen'
import { chatScreenServices } from './DefaultChat/services'
import { Suggestion } from './Suggestion'
import { TransitionImage } from './TransitionImage'

function stub(name: string): () => Promise<Html> {
    return async () => html`<i data-parity-stub="${name}">[${name}]</i>`
}
function parts(): DefaultChatScreenProps {
    return { chats: stub('Chats'), firstMessageChat: stub('Chat'), pluginIcon: stub('PluginDefinedIcon') }
}
function setup(char: character | groupChat = testChar(), db: Record<string, unknown> = {}) {
    const normalized = normalizeDatabase({ characters: [char], useAutoSuggestions: false, ...db } as unknown as Database, createPresetTemplate())
    const t = createTestView({
        db: normalized,
        services: {
            getCharImage: async (loc) => loc,
            getFileSrc: async (loc) => `/file/${loc}`,
            parseMarkdown: async (data) => `<p>${data}</p>`,
        },
    })
    // 실제 ChatBody·PluginDefinedIcon 기본값이 쓰는 서비스(원본 함수 자리)를 채운다.
    const slots = t.ctx.services as typeof t.ctx.services & Partial<ChatBodyServiceExtension> & Partial<PluginDefinedIconServiceExtension>
    slots.risuChatParser = (text) => text
    slots.postTranslationParse = async (data) => data
    slots.trimMarkdown = (data) => data
    slots.addMetadataToElement = (data) => data
    slots.translateHTML = async (h) => h
    slots.getModuleAssets = () => []
    slots.sanitize = (html) => html
    t.session.stores.selectedCharID.set(0)
    return { ...t, char }
}

describe('DefaultChatScreen', () => {
    it('빈 채팅은 첫 메시지와 보내기 단추를 그리고 보내기는 detach 이다', async () => {
        const t = setup()
        const out = (await DefaultChatScreen(parts(), t.ctx)).html
        expect(out).toContain('data-parity-stub="Chats"')
        expect(out).toContain('data-parity-stub="Chat"')
        expect(out).toContain('button-icon-send')
        expect(out).toContain('data-detach')
        expect(out).toContain('data-act-input="lib/ChatScreens/DefaultChatScreen.svelte#setMessageInput"')
        expect(out).toContain('data-fields-keydown="key,ctrlKey,shiftKey,isComposing"')
        expect(out).toContain('data-act-drop="lib/ChatScreens/DefaultChatScreen.svelte#postPastedFile"')
        expect(out).toContain('data-measure-scroll="self"')
        expect(out).not.toContain('aria-labelledby="cancel"')
    })

    it('보내는 중에는 단계와 자동 모드 표시가 있는 멈추기 단추를 그린다', async () => {
        const t = setup()
        t.session.stores.doingChat.set(true)
        t.session.stores.chatProcessStage.set(2)
        defaultChatScreenState(t.session.local, t.db).autoMode.set(true)
        const out = (await DefaultChatScreen(parts(), t.ctx)).html
        expect(out).toContain('aria-labelledby="cancel"')
        expect(out).toContain('chat-process-stage-2')
        expect(out).toContain('autoload')
        expect(out).not.toContain('button-icon-send')
    })

    it('그룹 채팅의 열린 메뉴에는 자동 모드와 기본 메뉴가 있다', async () => {
        const group = { ...testChar('Group'), type: 'group', characters: [], viewScreen: 'none' } as unknown as groupChat
        const t = setup(group, { showMenuChatList: true, sideMenuRerollButton: true })
        defaultChatScreenState(t.session.local, t.db).openMenu.set(true)
        const out = (await DefaultChatScreen(parts(), t.ctx)).html
        expect(out).toContain('Auto Mode')
        expect(out).toContain('Continue Response')
        expect(out).toContain('Chat List')
        expect(out).toContain('Modules')
        expect(out).toContain('Regenerate')
    })

    it('여러 메시지와 첨부 파일을 그린다', async () => {
        const t = setup(testChar('Alice', [{ role: 'user', data: 'one' }, { role: 'char', data: 'two' }]))
        defaultChatScreenState(t.session.local, t.db).fileInput.set(['inlay-id'])
        chatScreenServices(t.ctx).getInlayAsset = async () => ({ name: 'inlay-id', ext: 'png', type: 'image', data: 'data:image/png;base64,AA' })
        const out = (await DefaultChatScreen(parts(), t.ctx)).html
        expect(out).toContain('data:image/png;base64,AA')
        expect(out).toContain('#removeFileInput')
        expect(out).toContain('data-parity-stub="Chats"')
    })
})

describe('기본값 배선(notMoved 대체)', () => {
    it('DefaultChatScreen 기본값은 실제 Chats·Chat·PluginDefinedIcon 을 그린다', async () => {
        const t = setup()
        t.session.stores.additionalFloatingActionButtons.push({ name: 'P', icon: '<b>P</b>', iconType: 'html', callback: () => {}, id: 'p1' })
        const out = (await DefaultChatScreen({}, t.ctx)).html
        // 실제 Chats: 메시지 목록 컨테이너
        expect(out).toContain('flex flex-col-reverse')
        // 실제 Chat: 메시지 하나(첫 메시지)
        expect(out).toContain('risu-chat')
        // 실제 PluginDefinedIcon: 정화를 거친 html 아이콘
        expect(out).toContain('<b>P</b>')
    })

    it('ChatScreen 기본값은 openChatList 일 때 실제 ChatList 를 그린다', async () => {
        const t = setup()
        chatScreenState(t.session.local).openChatList.set(true)
        const out = (await ChatScreen({}, t.ctx)).html
        expect(out).toContain('Chat List')
        expect(out).toContain('lucide-x')
    })
})

describe('작은 화면', () => {
    it('TransitionImage 는 바뀐 그림의 이전·새 애니메이션 class 를 함께 그린다', async () => {
        const t = setup()
        const first = (await TransitionImage({ classType: 'waifu', src: ['normal', 'a'] }, t.ctx)).html
        expect(first).toContain('src="a"')
        expect(first).not.toContain('old-image')
        const second = (await TransitionImage({ classType: 'waifu', src: ['normal', 'b'] }, t.ctx)).html
        expect(second).toContain('old-image')
        expect(second).toContain('new-image')
        expect(second).toContain('src="a"')
        expect(second).toContain('src="b"')
    })

    it('Suggestion 은 저장된 제안을 보이고 화면 스스로 진행 요청을 시작하지 않는다', async () => {
        const char = testChar()
        char.chats[0].suggestMessages = ['next']
        const t = setup(char)
        const out = (await Suggestion({}, t.ctx)).html
        expect(out).toContain('<p>next</p>')
        expect(out).toContain('#useSuggestion')
        expect(out).toContain('#copySuggestion')
        expect(out).not.toContain('Creating')
        expect(defaultChatScreenState(t.session.local, t.db).messageInput.get()).toBe('')
    })

    it('Suggestion 은 캐릭터가 바뀌면 이전 제안을 보이지 않는다', async () => {
        const first = testChar('First')
        first.chats[0].suggestMessages = ['first']
        const second = testChar('Second')
        second.chats[0].suggestMessages = ['second']
        const t = setup(first)
        t.db.characters.push(second)
        expect((await Suggestion({}, t.ctx)).html).toContain('<p>first</p>')
        t.session.stores.selectedCharID.set(1)
        const out = (await Suggestion({}, t.ctx)).html
        expect(out).toContain('<p>second</p>')
        expect(out).not.toContain('<p>first</p>')
    })

    it('BackgroundDom 은 CBS 와 back 마크다운을 거친다', async () => {
        const char = testChar()
        char.backgroundHTML = '<b>background</b>'
        const t = setup(char)
        let mode = ''
        chatScreenServices(t.ctx).risuChatParser = (data) => data.replace('background', 'parsed')
        chatScreenServices(t.ctx).parseMarkdown = async (data, _char?, receivedMode?) => {
            mode = String(receivedMode)
            return `<p>${data}</p>`
        }
        const out = (await BackgroundDom({}, t.ctx)).html
        expect(out).toContain('<p><b>parsed</b>')
        expect(mode).toBe('back')
    })

    it('waifuMobile 은 감정 그림과 3분의 1 채팅 영역을 그린다', async () => {
        const char = testChar()
        char.viewScreen = 'emotion'
        char.emotionImages = [['neutral', 'assets/neutral.png']]
        const t = setup(char, { theme: 'waifuMobile', waifuWidth: 100, waifuWidth2: 100 })
        const out = (await ChatScreen({ defaultChatParts: parts() }, t.ctx)).html
        expect(out).toContain('per33')
        expect(out).toContain('img-mobile')
        expect(out).toContain('src="assets/neutral.png"')
    })
})
