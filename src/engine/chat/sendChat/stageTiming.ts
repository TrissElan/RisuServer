// 단계별 걸린 시간을 정하고 메시지의 생성 정보에 기록하는 것.
import { selectedChatOf } from './roomAccess'
import { CONTINUE, type Stage } from './stage'
import type { SendChatDeps } from './deps'
import type { SendChatState } from './state'

// 원본: reference/src/ts/process/index.svelte.ts:1918-1924 (요청 단계가 끝나고 마무리 단계가 시작된다)
export const closeRequestStage: Stage = async (state, deps) => {
    state.stageTimings.stage3Duration = deps.clock.now() - state.stageTimings.stage3Start

    if(state.generationInfo!.stageTiming) {
        state.generationInfo!.stageTiming.stage3 = state.stageTimings.stage3Duration
    }
    deps.stores.chatProcessStage.set(4)
    state.stageTimings.stage4Start = deps.clock.now()
    return CONTINUE
}

// 원본: reference/src/ts/process/index.svelte.ts:1927-1939, 2193-2205 (다시 보내기 갈래와 정상 끝이 같은 줄들이다)
export function recordStageTimings(state: SendChatState, deps: SendChatDeps): void {
    const generationInfo = state.generationInfo!
    state.stageTimings.stage4Duration = deps.clock.now() - state.stageTimings.stage4Start

    if(generationInfo.stageTiming) {
        generationInfo.stageTiming.stage1 = state.stageTimings.stage1Duration
        generationInfo.stageTiming.stage2 = state.stageTimings.stage2Duration
        generationInfo.stageTiming.stage3 = state.stageTimings.stage3Duration
        generationInfo.stageTiming.stage4 = state.stageTimings.stage4Duration
    }

    const messages = selectedChatOf(state, deps).message
    const lastMessageIndex = messages.length - 1
    if(lastMessageIndex >= 0 && messages[lastMessageIndex].generationInfo) {
        messages[lastMessageIndex].generationInfo = generationInfo
    }
}
