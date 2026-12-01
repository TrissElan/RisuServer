// 원본: reference/src/lib/ChatScreens/Chats.svelte
// 메시지 목록. 메시지 하나가 영역 하나가 되게 해서, 스트리밍으로 마지막 메시지의 글이 바뀔 때 그 메시지만 다시 그려 보낸다.
// 영역의 다시 그리기 조건: 메시지 내용은 dep.db(DBState)에 걸고, 목록 전체(더 불러오기 범위)는 dep.session('chatFoldedStateMessageIndex') 등에 걸었다.
// dep.db 를 메시지마다 두어도, regionSync 의 기준 비교가 바뀐 내용만 보내므로 200개 중 마지막 메시지 글만 바뀌면 그 메시지 영역만 간다.
import type { character, groupChat } from '../../domain/character'
import type { Message } from '../../domain/chat'
import { computeChatsWindow } from '../../app/chat'
import { createSimpleCharacter } from '../../domain/createSimpleCharacter'
import { dep, each, html, item, regionId } from '../core'
import type { Component, Html, ViewContext, ActRef } from '../core'
import { Chat } from './Chat'
import type { ChatComponentProps } from './Chat'

export interface ChatsProps {
    messages: Message[]
    currentCharacter: character | groupChat
    onReroll: ActRef
    onRegenerate?: ActRef
    unReroll: ActRef
    currentUsername: string
    userIcon: string | undefined
    loadPages: number
    userIconPortrait?: boolean
    hasNewUnreadMessage?: ActRef
    // 메시지 하나를 그리는 자식(원본 Chats.svelte 의 mount(Chat)). 없으면 Chat.
    chat?: Component<ChatComponentProps>
}

export const Chats = async (props: ChatsProps, ctx: ViewContext): Promise<Html> => {
    const db = ctx.getDatabase()!
    const selected = ctx.stores.selectedCharID.get()
    const char = db.characters[selected]
    const chat = char?.chats?.[char.chatPage]
    const messages = props.messages
    const loadPages = props.loadPages
    const foldedIndex = ctx.stores.chatFoldedStateMessageIndex.index

    // 원본: Chats.svelte:75-89 (loadStart, loadEnd)
    const win = computeChatsWindow(db, chat, messages.length, loadPages, foldedIndex)
    const { loadStart, loadEnd, performanceMode, activeStreamingIndex } = win

    const charImage = (await ctx.services.getCharImage(props.currentCharacter.image ?? '', 'css')) ?? undefined
    const userImage = (await ctx.services.getCharImage(props.userIcon ?? '', 'css')) ?? undefined
    const simpleChar = createSimpleCharacter(props.currentCharacter)

    const items: { id: number, html: Html }[] = []
    // 원본: Chats.svelte:93-149 (for 루프). 아래에서 위로(최신 메시지가 위).
    for (let i = loadStart; i >= loadEnd; i--) {
        if (i < 0) break
        const message = messages[i]
        const messageLargePortrait = message.role === 'user'
            ? (props.userIconPortrait ?? false)
            : ((props.currentCharacter as character).largePortrait ?? false)
        const reloadPointer = ctx.stores.ReloadChatPointer.get()?.[i] ?? 0
        const activeStreamingMessage = i === activeStreamingIndex && message.role === 'char'

        const chatProps: ChatComponentProps = {
            message: message.data,
            isLastMemory: false,
            idx: i,
            totalLength: messages.length,
            img: message.role === 'user' ? userImage : charImage,
            onReroll: props.onReroll,
            onRegenerate: props.onRegenerate,
            unReroll: props.unReroll,
            rerollIcon: 'dynamic',
            character: simpleChar,
            largePortrait: messageLargePortrait,
            messageGenerationInfo: message.generationInfo ?? null,
            role: message.role,
            name: message.role === 'user' ? props.currentUsername : props.currentCharacter.name,
            isComment: message.isComment ?? false,
            disabled: message.disabled ?? false,
            isOptimizedStreamingMessage: activeStreamingMessage,
            streamingOptimizationMode: performanceMode,
            rawStreamingText: message.data,
        }

        // 메시지 하나가 영역 하나. 영역 id 는 메시지 번호로 만든다.
        // dep.db 를 걸어 메시지 내용이 바뀌면 다시 그린다. 기준 비교가 바뀐 내용만 보낸다.
        const msgRegionId = regionId('lib/ChatScreens/Chat.svelte', i)
        const msgHtml = await ctx.region(msgRegionId, [
            dep.db,
            dep.session('ReloadChatPointer'),
            dep.local('lib/ChatScreens/Chat.svelte'),
        ], async () => {
            return await (props.chat ?? Chat)(chatProps, ctx)
        })

        items.push({ id: i, html: msgHtml })
    }

    // 원본: Chats.svelte:106-108 (메시지마다 div.chat-message-container 로 감싼다. styles.css:509-515 의 .dyna-icon 규칙이 이것에 걸린다)
    // 원본: Chats.svelte:231 (<div class="flex flex-col-reverse" bind:this={chatBody}></div>)
    return html`<div class="flex flex-col-reverse">${each(items, (entry) => html`<div class="chat-message-container"${item(entry.id)}>${entry.html}</div>`)}</div>`
}
