// 프롬프트 틀의 항목을 만들 때 쓰는 작은 함수들. 원본 sendChat 안에 중첩 정의돼 있던 것들이다.
// 토큰 세기(templateTokens.ts)와 조립 단계가 함께 쓴다.
import type { OpenAIChat } from '../../../domain/chat'
import { safeStructuredClone } from '../../../shared/clone'
import type { SendChatDeps } from './deps'
import { resolvePosition } from './positionResolve'
import type { SendChatState } from './state'

// 원본: reference/src/ts/process/index.svelte.ts:647-652 (convertPromptRole)
export const convertPromptRole = {
    "system": "system",
    "user": "user",
    "bot": "assistant",
} as const

// 원본: reference/src/ts/process/index.svelte.ts:620-645 (positionParser)
// 그 위치(loc)에 끼워 넣기로 등록된 로어북 글을 덧붙이거나 바꾼 뒤 {{position::}} 을 풀어 돌려준다.
export function positionParser(state: SendChatState, deps: SendChatDeps, text: string, loc: string): string {
    deps.logger.debug(state.injectionLorePosSet)
    if(state.injectionLorePosSet.has(loc)){
        const matchings = state.injectionLorebooks.filter(v => {
            return v.inject!.location === loc
        })
        for(const lore of matchings){
            switch(lore.inject!.operation){
                case 'append':{
                    text += ' ' + lore.prompt
                    break
                }
                case 'prepend':{
                    text = lore.prompt + ' ' + text
                    break
                }
                case 'replace':{
                    text = text.replace(lore.inject!.param, lore.prompt)
                    break
                }
            }
        }
    }

    return resolvePosition(state, text)
}

// 원본: reference/src/ts/process/index.svelte.ts:654-662 (applyPromptBlockRole). 받은 항목의 역할을 제자리에서 바꾼다.
export function applyPromptBlockRole(deps: SendChatDeps, chats: OpenAIChat[], role?: 'user'|'bot'|'system'): void {
    deps.logger.debug("Applying ", chats, role)
    if(!role){
        return
    }
    for(const chat of chats){
        chat.role = convertPromptRole[role]
    }
}

// 원본: reference/src/ts/process/index.svelte.ts:664-674 (getDescriptionPrompts)
// 설명 앞·본문·뒤 항목을 복사해 이어 붙이고, 본문 항목에만 역할을 적용한다.
export function getDescriptionPrompts(state: SendChatState, deps: SendChatDeps, role?: 'user'|'bot'|'system'): OpenAIChat[] {
    const pmt = [
        ...safeStructuredClone(state.beforeDescriptionPrompts),
        ...(state.baseDescriptionPrompt ? [safeStructuredClone(state.baseDescriptionPrompt)] : []),
        ...safeStructuredClone(state.afterDescriptionPrompts)
    ]
    if(state.baseDescriptionPrompt){
        applyPromptBlockRole(deps, [pmt[state.beforeDescriptionPrompts.length]], role)
    }
    return pmt
}
