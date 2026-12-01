// 조립 단계가 만드는 요청용 글 목록(state.formated)에 글을 넣는 함수들. 원본 sendChat 안에 중첩 정의돼 있던 것들이다.
import type { OpenAIChat } from '../../../domain/chat'
import type { SendChatDeps } from './deps'
import type { SendChatState } from './state'

// 원본: reference/src/ts/process/index.svelte.ts:1235-1258 (pushPrompts)
// 빈 글(멀티모달도 없는)은 건너뛴다. gpt·claude·openrouter·reverse_proxy 모델이면 바로 앞 글과 역할·memo·name 이 같은 system 글을 이어 붙인다.
export function pushPrompts(state: SendChatState, deps: SendChatDeps, cha: OpenAIChat[]): void {
    const db = deps.db
    const formated = state.formated
    for(const chat of cha){
        if(!chat.content.trim() && !(chat.multimodals && chat.multimodals.length > 0)){
            continue
        }
        if(!(db.aiModel.startsWith('gpt') || db.aiModel.startsWith('claude') || db.aiModel === 'openrouter' || db.aiModel === 'reverse_proxy')){
            formated.push(chat)
            continue
        }
        if(chat.role === 'system'){
            const endf = formated.at(-1)
            if(endf && endf.role === 'system' && endf.memo === chat.memo && endf.name === chat.name){
                formated[formated.length - 1].content += '\n\n' + chat.content
            }
            else{
                formated.push(chat)
            }
            formated.at(-1)!.content += ''
        }
        else{
            formated.push(chat)
        }
    }
}

// 원본: reference/src/ts/process/index.svelte.ts:1261-1269 (pushPromptInfoBody)
// 메시지에 저장할 프롬프트 글(promptBody)에 틀 항목의 형식을 CBS 로 푼 글을 더한다. 형식이 비어 있으면 아무것도 하지 않는다.
export function pushPromptInfoBody(deps: SendChatDeps, role: "function" | "system" | "user" | "assistant", fmt: string, promptBody: OpenAIChat[]): void {
    if(!fmt.trim()){
        return
    }
    promptBody.push({
        role: role,
        content: deps.parseCbs(fmt),
    })
}
