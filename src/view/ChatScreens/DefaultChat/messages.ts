import { CREATOR_QUOTE_ACTION } from '../../../app/actions/ChatScreens/CreatorQuoteActions'
import { DEFAULT_CHAT_ACTION as A } from '../../../app/actions/ChatScreens/DefaultChatScreenActions'
import { defaultChatScreenState } from '../../../app/chat'
import type { character, groupChat } from '../../../domain/character'
import { createSimpleCharacter } from '../../../domain/createSimpleCharacter'
import { coldStorageHeader } from '../../../engine/coldstorage/data'
import { act, EMPTY, scopeClass, when } from '../../core'
import type { Html, ViewContext } from '../../core'
import { nested } from '../../core/clientElements'
import { Button } from '../../UI/GUI/Button'
import { CreatorQuote } from '../CreatorQuote'
import type { DefaultChatScreenProps } from './types'
import { createScopedHtml } from './scope'

const html = createScopedHtml(scopeClass('lib/ChatScreens/DefaultChatScreen.svelte'))

export async function renderChatMessages(ctx: ViewContext, currentCharacter: character | groupChat, props: DefaultChatScreenProps): Promise<Html> {
    const db = ctx.getDatabase()!
    const state = defaultChatScreenState(ctx.local, db)
    const chat = currentCharacter.chats[currentCharacter.chatPage]
    if (chat.message?.[0]?.data?.startsWith(coldStorageHeader)) {
        return html`<div class="w-full flex justify-center text-textcolor2 italic mb-12"${act({ name: A.preLoadCurrentChat, event: 'visible', detach: true })}>${ctx.language.loadingChatData}</div>`
    }

    let folded: Html = html``
    if (ctx.stores.chatFoldedStateMessageIndex.index !== -1) {
        const button = await Button({ className: 'max-w-xl w-full', onclick: { name: A.loadFoldedMessages }, children: html`${ctx.language.loadMore}` }, ctx)
        folded = nested('button', html`class="w-full flex justify-center max-w-full p-4"`, button)
    }
    const selectedPersona = db.personas[db.selectedPersona]
    let currentUsername = db.username
    let userIconPortrait = selectedPersona?.largePortrait
    let userIcon = selectedPersona?.icon
    if (chat.bindedPersona) {
        const persona = db.personas.find((p) => p.id === chat.bindedPersona)
        if (persona) {
            currentUsername = persona.name
            userIconPortrait = persona.largePortrait
            userIcon = persona.icon
        }
    }
    const chats = await props.chats!({
        messages: chat.message,
        loadPages: state.loadPages.get(),
        onReroll: { name: A.swipeNext },
        onRegenerate: { name: A.regenerate },
        unReroll: { name: A.unReroll },
        currentCharacter,
        currentUsername,
        userIcon,
        userIconPortrait,
        hasNewUnreadMessage: { name: A.setShowNewMessage },
    }, ctx)

    let first: Html = html``
    if (chat.message.length <= state.loadPages.get() && currentCharacter.type !== 'group') {
        const fmIndex = chat.fmIndex ?? -1
        const message = fmIndex === -1 ? currentCharacter.firstMessage : currentCharacter.alternateGreetings[fmIndex]
        const firstChat = await props.firstMessageChat!({
            character: createSimpleCharacter(currentCharacter),
            name: currentCharacter.name,
            message,
            role: 'char',
            img: await ctx.services.getCharImage(currentCharacter.image ?? '', 'css'),
            idx: -1,
            altGreeting: currentCharacter.alternateGreetings.length > 0,
            largePortrait: currentCharacter.largePortrait,
            firstMessage: true,
            onReroll: { name: A.rerollFirstMessage },
            unReroll: { name: A.unRerollFirstMessage },
            isLastMemory: false,
            currentPage: fmIndex + 2,
            totalPages: currentCharacter.alternateGreetings.length + 1,
        }, ctx)
        first = html`${firstChat}${
            when(ctx.services.aiLawApplies() && chat.message.length === 0, () => html`<div class="ml-auto mr-auto mt-4 text-textcolor2 italic max-w-2/3 wrap-break-word text-center">${ctx.language.aiGenerationWarning}</div>`)
        }${
            !currentCharacter.removedQuotes && currentCharacter.creatorNotes.length >= 2
                ? await CreatorQuote({ quote: currentCharacter.creatorNotes, onRemove: { name: CREATOR_QUOTE_ACTION } }, ctx)
                : EMPTY
        }`
    }
    return html`${folded}${chats}${first}`
}
