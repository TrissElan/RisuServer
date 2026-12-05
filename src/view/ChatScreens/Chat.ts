// 원본: reference/src/lib/ChatScreens/Chat.svelte
// 메시지 하나. 이름·그림, 본문(ChatBody), 단추들, 고치는 중의 글칸, 생성 정보, 인레이·첨부 표시.
// ChatBody 는 실제 화면 함수가 기본값이다. 시험에서 바꿔 끼울 수 있게 prop 으로도 받는다.
import { act, acts, html, icon, EMPTY } from '../core'
import type { Component, Html, ViewContext } from '../core'
import { CHAT_ACTION, chatDraftState } from '../../app/actions/ChatScreens/ChatActions'
import { chatBodyState } from '../../app/actions/ChatScreens/ChatBodyActions'
import { chatState } from '../../app/chat'
import { messageOriginOf, sameMessageOrigin } from '../../app/chat/state'
import { extractThoughtsFromMessage } from '../../domain/thoughts'
import { ChatBody } from './ChatBody'
import { renderGenInfo } from './ChatParts/genInfo'
import { renderGuiHtml } from './ChatParts/guiHtml'
import { renderIconButtons } from './ChatParts/iconButtons'
import { renderIllustrationEditModal } from './ChatParts/illustrations'
import { renderSenderIcon } from './ChatParts/senderIcon'
import { renderTextBox } from './ChatParts/textBox'
import type { ChatProps, ChatBodyProps, ChatState } from './ChatParts/types'

export type { ChatProps, ChatBodyProps } from './ChatParts/types'

// ChatBody 기본값: 실제 화면 함수
const defaultChatBody: Component<ChatBodyProps> = ChatBody

export interface ChatComponentProps extends ChatProps {
    chatBody?: Component<ChatBodyProps>
}

export const Chat = async (props: ChatComponentProps, ctx: ViewContext): Promise<Html> => {
    const db = ctx.getDatabase()!
    const idx = props.idx ?? -1
    const isComment = props.isComment ?? false
    const disabled = props.disabled === true || props.disabled === 'allBefore'
    const st = chatState(ctx.local, idx)
    // 편집 상태는 편집을 시작한 메시지에만 보인다. 메시지가 지워지거나 순서가 바뀌어 가리키는 글이 달라졌으면 편집 상태는 없는 것으로 그린다(원본: 컴포넌트가 다시 만들어진다).
    const editLive = sameMessageOrigin(st.editOrigin.get(), messageOriginOf(db, ctx.stores.selectedCharID.get(), idx))

    // 원본: 268 (blankMessage)
    const blankMessage = ((props.message === '{{none}}' || props.message === '{{blank}}' || props.message === '') && idx === -1) || isComment

    // 원본: 269-270 (displayMessage, renderRawStreaming)
    // 생각의 사슬(<Thoughts>/<think>)은 챗 본문에서 완전히 숨기고 뇌 아이콘 창에서만 확인한다.
    const displayMessage = props.isOptimizedStreamingMessage ? (props.rawStreamingText ?? '') : (props.message ?? '')
    const renderRawStreaming = props.isOptimizedStreamingMessage === true && props.streamingOptimizationMode === 'strong'
    const msgDisplay = extractThoughtsFromMessage(displayMessage).stripped

    // 원본: 92-94 (disabled flags)
    const editMode = editLive && st.editMode.get()
    const editTranslationMode = editLive && st.editTranslationMode.get()
    const loadingTranslationEdit = editLive && st.loadingTranslationEdit.get()
    const translationViewControlsDisabled = editMode || editTranslationMode || loadingTranslationEdit
    const originalEditControlDisabled = editTranslationMode || loadingTranslationEdit
    const translationEditControlDisabled = editMode || loadingTranslationEdit

    // 원본: 388-392 (isBookmarked)
    const char = db.characters[ctx.stores.selectedCharID.get()]
    const chat = char?.chats?.[char.chatPage]
    const isBookmarked = chat?.bookmarks?.includes(chat.message[idx]?.chatId as string) ?? false

    const state: ChatState = {
        statusMessage: st.statusMessage.get(),
        translated: st.translated.get(),
        // 원본: 565 (bind:translating). 번역 중 표시는 ChatBody 가 chatState 에 쓴 값을 읽는다.
        translating: chatBodyState(ctx.local, idx).translating.get(),
        editMode,
        editTranslationMode,
        translationViewControlsDisabled,
        originalEditControlDisabled,
        translationEditControlDisabled,
        isBookmarked,
        blankMessage,
        isOptimizedStreamingMessage: props.isOptimizedStreamingMessage === true,
        renderRawStreaming,
        msgDisplay,
    }

    // 원본: 1177-1179 (disabled === true 일 때 위쪽 점선)
    const disabledTop = props.disabled === true
        ? html`<div class="w-full border-t-2 border-dashed border-blue-500"></div>`
        : EMPTY

    // 원본: 1180-1268 (메인 컨테이너)
    const chatId = chat?.message?.[idx]?.chatId ?? ''
    const isLastMemoryStyle = props.isLastMemory
        ? `border-top:${db.memoryLimitThickness}px solid rgba(98, 114, 164, 0.7);`
        : ''

    // 원본: 1184-1185 (onclickcapture={handleButtonTriggerWithin}, onsubmitcapture={handleFormTriggerWithin}).
    // 브라우저 JS(client/actions.js)가 실제 클릭된 [risu-trigger]/[risu-btn] 속성과 form[risu-form] 의 FormData 를 input 으로 실어 보낸다.
    const triggerAttrs = acts(
        { name: CHAT_ACTION.runButtonTrigger, event: 'clickcapture', args: { idx } },
        { name: CHAT_ACTION.runFormTrigger, event: 'submitcapture', args: { idx } },
    )
    const inner = await renderInner(props, ctx, state, { blankMessage, msgDisplay, renderRawStreaming })

    const main = html`<div class="flex max-w-full justify-center risu-chat" data-chat-index="${idx}" data-chat-id="${chatId}" style="${isLastMemoryStyle}"${triggerAttrs}><div class="text-textcolor mt-1 ml-4 mr-4 mb-1 p-2 bg-transparent grow border-t-gray-900 border-opacity/30 border-transparent flexium items-start max-w-full">${inner}</div></div>`

    const disabledBottom = disabled
        ? html`<div class="${props.disabled === true ? 'w-full border-t-2 border-dashed border-blue-500' : 'w-full border-t-2 border-dashed border-amber-500'}"></div>`
        : EMPTY

    const editModal = idx >= 0 ? renderIllustrationEditModal(idx, ctx) : EMPTY

    return html`${disabledTop}${main}${disabledBottom}${editModal}`
}

async function renderInner(props: ChatComponentProps, ctx: ViewContext, state: ChatState, extra: { blankMessage: boolean, msgDisplay: string, renderRawStreaming: boolean }): Promise<Html> {
    const db = ctx.getDatabase()!
    const idx = props.idx ?? -1
    const blankMessage = extra.blankMessage
    // 원본 Chat.svelte:537 의 totalLength 를 본문에 넘긴다(본문의 되돌림 열쇠가 쓴다). textBox 가 만든 본문 인자에는 없어 여기서 더한다.
    const Body: Component<ChatBodyProps> = (bodyProps, bodyCtx) => {
        const withTotal = { ...bodyProps, totalLength: props.totalLength }
        return (props.chatBody ?? defaultChatBody)(withTotal, bodyCtx)
    }

    // 원본: 1187-1214 (mobilechat 테마)
    if (db.theme === 'mobilechat' && !blankMessage) {
        const isUser = props.role === 'user'
        const flexClass = isUser ? 'flex items-start w-full justify-end' : 'flex items-start'
        const bubbleClass = `bg-gray-100 rounded-lg p-3 max-w-[70%] mx-2${isUser ? ' rounded-tr-none' : ' rounded-tl-none'}`
        const senderIcon = renderSenderIcon(props, ctx, { blankMessage }, { rounded: true })
        const time = db.characters?.[ctx.stores.selectedCharID.get()]?.chats?.[db.characters?.[ctx.stores.selectedCharID.get()]?.chatPage]?.message?.[idx]?.time
        const timeHtml = time
            ? html`<span class="text-xs text-textcolor2 mt-1 block">${new Intl.DateTimeFormat(ctx.clientInfo.language, { hour: '2-digit', minute: '2-digit', second: '2-digit', month: '2-digit', day: '2-digit', hour12: false, timeZone: ctx.clientInfo.timeZone }).format(time)}</span>`
            : EMPTY
        return html`<div class="${flexClass}">${isUser ? EMPTY : senderIcon}<div class="${bubbleClass}"><p class="text-gray-800">${await renderTextBox(props, ctx, state, Body)}</p>${timeHtml}</div>${isUser ? senderIcon : EMPTY}</div>`
    }

    // 원본: 1215-1238 (cardboard 테마)
    if (db.theme === 'cardboard' && !blankMessage) {
        const senderIcon = renderSenderIcon(props, ctx, { blankMessage }, { rounded: false, styleFix: 'height:100%;width:100%;' })
        // 원본: 1226-1232. editMode 의 textarea 는 원본처럼 bind:value={message} 로 지역 초안을 고친다.
        const editArea = state.editMode
            ? html`<textarea class="grow h-138 sm:h-96 overflow-y-auto bg-transparent text-black p-2 mb-2 resize-none message-edit-area"${act({ name: CHAT_ACTION.setMessageDraft, args: { idx }, event: 'input', value: 'self' })}>${chatDraftState(ctx.local, idx).messageDraft.get()}</textarea>`
            : html`<div class="grow h-138 sm:h-96 overflow-y-auto p-2 mb-2 sm:mb-0">${await renderTextBox(props, ctx, state, Body)}</div>`
        return html`<div class="w-full flex flex-col px-0 sm:px-4 py-4 relative"><div class="bg-linear-to-b from-gray-100 to-gray-200 rounded-lg shadow-lg border-gray-400 border p-4 flex flex-col"><div class="flex gap-4 mt-2 flex-col sm:flex-row"><div class="flex flex-col items-center"><div class="sm:h-96 sm:w-72 sm:min-w-72 w-48 h-64">${senderIcon}</div><h2 class="text-base font-bold text-gray-500 text-center mt-2 max-w-full text-ellipsis">${props.name ?? ''}</h2></div>${editArea}</div></div><div class="absolute bottom-0 right-0 bg-linear-to-b from-gray-200 to-gray-300 p-2 rounded-md border border-gray-400 text-gray-400">${await renderIconButtons(props, ctx, state, { applyTextColors: false })}</div></div>`
    }

    // 원본: 1239-1240 (customHTML 테마)
    if (db.theme === 'customHTML' && !blankMessage) {
        return await renderGuiHtml(props, ctx, state)
    }

    // 원본: 1241-1266 (기본 테마)
    const senderIcon = renderSenderIcon(props, ctx, { blankMessage }, { rounded: db.roundIcons })
    const isPlayground = db.characters[ctx.stores.selectedCharID.get()]?.chaId === '§playground'
    const nameRow = isPlayground && !blankMessage && db.characters[ctx.stores.selectedCharID.get()]?.chats?.[db.characters[ctx.stores.selectedCharID.get()]?.chatPage]?.message?.[idx]
        ? html`<span class="chat-width text-xl border-darkborderc flex items-center text-textcolor"><span>${db.characters[ctx.stores.selectedCharID.get()].chats[db.characters[ctx.stores.selectedCharID.get()].chatPage].message[idx].role === 'char' ? 'Assistant' : 'User'}</span><button class="ml-2 text-textcolor2 hover:text-textcolor"${act({ name: CHAT_ACTION.swapPlaygroundRole, args: { idx } })}>${icon('ArrowLeftRightIcon', { size: 18 })}</button></span>`
        : !blankMessage && !ctx.stores.HideIconStore.get()
            ? html`<div class="chat-width text-xl unmargin text-textcolor flex items-center"><span>${props.name ?? ''}</span></div>`
            : EMPTY

    const genInfoHtml = renderGenInfo(props, ctx, state)
    const iconButtonsHtml = await renderIconButtons(props, ctx, state)
    const footerRow = html`<div class="flex flex-wrap items-center justify-end gap-2 chat-width mt-2 text-textcolor2">${genInfoHtml}${iconButtonsHtml}</div>`

    return html`${senderIcon}<span class="flex flex-col ml-4 w-full max-w-full min-w-0 text-black"><div class="flexium items-center chat-width">${nameRow}</div>${await renderTextBox(props, ctx, state, Body)}${footerRow}</span>`
}
