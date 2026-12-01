// 토큰이 한도를 넘을 때 기억 방식은 HypaV3만 돌리고 나머지는 지원하지 않는 기능 오류로 끝낸다. 기억을 쓰지 않으면 오래된 메시지부터 버린다.
import type { OpenAIChat } from '../../../domain/chat'
import type { SendChatDeps } from './deps'
import { UnsupportedFeatureError } from '../../../shared/unsupportedFeature'
import { throwError } from './helpers'
import type { SendChatState } from './state'

// 원본: reference/src/ts/process/index.svelte.ts:1072-1084, 1086-1101, 1123-1137 (이 기억 방식들은 AGENTS.md 제외하는 기능이라 지원하지 않는 기능 오류로 끝낸다)
function endUnsupportedMemory(state: SendChatState, deps: SendChatDeps, feature: string, message: string): false {
    const error = new UnsupportedFeatureError(feature, message)
    deps.logger.debug(error)
    throwError(state, deps, error.message)
    return false
}

// 원본: reference/src/ts/process/index.svelte.ts:1068-1154
// 줄인 메시지 목록을 돌려준다. 원본이 `return false` 로 sendChat 을 끝내는 자리에서는 false 를 돌려준다.
export async function reduceByMemory(state: SendChatState, deps: SendChatDeps, chats: OpenAIChat[]): Promise<OpenAIChat[] | false> {
    const db = deps.db
    const nowChatroom = state.nowChatroom
    const stageTimings = state.stageTimings
    const maxContextTokens = state.maxContextTokens
    const tokenizer = state.tokenizer

    if(nowChatroom.supaMemory && (db.supaModelType !== 'none' || db.hanuraiEnable || db.hypav2 || db.hypaV3)){
        stageTimings.stage1Duration = deps.clock.now() - stageTimings.stage1Start
        deps.stores.chatProcessStage.set(2)
        stageTimings.stage2Start = deps.clock.now()
        if(db.hanuraiEnable){
            return endUnsupportedMemory(state, deps, 'hanuraiMemory', '지원하지 않는 기능: 기억 방식 Hanurai는 서버판에서 쓸 수 없습니다. 기억 방식으로 HypaV3를 고르세요.')
        }
        else if(db.hypav2){
            return endUnsupportedMemory(state, deps, 'hypaMemoryV2', '지원하지 않는 기능: 기억 방식 HypaV2는 서버판에서 쓸 수 없습니다. 기억 방식으로 HypaV3를 고르세요.')
        }
        else if(db.hypaV3){
            deps.logger.debug("Current chat's hypaV3 Data: ", state.currentChat.hypaV3Data)
            const sp = await deps.hypaMemoryV3(chats, state.currentTokens, maxContextTokens, state.currentChat, nowChatroom, tokenizer)
            if(sp.error){
                // Save new summary
                if (sp.memory) {
                    state.currentChat.hypaV3Data = sp.memory
                    db.characters[state.selectedChar].chats[state.selectedChat].hypaV3Data = state.currentChat.hypaV3Data
                }
                deps.logger.debug(sp)
                throwError(state, deps, sp.error)
                return false
            }
            chats = sp.chats
            state.currentTokens = sp.currentTokens
            state.currentChat.hypaV3Data = sp.memory ?? state.currentChat.hypaV3Data
            db.characters[state.selectedChar].chats[state.selectedChat].hypaV3Data = state.currentChat.hypaV3Data

            state.currentChat = db.characters[state.selectedChar].chats[state.selectedChat];
            deps.logger.debug("[Expected to be updated] chat's HypaV3Data: ", state.currentChat.hypaV3Data)
        }
        else{
            return endUnsupportedMemory(state, deps, 'supaMemory', '지원하지 않는 기능: 기억 방식 SupaMemory(HypaMemory 포함)는 서버판에서 쓸 수 없습니다. 기억 방식으로 HypaV3를 고르세요.')
        }
        stageTimings.stage2Duration = deps.clock.now() - stageTimings.stage2Start
        deps.stores.chatProcessStage.set(1)
    }
    else{
        stageTimings.stage1Duration = deps.clock.now() - stageTimings.stage1Start
        while(state.currentTokens > maxContextTokens){
            if(chats.length <= 1){
                throwError(state, deps, deps.language.errors.toomuchtoken + "\n\nRequired Tokens: " + state.currentTokens)

                return false
            }

            state.currentTokens -= await tokenizer.tokenizeChat(chats[0])
            chats.splice(0, 1)
        }
        state.currentChat.lastMemory = chats[0].memo
    }

    return chats
}
