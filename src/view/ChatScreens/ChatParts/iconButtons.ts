// 원본: reference/src/lib/ChatScreens/Chat.svelte:587-1006 (iconButtons, majorIconButtonsBody, translationButton, rerolls, minorIconButtonsBody 스니펫)
import { act, acts, classAttr, html, icon, EMPTY } from '../../core'
import type { Html, ViewContext } from '../../core'
import { CHAT_ACTION } from '../../../app/actions/ChatScreens/ChatActions'
import { extractThoughtsFromMessage } from '../../../domain/thoughts'
import { PopupButton } from '../../UI/PopupButton'
import type { ChatProps, ChatState } from './types'

// PopupButton 의 창 내용 이름. 원본은 minorIconButtonsBody(true) / majorIconButtonsBody(true)+minorIconButtonsBody(true) 를 넘긴다.
// 창 내용을 그리는 함수는 src/view/UI/PopupList.ts 의 POPUP_CONTENTS 에 등록해야 한다(이 파일 범위 밖).
const MINOR_POPUP = 'lib/ChatScreens/Chat.svelte#minorIconButtons'
const MAJOR_MINOR_POPUP = 'lib/ChatScreens/Chat.svelte#majorMinorIconButtons'

// 원본: 587-625 (iconButtons 스니펫)
// 메시지 글. 채팅 본문에서는 props.message 가 온다(Chats.ts 가 message.data 를 넘긴다). 창(팝업)에서는 props 에 글이 없으므로
// 같은 값(DB 의 그 메시지 data)을 쓴다. 없으면 빈 글 대신 DB 값을 써서 읽어 주기와 고치기가 빈 글로 나가지 않게 한다.
function messageTextOf(props: ChatProps, ctx: ViewContext, idx: number): string {
    if (props.message !== undefined) return props.message
    if (idx < 0) return ''
    const db = ctx.getDatabase()!
    const char = db.characters[ctx.stores.selectedCharID.get()]
    const chat = char?.chats?.[char.chatPage]
    return chat?.message?.[idx]?.data ?? ''
}

export async function renderIconButtons(props: ChatProps, ctx: ViewContext, state: ChatState, opts: { applyTextColors?: boolean } = {}): Promise<Html> {
    const db = ctx.getDatabase()!
    const idx = props.idx ?? -1
    const isComment = props.isComment ?? false

    if (isComment) {
        return html`<div class="grow flex items-center justify-end text-textcolor2"><button class="flex items-center hover:text-blue-500 transition-colors button-icon-remove"${act({ name: CHAT_ACTION.removeMessage, args: { idx, rec: true }, fields: ['shiftKey'] })}>${icon('TrashIcon', { size: 20 })}</button></div>`
    }

    const applyTextColors = opts.applyTextColors !== false
    const buttons: Html[] = []
    buttons.push(html`<span class="text-xs">${state.statusMessage}</span>`)

    const inner: Html[] = []
    inner.push(renderTranslationButton(props, ctx, state))

    // 원본: 603 (window.innerWidth >= 640). 브라우저가 알려 준 화면 너비로 같은 값을 쓴다.
    const isWide = ctx.clientInfo.screenWidth >= 640
    if (isWide) {
        inner.push(renderMajorIconButtons(props, ctx, state, false))
        if (db.characters[ctx.stores.selectedCharID.get()]) {
            inner.push(await PopupButton({ content: { name: MINOR_POPUP, args: { idx } }, instance: (idx + 1) * 2 + 1 }, ctx))
        }
    } else {
        if (db.characters[ctx.stores.selectedCharID.get()]) {
            inner.push(await PopupButton({ content: { name: MAJOR_MINOR_POPUP, args: { idx } }, instance: (idx + 1) * 2 + 2 }, ctx))
        } else {
            inner.push(renderMajorIconButtons(props, ctx, state, false))
        }
    }
    inner.push(renderRerolls(props, ctx, state))

    buttons.push(html`<div class="flex items-center ml-2 gap-2">${inner}</div>`)

    return html`<div${classAttr('grow flex items-center justify-end', { 'text-textcolor2': applyTextColors })}>${buttons}</div>`
}

// 원본: 628-883 (majorIconButtonsBody 스니펫). PopupButton 의 창 내용으로도 쓰므로 내보낸다.
export function renderMajorIconButtons(props: ChatProps, ctx: ViewContext, state: ChatState, showNames: boolean): Html {
    const db = ctx.getDatabase()!
    const idx = props.idx ?? -1
    const parts: Html[] = []

    // 원본: 629-861 (복사 단추)
    if (db.useChatCopy && !state.blankMessage) {
        const copyLabel = showNames ? html`<span class="ml-1">${ctx.language.copy}</span>` : EMPTY
        parts.push(html`<button class="flex items-center hover:text-blue-500 transition-colors button-icon-copy"${act({ name: CHAT_ACTION.copyMessage, args: { idx } })}>${icon('CopyIcon', { size: 20 })}${copyLabel}</button>`)
    }

    // 원본: 862-882 (TTS, 지우기 단추) + 생각의 사슬 보기 뇌 아이콘
    if (idx > -1) {
        const rawText = props.isOptimizedStreamingMessage ? (props.rawStreamingText ?? '') : messageTextOf(props, ctx, idx)
        const extracted = extractThoughtsFromMessage(rawText)
        const char = db.characters[ctx.stores.selectedCharID.get()]
        const savedThoughts = char?.chats?.[char.chatPage]?.message?.[idx]?.thoughts ?? []
        if (char && char.type !== 'group' && char.ttsMode !== 'none' && char.ttsMode) {
            const ttsLabel = showNames ? html`<span class="ml-1">TTS</span>` : EMPTY
            parts.push(html`<button class="flex items-center hover:text-blue-500 transition-colors button-icon-tts"${act({ name: CHAT_ACTION.sayTTS, args: { text: extracted.stripped } })}>${icon('Volume2Icon', { size: 20 })}${ttsLabel}</button>`)
        }
        if (savedThoughts.length > 0 || extracted.thoughts.length > 0) {
            const thoughtsLabel = showNames ? html`<span class="ml-1">생각의 사슬</span>` : EMPTY
            parts.push(html`<button type="button" title="생각의 사슬 보기" class="flex items-center hover:text-blue-500 transition-colors button-icon-thoughts"${act({ name: CHAT_ACTION.showThoughts, args: { idx } })}>${icon('BrainIcon', { size: 20 })}${thoughtsLabel}</button>`)
        }
        // 원본: 873-881 (ConnectionOpenStore 이 거짓일 때만 지우기 단추). ConnectionOpenStore 은 제외 기능이라 항상 거짓으로 본다.
        // 원본은 onclick={(e) => rm(e, false)} 와 use:longpress={(e) => rm(e, true)} 두 자리다. shiftKey 는 이벤트 필드로 보낸다.
        const rmLabel = showNames ? html`<span class="ml-1">${ctx.language.remove}</span>` : EMPTY
        parts.push(html`<button class="flex items-center hover:text-blue-500 transition-colors button-icon-remove"${acts(
            { name: CHAT_ACTION.removeMessage, args: { idx, rec: false }, fields: ['shiftKey'] },
            { name: CHAT_ACTION.removeMessage, event: 'longpress', args: { idx, rec: true }, fields: ['shiftKey'] },
        )}>${icon('TrashIcon', { size: 20 })}${rmLabel}</button>`)
    }

    return html`${parts}`
}

// 원본: 885-912 (translationButton 스니펫)
function renderTranslationButton(props: ChatProps, ctx: ViewContext, state: ChatState): Html {
    const db = ctx.getDatabase()!
    const idx = props.idx ?? -1
    const parts: Html[] = []

    // 원본: 886-898 (번역 단추)
    if (db.translator !== '' && !state.blankMessage && !state.isOptimizedStreamingMessage) {
        const disabled = state.translationViewControlsDisabled
        const cls = `flex items-center transition-colors button-icon-translate ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:text-blue-500'}${state.translated ? ' text-blue-400' : ''}`
        parts.push(html`<button${classAttr(cls, { translating: state.translating })}${disabled ? html` disabled` : ''}${act({ name: CHAT_ACTION.toggleTranslation, args: { idx } })}>${icon('LanguagesIcon')}</button>`)
    }

    // 원본: 899-911 (고치기 단추)
    if (idx > -1 && !state.isOptimizedStreamingMessage) {
        const disabled = state.originalEditControlDisabled
        const cls = `flex items-center transition-colors button-icon-edit ${state.editMode ? 'text-blue-400 hover:text-blue-500' : disabled ? 'opacity-50 cursor-not-allowed' : 'hover:text-blue-500'}`
        const editableText = extractThoughtsFromMessage(messageTextOf(props, ctx, idx)).stripped
        parts.push(html`<button class="${cls}"${disabled ? html` disabled` : ''}${act({ name: CHAT_ACTION.toggleOriginalEdit, args: { idx, message: editableText } })}>${icon('PencilIcon', { size: 20 })}</button>`)
    }

    return html`${parts}`
}

// 원본: 914-932 (rerolls 스니펫). 원본은 onclick={unReroll} / onclick={onReroll} 로 부모가 준 콜백을 부른다.
function renderRerolls(props: ChatProps, ctx: ViewContext, _state: ChatState): Html {
    const rerollIcon = props.rerollIcon ?? false
    const altGreeting = props.altGreeting ?? false
    const db = ctx.getDatabase()!

    if (!rerollIcon && !altGreeting) return EMPTY

    const dyna = { 'dyna-icon': rerollIcon === 'dynamic' }
    const onReroll = props.onReroll ? act({ ...props.onReroll }) : ''
    const unReroll = props.unReroll ? act({ ...props.unReroll }) : ''

    if (db.swipe || altGreeting) {
        const pages = props.firstMessage && db.swipe && db.showFirstMessagePages
            ? html`<span class="flex items-center text-xs text-textcolor2">${props.currentPage ?? 1}/${props.totalPages ?? 1}</span>`
            : EMPTY
        return html`<button${classAttr('flex items-center hover:text-blue-500 transition-colors button-icon-unreroll', dyna)}${unReroll}>${icon('ArrowLeft', { size: 22 })}</button>${pages}<button${classAttr('flex items-center hover:text-blue-500 transition-colors button-icon-reroll', dyna)}${onReroll}>${icon('ArrowRight', { size: 22 })}</button>`
    }

    return html`<button${classAttr('flex items-center hover:text-blue-500 transition-colors button-icon-reroll', dyna)}${onReroll}>${icon('RefreshCcwIcon', { size: 20 })}</button>`
}

// 원본: 934-1006 (minorIconButtonsBody 스니펫). PopupButton 의 창 내용으로 쓰므로 내보낸다.
export function renderMinorIconButtons(props: ChatProps, ctx: ViewContext, state: ChatState, showNames: boolean): Html {
    const db = ctx.getDatabase()!
    const idx = props.idx ?? -1
    const parts: Html[] = []

    // 원본: 936-946 (북마크 단추)
    if (db.enableBookmark) {
        const bookmarkClass = `flex items-center hover:text-blue-500 transition-colors button-icon-bookmark${state.isBookmarked ? ' text-yellow-400' : ''}`
        const bookmarkLabel = showNames ? html`<span class="ml-1">${ctx.language.bookmark}</span>` : EMPTY
        parts.push(html`<button class="${bookmarkClass}"${act({ name: CHAT_ACTION.toggleBookmark, args: { idx } })}>${icon('BookmarkIcon', { size: 20 })}${bookmarkLabel}</button>`)
    }

    // 원본: 948-983 (갈라내기 단추)
    const branchLabel = showNames ? html`<span class="ml-1">${ctx.language.branch}</span>` : EMPTY
    parts.push(html`<button class="flex items-center hover:text-blue-500 transition-colors"${act({ name: CHAT_ACTION.branchChat, args: { idx } })}>${icon('SplitIcon', { size: 20 })}${branchLabel}</button>`)

    // 원본: 985-994 (이 메시지 끄기/켜기)
    const disableLabel = showNames ? html`<span class="ml-1">${ctx.language.disableMessage}</span>` : EMPTY
    parts.push(html`<button class="flex items-center hover:text-blue-500 transition-colors"${act({ name: CHAT_ACTION.toggleMessageDisabled, args: { idx } })}>${icon('PowerOff', { size: 20 })}${disableLabel}</button>`)

    // 원본: 996-1005 (이 메시지 위쪽 전부 끄기/켜기)
    const disableAboveLabel = showNames ? html`<span class="ml-1">${ctx.language.disableAbove}</span>` : EMPTY
    parts.push(html`<button class="flex items-center hover:text-blue-500 transition-colors"${act({ name: CHAT_ACTION.toggleDisableAbove, args: { idx } })}>${icon('Scissors', { size: 20 })}${disableAboveLabel}</button>`)

    return html`${parts}`
}

