// 다시 보내기 단계. 원본 reference/src/ts/process/index.svelte.ts:1926-1946
// 출력 트리거가 AI 프롬프트를 다시 보내라고 했으면(resendChat), 시간을 기록하고 sendChat 을 새로 부른다.
import { CONTINUE, finishWith, type Stage } from './stage'
import { recordStageTimings } from './stageTiming'

// 원본: reference/src/ts/process/index.svelte.ts:1926-1946
export const resend: Stage = async (state, deps) => {
    if(state.resendChat){
        recordStageTimings(state, deps)

        deps.stores.doingChat.set(false)
        return finishWith(await state.sendChatAgain(state.chatProcessIndex, {
            signal: state.abortSignal
        }))
    }
    return CONTINUE
}
