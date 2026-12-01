// 채팅 화면이 부르는 사용 사례 묶음. 세션 하나마다 createChatUseCases 로 하나를 만든다(스크립트 변수 rerolls 등이 그 안에 있다).
// 화면 동작(src/app/actions/ChatScreens)은 이 묶음의 함수를 부른다. 각 함수가 원본 어느 핸들러 자리인지는 각 파일의 주석에 적혀 있다.
import { createChatCtx } from './context'
import type { ChatCtx } from './context'
import type { ChatUseCaseDeps } from './deps'
import * as messages from './messages'
import * as navigation from './navigation'
import * as partialEdit from './partialEdit'
import * as screen from './screen'
import * as send from './send'
import { createChatScreenRuntime } from './state'
import * as suggestion from './suggestion'

export type { ChatUseCaseDeps } from './deps'
export { createChatCtx } from './context'
export type { ChatCtx } from './context'
export {
    CHAT, DEFAULT_CHAT_SCREEN, PARTIAL_EDIT_CONTROLLER, SUGGESTION,
    chatState, createChatScreenRuntime, createMatchingState, defaultChatScreenState, partialEditState, suggestionState,
} from './state'
export type { ChatMessageState, ChatScreenRuntime, DefaultChatScreenState, PartialEditControllerState, PartialEditMatchingState, SuggestionState } from './state'
export { computeChatsWindow } from './navigation'
export type { ChatsWindow } from './navigation'
export type { PartialEditSource } from './partialEdit'

export interface ChatUseCases {
    readonly ctx: ChatCtx
    // ---- 보내기와 다시 만들기 (DefaultChatScreen.svelte:138-351)
    send(): Promise<void>
    sendContinue(): Promise<void>
    // 메뉴의 '이어 쓰기' 항목(원본 DefaultChatScreen.svelte:934-939 의 조건을 거친다)
    continueFromMenu(): Promise<void>
    reroll(): Promise<void>
    swipeNext(): Promise<void>
    regenerate(): Promise<void>
    unReroll(): Promise<void>
    abortChat(): void
    runAutoMode(): Promise<void>
    // ---- 입력칸과 메뉴 (DefaultChatScreen.svelte)
    updateInputTranslateMessage(reverse: boolean): Promise<void>
    postFileFromMenu(picked: Parameters<typeof screen.postFileFromMenu>[1]): Promise<void>
    postPastedFile(file: Parameters<typeof screen.postPastedFile>[1]): Promise<void>
    removeFileInput(index: number): void
    addStickerToInput(additionalAsset: string[]): void
    toggleStickers(): void
    toggleMenu(): void
    closeMenu(): void
    addPlaygroundMessage(): void
    rerollFirstMessage(): void
    unRerollFirstMessage(): void
    removeCreatorQuote(): void
    toggleAutoTranslateInput(): void
    toggleAutoSuggestions(): void
    prepareModuleList(): void
    openHypaMemoryModal(): void
    preLoadCurrentChat(): Promise<void>
    // ---- 이동과 불러오기 범위
    changeChatTo(idOrIndex: string | number): void
    foldChatToMessage(targetMessageIdOrIndex: string | number): void
    syncChatFoldedState(): void
    goToBranchSource(parts: string[]): void
    loadFoldedMessages(): void
    onChatScrolled(measure: Parameters<typeof navigation.onChatScrolled>[1]): void
    beginScrollToMessage(index: number): ReturnType<typeof navigation.beginScrollToMessage>
    finishScrollToMessage(): void
    takeScrollToMessage(): number | null
    afterMessagesChanged(wasAtBottom: boolean): ReturnType<typeof navigation.afterMessagesChanged>
    clearNewMessageButton(): void
    // ---- 제안 (Suggestion.svelte)
    syncSuggestions(): void
    requestSuggestions(): Promise<void>
    refreshSuggestions(): Promise<void>
    toggleSuggestTranslate(): Promise<void>
    translateSuggestions(): Promise<void>
    useSuggestion(suggest: string): Promise<void>
    copySuggestionToInput(suggest: string): void
    // ---- 메시지 하나 (Chat.svelte)
    removeMessage(idx: number, opts: { shiftKey: boolean, rec: boolean }): Promise<void>
    editMessage(idx: number, data: string): void
    toggleOriginalEdit(idx: number, message: string): void
    startOriginalEdit(idx: number): void
    leaveEditModeWithoutSave(idx: number): void
    toggleTranslation(idx: number): void
    requestRetranslation(idx: number): void
    loadTranslationForEdit(idx: number, firstMessage: boolean): Promise<void>
    saveTranslationEdit(idx: number, text: string): Promise<void>
    getTranslationPartialEditContext(idx: number, firstMessage: boolean): ReturnType<typeof messages.getTranslationPartialEditContext>
    savePartialEdit(idx: number, detail: Parameters<typeof messages.savePartialEdit>[2]): Promise<void>
    isBookmarked(idx: number): boolean
    toggleBookmark(idx: number): Promise<void>
    branchChat(idx: number): Promise<void>
    toggleMessageDisabled(idx: number): Promise<void>
    toggleDisableAbove(idx: number): Promise<void>
    swapPlaygroundRole(idx: number): void
    sayMessageTTS(text: string): Promise<void>
    stopMessageTTS(): void
    runButtonTrigger(idx: number, attrs: Parameters<typeof messages.runButtonTrigger>[2]): Promise<void>
    runFormTrigger(idx: number, form: Parameters<typeof messages.runFormTrigger>[2]): Promise<void>
    // ---- 부분 수정 (PartialEditController.svelte)
    startPartialEdit(idx: number, mode: 'edit' | 'delete', source: partialEdit.PartialEditSource, translatedView: boolean, firstMessage?: boolean): Promise<void>
    selectPartialEditMatch(idx: number, index: number): void
    cancelPartialEditMatchSelection(idx: number): void
    savePartialEditText(idx: number): Promise<void>
    cancelPartialEdit(idx: number): void
    confirmPartialDelete(idx: number): Promise<void>
    cancelPartialDelete(idx: number): void
    closeMatchFailedModal(idx: number): void
    releasePartialEdit(idx: number): void
}

export function createChatUseCases(deps: ChatUseCaseDeps): ChatUseCases {
    const ctx = createChatCtx(deps, createChatScreenRuntime())
    return {
        ctx,
        send: () => send.send(ctx),
        sendContinue: () => send.sendContinue(ctx),
        continueFromMenu: () => send.continueFromMenu(ctx),
        reroll: () => send.reroll(ctx),
        swipeNext: () => send.swipeNext(ctx),
        regenerate: () => send.regenerate(ctx),
        unReroll: () => send.unReroll(ctx),
        abortChat: () => send.abortChat(ctx),
        runAutoMode: () => send.runAutoMode(ctx),

        updateInputTranslateMessage: (reverse) => screen.updateInputTranslateMessage(ctx, reverse),
        postFileFromMenu: (picked) => screen.postFileFromMenu(ctx, picked),
        postPastedFile: (file) => screen.postPastedFile(ctx, file),
        removeFileInput: (index) => screen.removeFileInput(ctx, index),
        addStickerToInput: (asset) => screen.addStickerToInput(ctx, asset),
        toggleStickers: () => screen.toggleStickers(ctx),
        toggleMenu: () => screen.toggleMenu(ctx),
        closeMenu: () => screen.closeMenu(ctx),
        addPlaygroundMessage: () => screen.addPlaygroundMessage(ctx),
        rerollFirstMessage: () => screen.rerollFirstMessage(ctx),
        unRerollFirstMessage: () => screen.unRerollFirstMessage(ctx),
        removeCreatorQuote: () => screen.removeCreatorQuote(ctx),
        toggleAutoTranslateInput: () => screen.toggleAutoTranslateInput(ctx),
        toggleAutoSuggestions: () => screen.toggleAutoSuggestions(ctx),
        prepareModuleList: () => screen.prepareModuleList(ctx),
        openHypaMemoryModal: () => screen.openHypaMemoryModal(ctx),
        preLoadCurrentChat: () => screen.preLoadCurrentChat(ctx),

        changeChatTo: (idOrIndex) => navigation.changeChatTo(ctx, idOrIndex),
        foldChatToMessage: (target) => navigation.foldChatToMessage(ctx, target),
        syncChatFoldedState: () => navigation.syncChatFoldedState(ctx),
        goToBranchSource: (parts) => navigation.goToBranchSource(ctx, parts),
        loadFoldedMessages: () => navigation.loadFoldedMessages(ctx),
        onChatScrolled: (measure) => navigation.onChatScrolled(ctx, measure),
        beginScrollToMessage: (index) => navigation.beginScrollToMessage(ctx, index),
        finishScrollToMessage: () => navigation.finishScrollToMessage(ctx),
        takeScrollToMessage: () => navigation.takeScrollToMessage(ctx),
        afterMessagesChanged: (wasAtBottom) => navigation.afterMessagesChanged(ctx, wasAtBottom),
        clearNewMessageButton: () => navigation.clearNewMessageButton(ctx),

        syncSuggestions: () => suggestion.updateSuggestions(ctx),
        requestSuggestions: () => suggestion.requestSuggestions(ctx),
        refreshSuggestions: () => suggestion.refreshSuggestions(ctx),
        toggleSuggestTranslate: () => suggestion.toggleSuggestTranslate(ctx),
        translateSuggestions: () => suggestion.translateSuggestions(ctx),
        useSuggestion: (suggest) => suggestion.useSuggestion(ctx, suggest, () => send.send(ctx)),
        copySuggestionToInput: (suggest) => suggestion.copySuggestionToInput(ctx, suggest),

        removeMessage: (idx, opts) => messages.removeMessage(ctx, idx, opts),
        editMessage: (idx, data) => messages.editMessage(ctx, idx, data),
        toggleOriginalEdit: (idx, message) => messages.toggleOriginalEdit(ctx, idx, message),
        startOriginalEdit: (idx) => messages.startOriginalEdit(ctx, idx),
        leaveEditModeWithoutSave: (idx) => messages.leaveEditModeWithoutSave(ctx, idx),
        toggleTranslation: (idx) => messages.toggleTranslation(ctx, idx),
        requestRetranslation: (idx) => messages.requestRetranslation(ctx, idx),
        loadTranslationForEdit: (idx, firstMessage) => messages.loadTranslationForEdit(ctx, idx, firstMessage),
        saveTranslationEdit: (idx, text) => messages.saveTranslationEdit(ctx, idx, text),
        getTranslationPartialEditContext: (idx, firstMessage) => messages.getTranslationPartialEditContext(ctx, idx, firstMessage),
        savePartialEdit: (idx, detail) => messages.savePartialEdit(ctx, idx, detail),
        isBookmarked: (idx) => messages.isBookmarked(ctx, idx),
        toggleBookmark: (idx) => messages.toggleBookmark(ctx, idx),
        branchChat: (idx) => messages.branchChat(ctx, idx),
        toggleMessageDisabled: (idx) => messages.toggleMessageDisabled(ctx, idx),
        toggleDisableAbove: (idx) => messages.toggleDisableAbove(ctx, idx),
        swapPlaygroundRole: (idx) => messages.swapPlaygroundRole(ctx, idx),
        sayMessageTTS: (text) => messages.sayMessageTTS(ctx, text),
        stopMessageTTS: () => messages.stopMessageTTS(ctx),
        runButtonTrigger: (idx, attrs) => messages.runButtonTrigger(ctx, idx, attrs),
        runFormTrigger: (idx, form) => messages.runFormTrigger(ctx, idx, form),

        startPartialEdit: (idx, mode, source, translatedView, firstMessage) => partialEdit.startPartialEdit(ctx, idx, mode, source, translatedView, firstMessage),
        selectPartialEditMatch: (idx, index) => partialEdit.selectPartialEditMatch(ctx, idx, index),
        cancelPartialEditMatchSelection: (idx) => partialEdit.cancelPartialEditMatchSelection(ctx, idx),
        savePartialEditText: (idx) => partialEdit.savePartialEditText(ctx, idx),
        cancelPartialEdit: (idx) => partialEdit.cancelPartialEdit(ctx, idx),
        confirmPartialDelete: (idx) => partialEdit.confirmPartialDelete(ctx, idx),
        cancelPartialDelete: (idx) => partialEdit.cancelPartialDelete(ctx, idx),
        closeMatchFailedModal: (idx) => partialEdit.closeMatchFailedModal(ctx, idx),
        releasePartialEdit: (idx) => partialEdit.releasePartialEdit(ctx, idx),
    }
}
