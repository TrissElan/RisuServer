// 기억으로 줄인 메시지를 unformated.chats 로 옮기고, 깊이 프롬프트와 트리거가 더하는 시스템 글을 끼워 넣는다.
import type { OpenAIChat } from '../../../domain/chat'
import type { LoreBookPromptActive } from '../../contracts/lorebook'
import type { TriggerRunResult } from '../../contracts/trigger'
import type { SendChatDeps } from './deps'
import { resolvePosition } from './positionResolve'
import type { SendChatState } from './state'

// 원본: reference/src/ts/process/index.svelte.ts:1056-1058 (depthPrompts)
// 로어북 중 메시지 사이에 끼워 넣을 것(depth 가 0보다 크거나 reverse_depth)을 고른다.
export function pickDepthPrompts(state: SendChatState): LoreBookPromptActive[] {
    return state.lorepmt.actives.filter(v => {
        return (v.pos === 'depth' && v.depth > 0) || v.pos === 'reverse_depth'
    })
}

// 원본: reference/src/ts/process/index.svelte.ts:1060-1066 (깊이 프롬프트의 토큰을 센다)
export async function countDepthPromptTokens(state: SendChatState, deps: SendChatDeps, depthPrompts: LoreBookPromptActive[]): Promise<void> {
    for(const depthPrompt of depthPrompts){
        const chat:OpenAIChat = {
            role: depthPrompt.role,
            content: deps.parseCbs(resolvePosition(state, depthPrompt.prompt), {chara: state.currentChar})
        }
        state.currentTokens += await state.tokenizer.tokenizeChat(chat)
    }
}

// 원본: reference/src/ts/process/index.svelte.ts:1156-1158 (biases)
export function buildBiases(state: SendChatState, deps: SendChatDeps): [string, number][] {
    return deps.db.bias.concat(state.currentChar.bias).map((v) => {
        return [deps.parseCbs(v[0].replaceAll("\\n","\n").replaceAll("\\r","\r").replaceAll("\\\\","\\"), {chara: state.currentChar}),v[1]]
    })
}

// 원본: reference/src/ts/process/index.svelte.ts:1160-1195
// 틀이 없으면 마지막 메시지를 lastChat 으로 빼 둔다. 기억 메시지는 틀에 memory 항목이 있으면 memories 로 빼고, 없으면 <Previous Conversation> 으로 감싼다.
// 빈 글(멀티모달도 없는)은 버리고, 깊이 프롬프트를 끼워 넣는다.
export function placeChatsAndDepthPrompts(state: SendChatState, deps: SendChatDeps, chats: OpenAIChat[], depthPrompts: LoreBookPromptActive[]): void {
    const unformated = state.unformated
    let memories:OpenAIChat[] = []
    state.memories = memories

    if(!state.promptTemplate){
        unformated.lastChat.push(chats[chats.length - 1])
        chats.splice(chats.length - 1, 1)
    }

    unformated.chats = chats.map((v) => {
        if(v.memo !== 'supaMemory' && v.memo !== 'hypaMemory'){
            v.removable = true
        }
        else if(state.supaMemoryCardUsed){
            memories.push(v)
            return {
                role: 'system',
                content: '',
            } as OpenAIChat
        }
        else{
            v.content = `<Previous Conversation>${v.content}</Previous Conversation>`
        }
        return v
    }).filter((v) => {
        return v.content.trim() !== '' || (v.multimodals && v.multimodals.length > 0)
    })

    for(const depthPrompt of depthPrompts){
        const chat:OpenAIChat = {
            role: depthPrompt.role,
            content: deps.parseCbs(resolvePosition(state, depthPrompt.prompt), {chara: state.currentChar})
        }
        const depth = depthPrompt.pos === 'depth' ? (depthPrompt.depth) : (unformated.chats.length - depthPrompt.depth)
        unformated.chats.splice(depth,0,chat)
    }
}

// 원본: reference/src/ts/process/index.svelte.ts:1197-1216
// 시작 트리거가 더하라고 한 시스템 글을 끝(promptend), 마지막 채팅 뒤(historyend), 마지막 채팅 앞(start)에 넣는다.
export function applyTriggerSystemPrompts(state: SendChatState, triggerResult: TriggerRunResult): void {
    const unformated = state.unformated
    if(triggerResult.additonalSysPrompt.promptend){
        unformated.postEverything.push({
            role: 'system',
            content: triggerResult.additonalSysPrompt.promptend
        })
    }
    if(triggerResult.additonalSysPrompt.historyend){
        unformated.lastChat.push({
            role: 'system',
            content: triggerResult.additonalSysPrompt.historyend
        })
    }
    if(triggerResult.additonalSysPrompt.start){
        unformated.lastChat.unshift({
            role: 'system',
            content: triggerResult.additonalSysPrompt.start
        })
    }
}
