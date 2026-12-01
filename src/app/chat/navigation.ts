// 채팅 화면의 이동과 불러오기 범위: 채팅 바꾸기, 접기(fold), 스크롤로 더 불러오기, 메시지로 스크롤하기, 새 메시지 알림.
// 원본: reference/src/ts/globalApi.svelte.ts:2549-2650 (chatFoldedState, foldChatToMessage, changeChatTo, createChatCopyName),
//       reference/src/lib/ChatScreens/DefaultChatScreen.svelte:63-136,573-586,825-834, reference/src/lib/ChatScreens/Chats.svelte:65-227
import { getAdditionalChatLoadPages } from '../../domain/chatLoadPages'
import type { Chat, Message, StreamingDisplayOptimizationMode } from '../../domain/chat'
import type { ChatCtx } from './context'

// 원본: reference/src/ts/globalApi.svelte.ts:2639-2650
export function createChatCopyName(ctx: ChatCtx, originalName: string, type: 'Copy' | 'Branch'): string {
    const name = originalName.replaceAll(/\(((Copy|Branch)( \d+)?)\)$/g, '').trim()
    let copyIndex = 1
    let newName = `${name} (${type})`
    const char = ctx.char()
    while (char.chats.find((v) => v.name === newName)) {
        copyIndex++
        newName = `${name} (${type} ${copyIndex})`
    }
    return newName
}

// 원본: reference/src/ts/globalApi.svelte.ts:2618-2637
export function changeChatTo(ctx: ChatCtx, idOrIndex: string | number): void {
    let index = -1
    if (typeof idOrIndex === 'number') {
        index = idOrIndex
    }

    if (typeof idOrIndex === 'string') {
        index = ctx.char().chats.findIndex((v) => v.id === idOrIndex)
    }

    if (index === -1) {
        return
    }

    ctx.char().chatPage = index
    ctx.deps.session.stores.ReloadGUIPointer.set(ctx.deps.random.random())
    ctx.deps.notifyDatabaseChanged()
    ctx.deps.markDatabaseChanged()
    syncChatFoldedState(ctx)
}

// 원본: reference/src/ts/globalApi.svelte.ts:2598-2616
export function foldChatToMessage(ctx: ChatCtx, targetMessageIdOrIndex: string | number): void {
    let targetMessageId = ''
    if (typeof targetMessageIdOrIndex === 'number') {
        const chat = ctx.chat()
        const message = chat.message[targetMessageIdOrIndex]
        targetMessageId = message.chatId as string
    }
    else {
        targetMessageId = targetMessageIdOrIndex
    }
    const char = ctx.char()
    const chat = char.chats[char.chatPage]
    ctx.deps.session.stores.chatFoldedState.data = {
        targetCharacterId: char.chaId,
        targetChatId: chat.id as string,
        targetMessageId,
    }
    syncChatFoldedState(ctx)
}

// 원본: reference/src/ts/globalApi.svelte.ts:2564-2596 (최상위 $effect.root 의 두 효과)
// 값을 쓴 뒤와 채팅·캐릭터를 바꾼 뒤에 부른다. 접은 채팅이 지금 캐릭터·채팅의 것이 아니면 풀고, 접은 메시지의 번호를 chatFoldedStateMessageIndex 에 적는다.
export function syncChatFoldedState(ctx: ChatCtx): void {
    const stores = ctx.deps.session.stores
    const folded = stores.chatFoldedState
    if (folded.data) {
        const char = ctx.deps.getDb().characters[ctx.selectedCharID()]
        const chat = char?.chats[char.chatPage]
        if (folded.data.targetCharacterId !== char?.chaId) {
            folded.data = null
        }
        else if (folded.data.targetChatId !== chat?.id) {
            folded.data = null
        }
    }
    if (folded.data === null) {
        stores.chatFoldedStateMessageIndex.index = -1
        return
    }
    const messageIndex = ctx.chat().message.findIndex((v) => folded.data?.targetMessageId === v.chatId)
    if (messageIndex === -1) {
        ctx.deps.logger.warn('Target message for folding id' + folded.data?.targetMessageId + ' not found')
        stores.chatFoldedStateMessageIndex.index = -1
        return
    }
    stores.chatFoldedStateMessageIndex.index = messageIndex
}

// 원본: Chat.svelte:515-526 (이 채팅이 갈라져 나온 곳으로 가기). 표시 글 '{{specialcomment::branchedfrom::<채팅 id>::<이름>::<메시지 id>::}}' 를 '::' 로 나눈 parts.
export function goToBranchSource(ctx: ChatCtx, parts: string[]): void {
    changeChatTo(ctx, parts[2] ?? '')
    foldChatToMessage(ctx, parts[4])
}

// 원본: DefaultChatScreen.svelte:825-834 (접힌 채팅의 "더 불러오기" 단추)
export function loadFoldedMessages(ctx: ChatCtx): void {
    const st = ctx.screen()
    const stores = ctx.deps.session.stores
    st.loadPages.set(st.loadPages.get() + stores.chatFoldedStateMessageIndex.index + 1)
    stores.chatFoldedState.data = null
    syncChatFoldedState(ctx)
}

// 원본: DefaultChatScreen.svelte:573-586 (채팅 화면을 스크롤할 때)
// scrolled 는 브라우저가 잰 (scrollHeight - clientHeight + scrollTop). isAtBottom 은 브라우저가 잰 값이다(마지막 메시지 요소가 보이는 영역의 바닥 + 100 안인지).
export function onChatScrolled(ctx: ChatCtx, measure: { scrolled: number, isAtBottom: boolean }): void {
    const st = ctx.screen()
    if (measure.scrolled < 100 && ctx.messages().length > st.loadPages.get()) {
        st.loadPages.set(st.loadPages.get() + getAdditionalChatLoadPages(ctx.deps.getDb()))
    }
    if (measure.isAtBottom) {
        st.showNewMessageButton.set(false)
    }
}

// 원본: DefaultChatScreen.svelte:74-136 중 서버가 하는 일. 메시지 index 까지 불러온 쪽수를 늘린다(원본 76-84).
// 늘렸으면 true 를 돌려준다. 이어서 브라우저가 그 메시지 요소를 찾아 스크롤하고 강조한다(원본 86-132: client/ 의 일). 끝나면 finishScrollToMessage 를 부른다.
export function beginScrollToMessage(ctx: ChatCtx, index: number): { loadPages: number, neededLoadPages: number, raised: boolean } {
    const st = ctx.screen()
    st.isScrollingToMessage.set(true)
    const totalMessages = ctx.messages().length
    const neededLoadPages = totalMessages - index + 5
    let raised = false
    if (st.loadPages.get() < neededLoadPages) {
        st.loadPages.set(neededLoadPages)
        raised = true
    }
    return { loadPages: st.loadPages.get(), neededLoadPages, raised }
}

// 원본: DefaultChatScreen.svelte:133-135 (finally)
export function finishScrollToMessage(ctx: ChatCtx): void {
    ctx.screen().isScrollingToMessage.set(false)
}

// 원본: DefaultChatScreen.svelte:66-72 ($effect: ScrollToMessageStore.value 가 -1 이 아니면 -1 로 되돌리고 그 메시지로 간다)
// 가야 할 번호를 돌려준다(없으면 null).
export function takeScrollToMessage(ctx: ChatCtx): number | null {
    const store = ctx.deps.session.stores.ScrollToMessageStore
    if (store.value !== -1) {
        const index = store.value
        store.value = -1
        return index
    }
    return null
}

// 원본: Chats.svelte:70-95 (이번에 그릴 메시지 번호의 범위)
export interface ChatsWindow {
    // 그릴 첫 번호(가장 늦은 메시지). 번호가 줄어드는 쪽으로 그린다.
    loadStart: number
    // 그릴 끝 번호(포함)
    loadEnd: number
    // 스트리밍 화면 최적화 방식
    performanceMode: StreamingDisplayOptimizationMode
    // 스트리밍 중인 메시지의 번호(없으면 -1)
    activeStreamingIndex: number
}

export function computeChatsWindow(
    db: { streamingDisplayOptimizationMode?: StreamingDisplayOptimizationMode },
    chat: Pick<Chat, 'isStreaming' | 'activeStreamingDisplayOptimizationMode'> | undefined,
    messagesLength: number,
    loadPages: number,
    foldedIndex: number,
): ChatsWindow {
    let loadStart = messagesLength - 1
    let loadEnd = messagesLength - loadPages
    const configuredPerformanceMode = db.streamingDisplayOptimizationMode ?? 'off'
    const performanceMode = chat?.isStreaming
        ? chat.activeStreamingDisplayOptimizationMode ?? configuredPerformanceMode
        : configuredPerformanceMode
    const activeStreamingIndex = performanceMode !== 'off' && chat?.isStreaming
        ? messagesLength - 1
        : -1

    if (foldedIndex !== -1) {
        loadStart = foldedIndex
        loadEnd = Math.max(0, foldedIndex - loadPages)
    }
    return { loadStart, loadEnd, performanceMode, activeStreamingIndex }
}

// 원본: Chats.svelte:200-227 ($effect: 메시지가 바뀐 뒤 새 메시지 알림과 자동 스크롤을 정한다)
// wasAtBottom 은 그리기 전에 브라우저가 잰 값이다. 'scroll' 이면 브라우저가 700ms 뒤 맨 아래로 간다(원본 setTimeout 700).
export function afterMessagesChanged(ctx: ChatCtx, wasAtBottom: boolean): 'scroll' | 'unread' | 'none' {
    const { deps, rt } = ctx
    const st = ctx.screen()
    const messages: Message[] = ctx.messages()
    const char = deps.getDb().characters[ctx.selectedCharID()]
    const currentChatRoomId = ctx.selectedCharID() < 0 ? null : (char?.chats?.[char.chatPage]?.id ?? null)
    const isSameChat = currentChatRoomId === rt.chatsPreviousChatRoomId

    let result: 'scroll' | 'unread' | 'none' = 'none'
    // 원본: 같은 채팅이고 메시지가 늘었을 때만 자동 스크롤을 따진다
    if (isSameChat && messages.length > rt.chatsPreviousLength) {
        const lastMsg = messages[messages.length - 1]
        if (lastMsg && lastMsg.role === 'char' && deps.getDb().autoScrollToNewMessage) {
            if (wasAtBottom || deps.getDb().alwaysScrollToNewMessage) {
                result = 'scroll'
                st.showNewMessageButton.set(false)
            } else {
                st.showNewMessageButton.set(true)
                result = 'unread'
            }
        }
    }
    rt.chatsPreviousLength = messages.length
    rt.chatsPreviousChatRoomId = currentChatRoomId
    return result
}

// 원본: Chats.svelte:188-195 (scrollToLatestMessage: 새 메시지 단추를 눌렀을 때 새 메시지 알림을 끈다. 스크롤은 브라우저 일)
export function clearNewMessageButton(ctx: ChatCtx): void {
    ctx.screen().showNewMessageButton.set(false)
}
