// 그룹 채팅에서 말할 캐릭터들의 순서를 정하고, 한 명씩 sendChat 을 다시 부른다.
import type { groupChat } from '../../../domain/character'
import { groupOrder } from '../groupOrder'
import type { SendChatDeps } from './deps'
import { findCharacterbyIdwithCache } from './helpers'
import type { SendChatState } from './state'

// 원본: reference/src/ts/process/index.svelte.ts:296-328 (chatProcessIndex === -1 인 그룹 채팅)
// 돌려주는 값은 원본이 이 자리에서 돌려주던 값이다(하나라도 실패하면 false, 모두 끝나면 true).
export async function sendToGroupMembers(state: SendChatState, deps: SendChatDeps, nowChatroom: groupChat, caculatedChatTokens: number): Promise<boolean> {
    // 원본의 charNames 는 쓰이지 않지만, 캐릭터 찾기 결과를 기억해 두는 효과가 있어 같은 순서로 부른다.
    nowChatroom.characters.map((v) => findCharacterbyIdwithCache(state, deps, v).name)

    const messages = nowChatroom.chats[nowChatroom.chatPage].message
    const lastMessage = messages[messages.length-1]
    let order = nowChatroom.characters.map((v,i) => {
        return {
            id: v,
            talkness: nowChatroom.characterActive[i] ? nowChatroom.characterTalks[i] : -1,
            index: i
        }
    }).filter((v) => {
        return v.talkness > 0
    })
    if(!nowChatroom.orderByOrder){
        order = groupOrder({
            findCharacterbyId: deps.findCharacterbyId,
            random: deps.random,
            client: deps.clientInfo,
        }, order, lastMessage?.data).filter((v) => {
            if(v.id === lastMessage?.saying){
                return false
            }
            return true
        })
    }
    for(let i=0;i<order.length;i++){
        const r = await state.sendChatAgain(order[i].index, {
            chatAdditonalTokens: caculatedChatTokens,
            signal: state.abortSignal
        })
        if(!r){
            return false
        }
    }
    return true
}
