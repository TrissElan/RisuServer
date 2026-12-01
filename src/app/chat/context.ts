// 사용 사례들이 함께 쓰는 문맥: 바깥에서 받은 것(deps), 세션마다 하나인 스크립트 변수(runtime), 지역 상태 읽는 길.
import type { Chat, Message } from '../../domain/chat'
import type { character, groupChat } from '../../domain/character'
import type { ChatUseCaseDeps } from './deps'
import { defaultChatScreenState } from './state'
import type { ChatScreenRuntime, DefaultChatScreenState } from './state'

export interface ChatCtx {
    readonly deps: ChatUseCaseDeps
    readonly rt: ChatScreenRuntime
    // 원본 DefaultChatScreen.svelte 의 $state 변수들
    screen(): DefaultChatScreenState
    // 원본: $selectedCharID
    selectedCharID(): number
    // 원본: DBState.db.characters[$selectedCharID]
    char(): character | groupChat
    // 원본: DBState.db.characters[$selectedCharID].chats[...chatPage]
    chat(): Chat
    // 원본: ...chats[...chatPage].message
    messages(): Message[]
}

export function createChatCtx(deps: ChatUseCaseDeps, rt: ChatScreenRuntime): ChatCtx {
    const selectedCharID = () => deps.session.stores.selectedCharID.get()
    const char = () => deps.getDb().characters[selectedCharID()]
    return {
        deps,
        rt,
        screen: () => defaultChatScreenState(deps.session.local, deps.getDb()),
        selectedCharID,
        char,
        chat: () => {
            const c = char()
            return c.chats[c.chatPage]
        },
        messages: () => {
            const c = char()
            return c.chats[c.chatPage].message
        },
    }
}
