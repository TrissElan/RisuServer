// 추가 요청(igp) 단계. 원본 reference/src/ts/process/index.svelte.ts:1906-1916
// 설정에 igp 프롬프트가 있으면 'emotion' 모델로 한 번 더 요청하고, 그 결과를 마지막 메시지 글에 덧붙인다.
import type { OpenAIChat } from '../../../domain/chat'
import { selectedChatOf } from './roomAccess'
import { CONTINUE, type Stage } from './stage'

// 원본: reference/src/ts/process/index.svelte.ts:1906-1916
export const igpPrompt: Stage = async (state, deps) => {
    const db = deps.db

    const igp = deps.parseCbs(db.igpPrompt ?? "")

    if(igp){
        const igpFormated = deps.parseChatML(igp) as OpenAIChat[]
        const rq = await deps.requestChatData({
            formated: igpFormated,
            bias: {}
        },'emotion', state.abortSignal)

        const messages = selectedChatOf(state, deps).message
        // 원본은 응답 객체(rq)를 그대로 `+=` 한다. 객체가 글로 바뀌어 붙는 것까지 원본 그대로다.
        messages[messages.length - 1].data += `${rq}`
    }
    return CONTINUE
}
