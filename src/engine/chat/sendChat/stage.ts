// 단계 함수의 약속. 단계는 (state, deps) 를 받아 state 를 고치고, 계속할지 끝낼지를 돌려준다.
// 끝낸다는 것은 원본의 중간 `return` 자리이고, 그때 sendChat 이 돌려줄 값을 함께 준다.
import type { SendChatDeps } from './deps'
import type { SendChatState } from './state'

export type StageOutcome =
    | { done: false }
    | { done: true, result: boolean }

// 다음 단계로 간다(원본에서 return 없이 다음 줄로 넘어가는 경우)
export const CONTINUE: StageOutcome = { done: false }

// 여기서 sendChat 을 끝낸다(원본의 `return result`)
export function finishWith(result: boolean): StageOutcome {
    return { done: true, result }
}

export type Stage = (state: SendChatState, deps: SendChatDeps) => Promise<StageOutcome>
