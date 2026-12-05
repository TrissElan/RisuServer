// 원본: reference/src/lib/ChatScreens/Chat.svelte:498-585 (textBox 스니펫)
import { act, classAttr, html, icon, styleAttr, EMPTY } from '../../core'
import type { Component, Html, ViewContext } from '../../core'
import { CHAT_ACTION, chatDraftState } from '../../../app/actions/ChatScreens/ChatActions'
import { chatState } from '../../../app/chat'
import { extractThoughtsFromMessage } from '../../../domain/thoughts'
import { findUnifiedModel } from '../../../domain/unifiedModel'
import { TextAreaResizable } from '../../UI/GUI/TextAreaResizable'
import { ChatBody, chatBodyServices } from '../ChatBody'
import { PartialEditController } from '../PartialEditController'
import { composeBodyWithIllustrations } from './illustrations'
import type { ChatBodyProps, ChatProps, ChatState } from './types'

// 원본: 498-585. editTranslationMode·editMode 의 입력칸은 실제 TextAreaResizable 로 그리고,
// 일반 본문은 실제 ChatBody 로 그린다. 부분 고치기는 원본 조건(572)일 때만 PartialEditController 로 그린다.
// chatBody 는 시험에서 바꿔 끼우는 자리다. 기본값은 실제 ChatBody 라 customHTML(guiHtml.ts)의 3인자 호출도 본문을 그린다.
export async function renderTextBox(props: ChatProps, ctx: ViewContext, state: ChatState, chatBody: Component<ChatBodyProps> = ChatBody): Promise<Html> {
    const idx = props.idx ?? -1
    const isComment = props.isComment ?? false
    const db = ctx.getDatabase()!
    const st = chatState(ctx.local, idx)
    const draft = chatDraftState(ctx.local, idx)

    // 원본: 499-503 (번역 편집 입력칸). 원본은 bind:value={editTranslationText}, 길게 누르면 saveTranslationEdit.
    const translationEdit = state.editTranslationMode
        ? await TextAreaResizable({
            value: st.editTranslationText.get(),
            bind: { name: CHAT_ACTION.setEditTranslationText, args: { idx } },
            handleLongPress: { name: CHAT_ACTION.saveTranslationEdit, args: { idx } },
        }, ctx)
        : EMPTY

    // 원본: 504-507 (편집 입력칸). 원본은 bind:value={message}, 길게 누르면 editMode = false.
    if (state.editMode) {
        const editArea = await TextAreaResizable({
            value: draft.messageDraft.get(),
            bind: { name: CHAT_ACTION.setMessageDraft, args: { idx } },
            handleLongPress: { name: CHAT_ACTION.leaveEditModeWithoutSave, args: { idx } },
        }, ctx)
        return html`${translationEdit}${editArea}`
    }

    // 원본: 508-530 (주석 메시지). 원본은 255-257(displaya)에서 주석에도 risuChatParser 를 적용한 뒤 이 분기로 온다.
    if (isComment) {
        const char = db.characters[ctx.stores.selectedCharID.get()]
        const chatRole = char?.chats?.[char.chatPage]?.message?.[idx]?.role ?? undefined
        const msgDisplay = chatBodyServices(ctx).risuChatParser(state.msgDisplay, {
            chara: props.name,
            chatID: idx,
            rmVar: true,
            visualize: true,
            cbsConditions: { firstmsg: props.firstMessage ?? false, chatRole },
        })
        let inner: Html = EMPTY
        if (msgDisplay.startsWith('{{specialcomment')) {
            const parts = msgDisplay.split('::')
            const type = parts[1]
            if (type === 'branchedfrom') {
                inner = html`<button class="text-blue-500 hover:underline"${act({ name: CHAT_ACTION.goToBranchSource, args: { parts } })}>${icon('GitBranch', { size: 20, class: 'inline-block mr-1' })}${ctx.language.branchedText.replace('{}', parts[3] ?? '')}</button>`
            }
        } else {
            inner = html`${msgDisplay}`
        }
        return html`${translationEdit}<div class="w-full flex justify-center text-textcolor2 italic mb-12">${inner}</div>`
    }

    // 원본: 531-534 (빈 메시지)
    if (state.blankMessage) {
        return html`${translationEdit}<div class="w-full flex justify-center text-textcolor2 italic mb-12">${ctx.language.noMessage}</div>`
    }

    // 원본: 535-584 (일반 메시지 본문)
    const fontSize = 0.875 * ((db.zoomsize ?? 100) / 100)
    const lineHeight = ((db.lineHeight ?? 1.25) * ((db.zoomsize ?? 100) / 100))
    const clickToEdit = db.clickToEdit && idx > -1 && !state.isOptimizedStreamingMessage
        ? act({ name: CHAT_ACTION.startOriginalEdit, args: { idx, message: extractThoughtsFromMessage(props.message ?? '').stripped } })
        : ''
    // 원본: 561-563 (modelShortName). messageGenerationInfo 가 있을 때만 모델 이름을 넘긴다.
    const rawGenModel = props.messageGenerationInfo?.model ?? ''
    const modelShortName = !props.messageGenerationInfo
        ? ''
        : rawGenModel.startsWith('unified:::')
            ? (findUnifiedModel(db, rawGenModel.slice('unified:::'.length))?.name ?? '')
            : (ctx.services.getModelInfo(rawGenModel).shortName ?? '')
    // 원본: 553-569 (ChatBody). translated·translating·retranslate 는 ChatBody 가 chatState 에서 읽는다.
    const body = await chatBody({
        character: props.character ?? null,
        firstMessage: props.firstMessage ?? false,
        idx,
        msgDisplay: state.msgDisplay,
        name: props.name ?? '',
        role: props.role ?? null,
        translated: state.translated,
        translating: state.translating,
        retranslate: false,
        modelShortName,
        renderRawStreaming: state.renderRawStreaming,
        rawStreamingText: props.rawStreamingText,
    }, ctx)
    // 원본: 572-583 (부분 고치기). partialEditEnabled 는 원본에서 언제나 참이다.
    const partialEdit = (idx >= 0 && !state.editMode && !state.editTranslationMode && !state.isOptimizedStreamingMessage && (db.enableBlockPartialEdit || db.enableDragPartialEdit))
        ? await PartialEditController({
            messageData: props.message ?? '',
            chatIndex: idx,
            blockEditEnabled: db.enableBlockPartialEdit,
            dragEditEnabled: db.enableDragPartialEdit,
            translatedView: state.translated,
            firstMessage: props.firstMessage ?? false,
        }, ctx)
        : EMPTY

    const currentChar = db.characters?.[ctx.stores.selectedCharID.get()]
    const msgIllustrations = idx >= 0 ? currentChar?.chats?.[currentChar.chatPage]?.message?.[idx]?.illustrations : undefined
    const bodyWithIllustrations = await composeBodyWithIllustrations(body, msgIllustrations, idx, ctx)

    return html`${translationEdit}<span${classAttr('text chat-width chattext prose minw-0', { hidden: state.editTranslationMode, 'prose-invert': ctx.stores.ColorSchemeTypeStore.get() })}${styleAttr(undefined, { 'font-size': `${fontSize}rem`, 'line-height': `${lineHeight}rem` })}${clickToEdit}>${bodyWithIllustrations}</span>${partialEdit}`
}
