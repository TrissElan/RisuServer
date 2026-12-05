// 원본: reference/src/lib/ChatScreens/Chat.svelte:587-1006 (iconButtons, majorIconButtonsBody, translationButton, rerolls, minorIconButtonsBody 스니펫)
// 사용자 지시로 각 챗의 삼선 메뉴(PopupButton), 메시지 비활성화, Cut Messages for AI 를 제거하고
// 편집 버튼부터 분기·삭제·리롤 전체를 우하단 한 줄에 직접 배치한다.
import { act, acts, classAttr, html, icon, EMPTY } from '../../core'
import type { Html, ViewContext } from '../../core'
import { CHAT_ACTION } from '../../../app/actions/ChatScreens/ChatActions'
import { extractThoughtsFromMessage } from '../../../domain/thoughts'
import type { ChatProps, ChatState } from './types'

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
        return html`<div class="flex items-center justify-end text-textcolor2"><button class="flex items-center hover:text-blue-500 transition-colors button-icon-remove"${act({ name: CHAT_ACTION.removeMessage, args: { idx, rec: true }, fields: ['shiftKey'] })}>${icon('TrashIcon', { size: 20 })}</button></div>`
    }

    const applyTextColors = opts.applyTextColors !== false
    const buttons: Html[] = []
    if (state.statusMessage) {
        buttons.push(html`<span class="text-xs">${state.statusMessage}</span>`)
    }

    const inner: Html[] = []
    inner.push(renderTranslationButton(props, ctx, state))
    inner.push(renderMajorIconButtons(props, ctx, state, false))
    if (db.characters[ctx.stores.selectedCharID.get()]) {
        inner.push(renderMinorIconButtons(props, ctx, state, false))
    }
    inner.push(renderRerolls(props, ctx, state))

    buttons.push(html`<div class="flex flex-wrap items-center justify-end gap-2">${inner}</div>`)

    return html`<div${classAttr('flex flex-wrap items-center justify-end gap-2', { 'text-textcolor2': applyTextColors })}>${buttons}</div>`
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
        if (db.illustrationSettings?.enabled !== false && props.role === 'char' && !state.blankMessage && !state.isOptimizedStreamingMessage) {
            const illLabel = showNames ? html`<span class="ml-1">삽화 생성</span>` : EMPTY
            parts.push(html`<button type="button" title="삽화 생성" class="flex items-center hover:text-blue-500 transition-colors button-icon-illustrate"${act({ name: CHAT_ACTION.generateIllustration, args: { idx }, detach: true })}>${icon('Image', { size: 20 })}${illLabel}</button>`)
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

// 원본: 914-932 (rerolls 스니펫).
// 원본과 다른 점(AGENTS.md 바꾸는 기능 > 재생성과 응답 후보 이동): 원본의 오른쪽 화살표(onReroll)는 다음 후보가 없으면 새 응답을 만든다.
// 여기서는 일을 둘로 나눈다. 화살표(unReroll, onReroll)는 이미 있는 후보 사이만 오가고, 새 응답은 재생성 단추(onRegenerate)만 만든다.
//   - 스와이프가 켜져 있거나 첫 메시지(altGreeting)이면: [재생성 단추] 왼쪽 화살표, (쪽 표시), 오른쪽 화살표. 재생성 단추는 부모가 onRegenerate 를 준 자리에만 있다(첫 메시지에는 주지 않는다).
//   - 스와이프가 꺼져 있으면 화살표가 없으므로 재생성 단추 하나다(원본도 단추 하나다). 부모가 onRegenerate 를 주지 않았으면 그리지 않는다.
function renderRerolls(props: ChatProps, ctx: ViewContext, _state: ChatState): Html {
    const rerollIcon = props.rerollIcon ?? false
    const altGreeting = props.altGreeting ?? false
    const db = ctx.getDatabase()!

    if (!rerollIcon && !altGreeting) return EMPTY

    const dyna = { 'dyna-icon': rerollIcon === 'dynamic' }
    // 재생성 단추. 스와이프가 꺼져 있을 때의 단추 하나는 원본의 그 단추 자리라 원본 class(button-icon-reroll)를 쓴다.
    const regenerateButton = (iconClass: string): Html => props.onRegenerate
        ? html`<button type="button" title="${ctx.language.reroll}"${classAttr(`flex items-center hover:text-blue-500 transition-colors ${iconClass}`, dyna)}${act({ ...props.onRegenerate, detach: true })}>${icon('RefreshCcwIcon', { size: 20 })}</button>`
        : EMPTY

    if (!db.swipe && !altGreeting) {
        return regenerateButton('button-icon-reroll')
    }

    const onReroll = props.onReroll ? act({ ...props.onReroll }) : ''
    const unReroll = props.unReroll ? act({ ...props.unReroll }) : ''
    const pages = props.firstMessage && db.swipe && db.showFirstMessagePages
        ? html`<span class="flex items-center text-xs text-textcolor2">${props.currentPage ?? 1}/${props.totalPages ?? 1}</span>`
        : EMPTY
    return html`${regenerateButton('button-icon-regenerate')}<button type="button"${classAttr('flex items-center hover:text-blue-500 transition-colors button-icon-unreroll', dyna)}${unReroll}>${icon('ArrowLeft', { size: 22 })}</button>${pages}<button type="button"${classAttr('flex items-center hover:text-blue-500 transition-colors button-icon-reroll', dyna)}${onReroll}>${icon('ArrowRight', { size: 22 })}</button>`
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
    parts.push(html`<button title="${ctx.language.branch}" class="flex items-center hover:text-blue-500 transition-colors button-icon-branch"${act({ name: CHAT_ACTION.branchChat, args: { idx } })}>${icon('SplitIcon', { size: 20 })}${branchLabel}</button>`)

    return html`${parts}`
}

