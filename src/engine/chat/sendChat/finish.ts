// 끝내기 단계. 원본 reference/src/ts/process/index.svelte.ts:2193-2207
// 마무리 단계의 시간을 기록하고 성공(true)으로 끝낸다. doingChat 은 원본처럼 끄지 않는다(화면 쪽이 끈다).
import { finishWith, type Stage } from './stage'
import { recordStageTimings } from './stageTiming'

// 원본: reference/src/ts/process/index.svelte.ts:2193-2207
export const finish: Stage = async (state, deps) => {
    recordStageTimings(state, deps)

    return finishWith(true)
}
