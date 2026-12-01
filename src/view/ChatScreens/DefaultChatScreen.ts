// 원본: reference/src/lib/ChatScreens/DefaultChatScreen.svelte
import { DEFAULT_CHAT_ACTION as A, DEFAULT_CHAT_SCREEN } from '../../app/actions/ChatScreens/DefaultChatScreenActions'
import { defaultChatScreenState } from '../../app/chat'
import { getActiveOnboarding } from '../../domain/onboardingModel'
import { act, acts, classAttr, dep, each, EMPTY, icon, scopeClass, when } from '../core'
import type { Component, Html, ViewContext } from '../core'
import { PluginDefinedIcon } from '../Others/PluginDefinedIcon'
import { PlaygroundMenu } from '../Playground/PlaygroundMenu'
import { MainMenu } from '../UI/MainMenu'
import { Chat } from './Chat'
import { Chats } from './Chats'
import { renderChatInput } from './DefaultChat/input'
import { renderChatMenu } from './DefaultChat/menu'
import { renderChatMessages } from './DefaultChat/messages'
import type { DefaultChatScreenProps } from './DefaultChat/types'
import { createScopedHtml } from './DefaultChat/scope'

const html = createScopedHtml(scopeClass(DEFAULT_CHAT_SCREEN))

// 원본: DefaultChatScreen.svelte:836 (<Chats>), 846 (<Chat>), 973·1092 (<PluginDefinedIcon ico={menu}/>).
// 기본값은 실제 화면 함수다. 시험은 props 로 대역을 끼울 수 있다.
const defaultChats: NonNullable<DefaultChatScreenProps['chats']> = Chats
// 원본 Chat 의 img 는 string|Promise<string> 이고 FirstMessageChatProps.img 는 string|null 이라 null 을 undefined 로 맞춘다.
const defaultFirstMessage: NonNullable<DefaultChatScreenProps['firstMessageChat']> = async (props, ctx) => Chat({ ...props, img: props.img ?? undefined }, ctx)
const defaultPluginIcon: NonNullable<DefaultChatScreenProps['pluginIcon']> = async (menu, ctx) => PluginDefinedIcon({ ico: menu }, ctx)

function newMessageButtons(ctx: ViewContext): Html {
    const state = defaultChatScreenState(ctx.local, ctx.getDatabase()!)
    if (!state.showNewMessageButton.get()) return EMPTY
    const style = ctx.getDatabase()!.newMessageButtonStyle
    const text = html`<span>${ctx.language.newMessage}</span>`
    const click = act({ name: A.scrollToBottom })
    return html`${when(style === 'bottom-center' || !style, () => html`<button class="absolute bottom-16 left-1/2 -translate-x-1/2 bg-blue-500 text-white px-4 py-2 rounded-full shadow-lg z-50 flex items-center gap-2 hover:bg-blue-600 transition-colors"${click}>${icon('ArrowDown', { size: 16 })}${text}</button>`)}${
        when(style === 'bottom-right', () => html`<button class="absolute bottom-20 right-4 bg-blue-500 text-white px-4 py-2 rounded-full shadow-lg z-50 flex items-center gap-2 hover:bg-blue-600 transition-colors"${click}>${icon('ArrowDown', { size: 16 })}${text}</button>`)
    }${
        when(style === 'bottom-left', () => html`<button class="absolute bottom-20 left-4 bg-blue-500 text-white px-4 py-2 rounded-full shadow-lg z-50 flex items-center gap-2 hover:bg-blue-600 transition-colors"${click}>${icon('ArrowDown', { size: 16 })}${text}</button>`)
    }${
        when(style === 'floating-circle', () => html`<button class="absolute bottom-36 right-4 bg-blue-500 text-white px-4 py-2 rounded-full shadow-lg z-50 flex items-center justify-center hover:bg-blue-600 transition-colors"${click} title="4. 원형 (우하단)">${icon('ArrowDown', { size: 20 })}</button>`)
    }${
        when(style === 'right-center', () => html`<button class="absolute top-1/2 right-2 -translate-y-1/2 bg-blue-500 text-white px-2 py-3 rounded-l-lg shadow-lg z-50 flex flex-col items-center gap-1 hover:bg-blue-600 transition-colors"${click}>${icon('ArrowDown', { size: 14 })}<span class="text-xs writing-mode-vertical">${ctx.language.newMessage}</span></button>`)
    }${
        when(style === 'top-bar', () => html`<button class="absolute top-2 left-1/2 -translate-x-1/2 bg-blue-500 text-white px-6 py-1.5 rounded-full shadow-lg z-50 flex items-center gap-2 hover:bg-blue-600 transition-colors text-sm"${click}>${icon('ArrowDown', { size: 14 })}${text}</button>`)
    }`
}

export const DefaultChatScreen: Component<DefaultChatScreenProps> = async (props, ctx) => {
    const parts: DefaultChatScreenProps = {
        ...props,
        chats: props.chats ?? defaultChats,
        firstMessageChat: props.firstMessageChat ?? defaultFirstMessage,
        pluginIcon: props.pluginIcon ?? defaultPluginIcon,
        playgroundMenu: props.playgroundMenu ?? PlaygroundMenu,
    }
    return ctx.region(DEFAULT_CHAT_SCREEN, [
        dep.local(DEFAULT_CHAT_SCREEN), dep.db,
        dep.session('selectedCharID'), dep.session('doingChat'), dep.session('chatProcessStage'),
        dep.session('PlaygroundStore'), dep.session('ScrollToMessageStore'), dep.session('chatFoldedStateMessageIndex'),
        dep.shared('additionalChatMenu'), dep.shared('additionalFloatingActionButtons'), dep.shared('chatPanelStore'),
    ], async (c) => {
        const db = c.getDatabase()!
        const selected = c.stores.selectedCharID.get()
        const currentCharacter = db.characters[selected]
        const state = defaultChatScreenState(c.local, db)
        let main: Html
        if (selected < 0) {
            main = c.stores.PlaygroundStore.get() === 0 ? await MainMenu({}, c) : await parts.playgroundMenu!({}, c)
        }
        else {
            const scrollEvents = acts(
                { name: A.onChatScrolled, event: 'scroll', measure: ['self'] },
                { name: A.afterMessagesChanged, event: 'elresize' },
            )
            const input = await renderChatInput(c, currentCharacter)
            const messages = await renderChatMessages(c, currentCharacter, parts)
            const menu = await renderChatMenu(c, currentCharacter, parts)
            main = html`<div class="h-full w-full flex flex-col-reverse overflow-y-auto relative default-chat-screen"${scrollEvents}>${input}${messages}${menu}</div>`
        }

        const root = html`<div class="w-full h-full relative"${act({ name: A.closeMenu })}${c.getDatabase() && props.customStyle ? html` style="${props.customStyle}"` : ''}>${newMessageButtons(c)}${
            when(state.isScrollingToMessage.get(), () => html`<div class="absolute inset-0 z-50 flex items-center justify-center bg-black/50 text-white text-xl font-bold backdrop-blur-sm">Loading...</div>`)
        }${main}</div>`

        const activeOnboarding = getActiveOnboarding(currentCharacter)
        let floating: Html = EMPTY
        if (c.stores.additionalFloatingActionButtons.length > 0 || activeOnboarding?.floatingButton) {
            const buttons = await Promise.all(c.stores.additionalFloatingActionButtons.map(async (button, index) => ({ button, index, ico: await parts.pluginIcon!(button, c) })))
            floating = html`<div class="fixed top-4 right-4 flex flex-col gap-3 z-50">${
                when(activeOnboarding?.floatingButton, () => html`<button class="bg-blue-500 text-white px-4 py-2 rounded-full shadow-lg flex items-center gap-2 hover:bg-blue-600 transition-colors" title="${c.language.onboarding}" aria-label="${c.language.onboarding}"${act({ name: A.openOnboarding, args: { closeMenu: false } })}>${icon('CompassIcon', { size: 20 })}</button>`)
            }${each(buttons, ({ index, ico }) => html`<button class="bg-blue-500 text-white px-4 py-2 rounded-full shadow-lg flex items-center gap-2 hover:bg-blue-600 transition-colors"${act({ name: A.pluginFloating, args: { index } })}>${ico}</button>`)}</div>`
        }
        return html`${root}${floating}`
    })
}

export type { DefaultChatScreenProps } from './DefaultChat/types'
