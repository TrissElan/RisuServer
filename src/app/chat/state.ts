// 채팅 화면의 지역 상태와, 화면 컴포넌트가 스크립트 변수로만 들고 있던(반응하지 않는) 값.
//
// 화면(src/view/ChatScreens)과 사용 사례가 같은 키를 써야 하므로 키 이름은 여기서 정한다(규약은 src/app/session/localState.ts).
// 원본 DefaultChatScreen.svelte:45-58 의 $state 변수는 지역 상태(세션의 화면 상태)에 둔다.
// 원본의 `let rerolls`, `let rerollid`, `let lastCharId`, `let abortController` 는 $state 가 아니라 화면이 읽지 않는다. 세션마다 하나인 ChatScreenRuntime 에 둔다.
import type { Message } from '../../domain/chat'
import type { Database } from '../../domain/database'
import { getInitialChatLoadPages } from '../../domain/chatLoadPages'
import type { RangeResultWithContext } from '../../engine/render/partialEdit'
import type { LocalStateAccess } from '../session/localState'

export const DEFAULT_CHAT_SCREEN = 'lib/ChatScreens/DefaultChatScreen.svelte'
export const SUGGESTION = 'lib/ChatScreens/Suggestion.svelte'
export const CHAT = 'lib/ChatScreens/Chat.svelte'
export const PARTIAL_EDIT_CONTROLLER = 'lib/ChatScreens/PartialEditController.svelte'

// 원본: reference/src/lib/ChatScreens/DefaultChatScreen.svelte:45-58 의 $state 변수 전부.
// 그 가운데 inputHeight·inputEle·inputTranslateHeight·inputTranslateEle·chatsInstance 는 브라우저의 요소 크기와 요소 자체라 서버 상태가 아니다(client/ 의 일).
export function defaultChatScreenState(local: LocalStateAccess, db: { chatLoadInitialPages?: number }) {
    return {
        messageInput: local.store(DEFAULT_CHAT_SCREEN, 'messageInput', () => ''),
        messageInputTranslate: local.store(DEFAULT_CHAT_SCREEN, 'messageInputTranslate', () => ''),
        openMenu: local.store(DEFAULT_CHAT_SCREEN, 'openMenu', () => false),
        loadPages: local.store(DEFAULT_CHAT_SCREEN, 'loadPages', () => getInitialChatLoadPages(db)),
        autoMode: local.store(DEFAULT_CHAT_SCREEN, 'autoMode', () => false),
        toggleStickers: local.store(DEFAULT_CHAT_SCREEN, 'toggleStickers', () => false),
        fileInput: local.store<string[]>(DEFAULT_CHAT_SCREEN, 'fileInput', () => []),
        showNewMessageButton: local.store(DEFAULT_CHAT_SCREEN, 'showNewMessageButton', () => false),
        isScrollingToMessage: local.store(DEFAULT_CHAT_SCREEN, 'isScrollingToMessage', () => false),
    }
}
export type DefaultChatScreenState = ReturnType<typeof defaultChatScreenState>

// 원본: reference/src/lib/ChatScreens/Suggestion.svelte:23-30 의 $state 변수
// 번역 켬(toggleTranslate)의 처음 값은 꺼짐이다. 원본은 DBState.db.autoTranslate 를 처음 값으로 썼지만,
// AGENTS.md 제외하는 기능 > 자동 번역에 따라 자동 번역을 걷어 냈다. 사용자가 번역 단추를 눌러 켜는 길은 그대로다.
export function suggestionState(local: LocalStateAccess, init: { suggestMessages: string[] | undefined }) {
    return {
        suggestMessages: local.store<string[] | undefined>(SUGGESTION, 'suggestMessages', () => init.suggestMessages),
        suggestMessagesTranslated: local.store<string[] | undefined>(SUGGESTION, 'suggestMessagesTranslated', () => undefined),
        toggleTranslate: local.store(SUGGESTION, 'toggleTranslate', () => false),
        progress: local.store<boolean | undefined>(SUGGESTION, 'progress', () => undefined),
        chatPage: local.store<number | undefined>(SUGGESTION, 'chatPage', () => undefined),
    }
}
export type SuggestionState = ReturnType<typeof suggestionState>

// 메시지 편집이 시작된 곳. 편집 상태와 초안은 메시지 번호(idx)로만 열쇠가 잡히므로, 번호가 가리키는 메시지가 시작 때와 같은지 이 값으로 본다.
// 원본 Chats.svelte:96-103 은 메시지마다 컴포넌트를 만들며 hash(글, 메시지 chatId, 번호, 큰 그림, 끔, 되돌림 값)를 열쇠로 쓴다.
// 그 hash 가 바뀌면 원본은 컴포넌트를 다시 만들어 편집 상태가 사라진다. 여기의 값들이 그 hash 의 역할을 한다(캐릭터·채팅은 id 로 본다).
export interface ChatMessageOrigin {
    charId: string
    chatId: string
    messageChatId: string
    data: string
    disabled: string
}

// 지금 selectedCharID 캐릭터의 현재 채팅에서 idx 번째 메시지의 원점. 없으면 null.
export function messageOriginOf(db: Database, selectedCharID: number, idx: number): ChatMessageOrigin | null {
    const char = db.characters[selectedCharID]
    const chat = char?.chats?.[char.chatPage]
    const message = chat?.message?.[idx]
    if (!char || !chat || !message) {
        return null
    }
    return {
        charId: char.chaId,
        // 채팅 id 가 없는 채팅(새 채팅은 다시 읽을 때까지 id 가 없다)은 채팅 번호로 구별한다. 아니면 같은 글의 두 채팅이 같은 원점이 된다.
        chatId: chat.id ? chat.id : 'page:' + String(char.chatPage),
        messageChatId: message.chatId ?? '',
        data: message.data,
        disabled: String(message.disabled ?? false),
    }
}

// 두 원점이 같은 메시지인지. 없는 것은 같지 않다.
export function sameMessageOrigin(a: ChatMessageOrigin | null, b: ChatMessageOrigin | null): boolean {
    if (a === null || b === null) {
        return false
    }
    return a.charId === b.charId && a.chatId === b.chatId && a.messageChatId === b.messageChatId && a.data === b.data && a.disabled === b.disabled
}

// 원본: reference/src/lib/ChatScreens/Chat.svelte:29-37,89-91 의 $state 변수 가운데 서버가 바꾸는 것. 메시지(번호 idx) 하나마다 하나씩이다.
// translating·translated·retranslate 는 ChatBody 의 일이고, msgDisplay·bodyRoot 는 그려진 결과·요소라 서버 상태가 아니다.
export function chatState(local: LocalStateAccess, idx: number) {
    const item = String(idx)
    return {
        // 편집을 시작할 때의 원점(위 ChatMessageOrigin). 편집 상태가 이 메시지에 속하는지 본다.
        editOrigin: local.store<ChatMessageOrigin | null>(CHAT, 'editOrigin', () => null, item),
        editMode: local.store(CHAT, 'editMode', () => false, item),
        statusMessage: local.store(CHAT, 'statusMessage', () => '', item),
        editTranslationMode: local.store(CHAT, 'editTranslationMode', () => false, item),
        loadingTranslationEdit: local.store(CHAT, 'loadingTranslationEdit', () => false, item),
        editTranslationText: local.store(CHAT, 'editTranslationText', () => '', item),
        // 원본: let editTranslationKey (스크립트 변수. 화면이 읽지 않는다)
        editTranslationKey: local.store<string | null>(CHAT, 'editTranslationKey', () => null, item),
        chatBodyRevision: local.store(CHAT, 'chatBodyRevision', () => 0, item),
        // 원본: translated 는 ChatBody 와 bind: 로 묶여 있다. 번역 보기를 켠 메시지인지(부분 수정이 번역문을 고칠지 정한다)
        translated: local.store(CHAT, 'translated', () => false, item),
        retranslate: local.store(CHAT, 'retranslate', () => false, item),
        // 원본: msgDisplay 와 같은 값. 번역 캐시 열쇠를 만들 때 쓴다(화면이 그린 CBS 처리 결과)
        msgDisplay: local.store(CHAT, 'msgDisplay', () => '', item),
    }
}
export type ChatMessageState = ReturnType<typeof chatState>

// 메시지 편집 상태(원문 편집, 번역 편집, 번역 편집 불러오기 중) 가운데 하나라도 켜져 있는지.
export function hasChatEdit(st: ChatMessageState): boolean {
    return st.editMode.get() || st.editTranslationMode.get() || st.loadingTranslationEdit.get()
}

// 편집을 새로 시작하기 전에 부른다. 편집이 켜져 있지 않을 때만 원점을 지금 메시지로 적는다.
export function beginChatEdit(local: LocalStateAccess, idx: number, current: ChatMessageOrigin | null): void {
    const st = chatState(local, idx)
    if (!hasChatEdit(st)) {
        st.editOrigin.set(current)
    }
}

// 편집 상태를 쓰거나 읽기 전에 부른다. 편집이 켜져 있는데 원점이 지금 메시지와 다르면(메시지가 지워졌거나 순서가 바뀌었거나 글이 바뀐 경우)
// 편집을 끊는다. 아무것도 쓰지 않는다. 원본은 이때 메시지 컴포넌트가 다시 만들어져 편집 상태가 사라진다.
export function reconcileChatEdit(local: LocalStateAccess, idx: number, current: ChatMessageOrigin | null): void {
    const st = chatState(local, idx)
    if (!hasChatEdit(st) || sameMessageOrigin(st.editOrigin.get(), current)) {
        return
    }
    st.editMode.set(false)
    st.editTranslationMode.set(false)
    st.loadingTranslationEdit.set(false)
    st.editTranslationKey.set(null)
    st.editTranslationText.set('')
    st.editOrigin.set(null)
}

// 원본: reference/src/lib/ChatScreens/PartialEditController.svelte:42-83 의 $state 변수. 메시지 하나마다 하나씩이다.
export type PartialEditMatch = RangeResultWithContext

export interface PartialEditMatchingState {
    mode: 'edit' | 'delete' | null
    originalHTML: string
    foundMatches: PartialEditMatch[]
    selectedRange: PartialEditMatch | null
    sourceType: 'original' | 'translation'
    sourceData: string
    translationKey: string | null
}

// 부분 수정을 시작한 원점(ChatMessageOrigin). 상태가 이 메시지의 것인지 저장·선택 전에 본다(채팅·캐릭터를 바꾸거나 앞 메시지를 지우면 번호만 같은 다른 메시지가 된다).
export function partialEditState(local: LocalStateAccess, idx: number) {
    const item = String(idx)
    return {
        origin: local.store<ChatMessageOrigin | null>(PARTIAL_EDIT_CONTROLLER, 'origin', () => null, item),
        isEditing: local.store(PARTIAL_EDIT_CONTROLLER, 'isEditing', () => false, item),
        editText: local.store(PARTIAL_EDIT_CONTROLLER, 'editText', () => '', item),
        isConfirmingDelete: local.store(PARTIAL_EDIT_CONTROLLER, 'isConfirmingDelete', () => false, item),
        showMatchFailedModal: local.store(PARTIAL_EDIT_CONTROLLER, 'showMatchFailedModal', () => false, item),
        matchingState: local.store<PartialEditMatchingState>(PARTIAL_EDIT_CONTROLLER, 'matchingState', () => createMatchingState(''), item),
    }
}
export type PartialEditControllerState = ReturnType<typeof partialEditState>

// 원본: PartialEditController.svelte:62-73 (createMatchingState). 원본의 targetElement 는 브라우저 요소라 서버가 들지 않는다(원래 HTML 만 남긴다).
export function createMatchingState(messageData: string): PartialEditMatchingState {
    return {
        mode: null,
        originalHTML: '',
        foundMatches: [],
        selectedRange: null,
        sourceType: 'original',
        sourceData: messageData,
        translationKey: null,
    }
}

// 화면이 스크립트 변수로만 들고 있던 값(반응하지 않는다). 세션마다 하나.
export interface ChatScreenRuntime {
    // 원본: DefaultChatScreen.svelte:50-52
    rerolls: Message[][]
    rerollid: number
    lastCharId: number
    // 원본: DefaultChatScreen.svelte:304 (abortController)
    abortController: AbortController | null
    // 원본: Suggestion.svelte:27-29
    progressChatPage: number
    suggestionAbortController: AbortController | undefined
    suggestionRequestId: number
    // 원본: Chats.svelte:197-198 (previousLength, previousChatRoomId)
    chatsPreviousLength: number
    chatsPreviousChatRoomId: string | null
    // 원본: PartialEditController.svelte:76 (matchingRequestId)
    matchingRequestIds: Map<number, number>
}

export function createChatScreenRuntime(): ChatScreenRuntime {
    return {
        rerolls: [],
        rerollid: -1,
        lastCharId: -1,
        abortController: null,
        progressChatPage: -1,
        suggestionAbortController: undefined,
        suggestionRequestId: 0,
        chatsPreviousLength: 0,
        chatsPreviousChatRoomId: null,
        matchingRequestIds: new Map(),
    }
}
