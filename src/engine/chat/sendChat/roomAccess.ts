// 원본이 `DBState.db.characters[selectedChar].chats[selectedChat]` 로 쓰는 자리를 한곳에서 읽고 쓰게 한 것.
// 원본은 쓸 때마다 DB 에서 다시 읽는다(중간에 채팅 객체가 통째로 바뀌기도 한다). 같은 동작을 위해 값을 붙들어 두지 않고 매번 읽는다.
import type { Chat } from '../../../domain/chat'
import type { character, groupChat } from '../../../domain/character'
import type { SendChatDeps } from './deps'
import type { SendChatState } from './state'

// 원본: DBState.db.characters[selectedChar]
export function selectedRoomOf(state: SendChatState, deps: SendChatDeps): character | groupChat {
    return deps.db.characters[state.selectedChar]
}

// 원본: DBState.db.characters[selectedChar].chats[selectedChat]
export function selectedChatOf(state: SendChatState, deps: SendChatDeps): Chat {
    return deps.db.characters[state.selectedChar].chats[state.selectedChat]
}

// 원본: DBState.db.characters[selectedChar].chats[selectedChat] = chat
export function setSelectedChatOf(state: SendChatState, deps: SendChatDeps, chat: Chat): void {
    deps.db.characters[state.selectedChar].chats[state.selectedChat] = chat
}

// 원본: DBState.db.characters[selectedChar].reloadKeys += 1
export function bumpReloadKeys(state: SendChatState, deps: SendChatDeps): void {
    const room = deps.db.characters[state.selectedChar]
    room.reloadKeys = (room.reloadKeys as number) + 1
    // 원본에는 없다. 원본은 reloadKeys 가 오르면 화면이 스스로 다시 그려졌다. 여기서는 연결하는 쪽이 넘긴 DB 바뀜 알림을 부른다.
    deps.notifyDatabaseChanged()
}
