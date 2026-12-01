// 응답이 채팅에 들어간 뒤 플러그인의 채팅 출력 리스너를 부르는 것과, 채팅 id 로 메시지를 찾는 것.
import type { Chat } from '../../../domain/chat'
import { safeStructuredClone } from '../../../shared/clone'
import type { SendChatDeps } from './deps'

// 원본: reference/src/ts/process/index.svelte.ts:49-55 (findMessageIndexByChatId)
export function findMessageIndexByChatId(chat: Chat, chatId?: string): number {
    if(!chatId){
        return -1
    }

    return chat.message.findIndex((message) => message.chatId === chatId)
}

// 원본: reference/src/ts/process/index.svelte.ts:57-78 (runChatOutputListeners)
// 원본의 $state.snapshot 은 반응형 객체를 평범한 복사본으로 만드는 것이라 safeStructuredClone 으로 돌렸다.
// 리스너가 하나도 없으면(원본의 pluginV2.chatOutput.size === 0) 복사도 하지 않고 끝낸다.
export async function runChatOutputListeners(deps: SendChatDeps, char: unknown, chat: unknown, characterIndex: number, chatIndex: number, messageIndex: number): Promise<void> {
    let charSnapshot: unknown
    let chatSnapshot: unknown
    let snapshotTaken = false
    for(const listener of deps.pluginChat.chatOutputListeners()){
        if(!snapshotTaken){
            charSnapshot = safeStructuredClone(char)
            chatSnapshot = safeStructuredClone(chat)
            snapshotTaken = true
        }
        try {
            await listener({
                char: charSnapshot,
                chat: chatSnapshot,
                characterIndex,
                chatIndex,
                messageIndex,
            })
        }
        catch(e) {
            deps.logger.error(e)
        }
    }
}
