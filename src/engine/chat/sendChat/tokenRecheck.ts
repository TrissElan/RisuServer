// 조립이 끝난 글의 토큰을 다시 세어 한도를 넘으면 지울 수 있는 글부터 비우고, 응답 토큰과 생성 정보를 정한다.
import type { SendChatDeps } from './deps'
import { throwError } from './helpers'
import type { SendChatState } from './state'

// 원본: reference/src/ts/process/index.svelte.ts:1500-1523 (token rechecking)
// 한도를 끝내 못 맞추면 오류를 알리고 false 를 돌려준다(원본의 `return false`. doingChat 은 원본처럼 끄지 않는다).
export async function recheckTokens(state: SendChatState, deps: SendChatDeps): Promise<boolean> {
    let inputTokens = 0

    for(const chat of state.formated){
        inputTokens += await state.tokenizer.tokenizeChat(chat)
    }

    if(inputTokens > state.maxContextTokens){
        let pointer = 0
        while(inputTokens > state.maxContextTokens){
            if(pointer >= state.formated.length){
                throwError(state, deps, deps.language.errors.toomuchtoken + "\n\nAt token rechecking. Required Tokens: " + inputTokens)
                state.inputTokens = inputTokens
                return false
            }
            if(state.formated[pointer].removable){
                inputTokens -= await state.tokenizer.tokenizeChat(state.formated[pointer])
                state.formated[pointer].content = ''
            }
            pointer++
        }
        state.formated = state.formated.filter((v) => {
            return v.content !== ''  || (v.multimodals && v.multimodals.length > 0)
        })
    }
    state.inputTokens = inputTokens
    return true
}

// 원본: reference/src/ts/process/index.svelte.ts:1525-1545 (estimate tokens, generationInfo)
export function fillGenerationInfo(state: SendChatState, deps: SendChatDeps): void {
    state.outputTokens = deps.db.maxResponse
    if(state.inputTokens + state.outputTokens > state.maxContextTokens){
        state.outputTokens = state.maxContextTokens - state.inputTokens
    }
    state.generationId = deps.ids.uuid()
    const generationModel = deps.getGenerationModelString()

    state.generationInfo = {
        model: generationModel,
        generationId: state.generationId,
        inputTokens: state.inputTokens,
        outputTokens: state.outputTokens,
        maxContext: state.maxContextTokens,
        stageTiming: {
            stage1: state.stageTimings.stage1Duration,
            stage2: state.stageTimings.stage2Duration,
            stage3: 0,
            stage4: 0
        }
    }
}
