// 채팅 보내기. 원본 reference/src/ts/process/index.svelte.ts:99-2207 (sendChat)
// 원본은 2100줄짜리 한 함수였다. 지역 변수는 SendChatState 에 모으고, 단계 함수가 원본 순서대로 이어 받는다.
// 브라우저 연결과 상관없이 끝까지 돈다. 멈추는 길은 원본과 같은 중단 신호(AbortSignal)뿐이다.
import type { SendChat, SendChatArg } from '../../contracts/chat'
import { buildUnformated } from './buildUnformated'
import { assemble } from './assemble'
import { autoContinue } from './autoContinue'
import { collectChats } from './collectChats'
import type { SendChatDeps } from './deps'
import { emotionSpecial } from './emotionSpecial'
import { finish } from './finish'
import { igpPrompt } from './igpPrompt'
import { notification } from './notification'
import { prepare } from './prepare'
import { receiveResponse } from './receiveResponse'
import { request } from './request'
import { resend } from './resend'
import type { Stage } from './stage'
import { closeRequestStage } from './stageTiming'
import { createSendChatState } from './state'
import { viewScreen } from './viewScreen'

// 단계와 원본 줄 범위. 어느 단계든 끝낼 수 있고(원본의 중간 return), 끝내지 않으면 다음 단계로 간다.
const stages: Stage[] = [
    prepare,           // 99-346
    buildUnformated,   // 347-612
    collectChats,      // 613-1218
    assemble,          // 1219-1546
    request,           // 1547-1590
    receiveResponse,   // 1591-1883
    autoContinue,      // 1885-1904
    igpPrompt,         // 1906-1916
    closeRequestStage, // 1918-1924
    resend,            // 1926-1946
    notification,      // 1947-1963 (peerSync 는 제외 기능)
    emotionSpecial,    // 1965-1989
    viewScreen,        // 1991-2191
    finish,            // 2193-2207
]

// 원본: reference/src/ts/process/index.svelte.ts:99-2207
export async function sendChat(chatProcessIndex: number, arg: SendChatArg, deps: SendChatDeps): Promise<boolean> {
    const state = createSendChatState(chatProcessIndex, arg, (index, nextArg) => sendChat(index, nextArg, deps))

    for(const stage of stages){
        const outcome = await stage(state, deps)
        if(outcome.done){
            return outcome.result
        }
    }

    // finish 가 항상 끝내므로 여기에 올 수 없다.
    throw new Error('sendChat: 마지막 단계가 끝내지 않았다')
}

// 원본의 sendChat(chatProcessIndex = -1, arg = {}) 모양으로 deps 를 묶는다. 다른 영역에는 이 함수의 결과를 SendChat 으로 넘긴다.
export function createSendChat(deps: SendChatDeps): SendChat {
    return (chatProcessIndex = -1, arg = {}) => sendChat(chatProcessIndex, arg, deps)
}
