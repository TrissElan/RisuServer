// 자동 이어 쓰기 단계. 원본 reference/src/ts/process/index.svelte.ts:1885-1904
// 응답이 너무 짧거나 문장부호로 끝나지 않았으면, 방금 응답에 이어서 쓰도록 sendChat 을 다시 부른다.
import { isLastCharPunctuation } from '../../../shared/text'
import { CONTINUE, finishWith, type Stage } from './stage'

// 원본: reference/src/ts/process/index.svelte.ts:1885-1904
export const autoContinue: Stage = async (state, deps) => {
    const db = deps.db
    const arg = state.arg

    let needsAutoContinue = false
    const resultTokens = await deps.tokenize(state.result) + (arg.usedContinueTokens || 0)
    if(db.autoContinueMinTokens > 0 && resultTokens < db.autoContinueMinTokens){
        needsAutoContinue = true
    }

    if(db.autoContinueChat && (!isLastCharPunctuation(state.result))){
        //if result doesn't end with punctuation or special characters, auto continue
        needsAutoContinue = true
    }

    if(needsAutoContinue){
        deps.stores.doingChat.set(false)
        return finishWith(await state.sendChatAgain(state.chatProcessIndex, {
            chatAdditonalTokens: arg.chatAdditonalTokens,
            continue: true,
            signal: state.abortSignal,
            usedContinueTokens: resultTokens
        }))
    }
    return CONTINUE
}
