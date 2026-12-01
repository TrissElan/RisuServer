// 응답에 맞는 그림 만들기. 원본 reference/src/ts/process/index.svelte.ts:2171-2190 (viewScreen 이 'imggen' 일 때)
// 마지막 사용자 메시지 이후의 대화를 글로 묶어 이미지 생성(deps.stableDiff)에 준다.
import type { SendChatDeps } from './deps'
import { throwError } from './helpers'
import { selectedChatOf } from './roomAccess'
import type { SendChatState } from './state'

// 원본: reference/src/ts/process/index.svelte.ts:2172-2189
export async function generateChatImage(state: SendChatState, deps: SendChatDeps): Promise<void> {
    if(state.chatProcessIndex !== -1){
        throwError(state, deps, "Stable diffusion in group chat is not supported")
    }

    const msgs = selectedChatOf(state, deps).message
    let msgStr = ''
    for(let i = (msgs.length - 1);i>=0;i--){
        if(msgs[i].role === 'char'){
            msgStr = `character: ${msgs[i].data.replace(/\n/g, ' ')} \n` + msgStr
        }
        else{
            msgStr = `user: ${msgs[i].data.replace(/\n/g, ' ')} \n` + msgStr
            break
        }
    }


    await deps.stableDiff(state.currentChar, msgStr)
}
