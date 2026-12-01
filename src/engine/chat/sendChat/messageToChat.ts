// 채팅 메시지 한 개를 요청에 실을 OpenAIChat 한 개로 바꾼다. 원본 reference/src/ts/process/index.svelte.ts:900-1053 의 반복문 한 바퀴.
import type { Message, MultiModal, OpenAIChat } from '../../../domain/chat'
import { LLMFlags } from '../../../domain/llm'
import type { SendChatDeps } from './deps'
import { findCharacterbyIdwithCache } from './helpers'
import { applyAssetPrompts } from './messageMedia'
import type { SendChatState } from './state'

// 원본: reference/src/ts/process/index.svelte.ts:901-1052
// index 는 이번에 보내는 메시지 안에서의 순번(0부터), total 은 보내는 메시지 수(ms.length)이다.
// 원본은 여기서 name 도 만들지만 쓰는 곳이 없어 만들지 않는다(findCharacterbyIdwithCache 는 아래 그룹 분기에서 같은 id 로 다시 부른다).
export async function messageToChat(state: SendChatState, deps: SendChatDeps, msg: Message, index: number, total: number): Promise<OpenAIChat> {
    const db = deps.db
    const currentChar = state.currentChar
    const nowChatroom = state.nowChatroom
    const usingPromptTemplate = state.usingPromptTemplate

    let formatedChat = (await deps.processScriptFull(nowChatroom, deps.parseCbs(msg.data, {chara: currentChar, role: msg.role}), 'editprocess', index, {
        chatRole: msg.role,
    })).data
    if(!msg.chatId){
        msg.chatId = deps.ids.uuid()
    }

    const inlayResult = await deps.extractMessageInlays({
        getInlayAsset: deps.getInlayAsset,
        modelHasImageInput: deps.getModelInfo(db.aiModel).flags.includes(LLMFlags.hasImageInput),
    }, msg.role, formatedChat)
    formatedChat = inlayResult.formatedChat
    let multimodal:MultiModal[] = inlayResult.multimodal

    let attr:string[] = []
    let role:'user'|'assistant'|'system' = msg.role === 'user' ? 'user' : 'assistant'

    if(
        (nowChatroom.type === 'group' && findCharacterbyIdwithCache(state, deps, msg.saying as string).chaId !== currentChar.chaId) ||
        (nowChatroom.type === 'group' && db.groupOtherBotRole === 'assistant') ||
        (usingPromptTemplate && db.promptSettings.sendName)
    ){
        const form = db.groupTemplate || `<{{char}}\'s Message>\n{{slot}}\n</{{char}}\'s Message>`
        formatedChat = deps.parseCbs(form, {chara: findCharacterbyIdwithCache(state, deps, msg.saying as string).name}).replace('{{slot}}', formatedChat)
        switch(db.groupOtherBotRole){
            case 'user':
            case 'assistant':
            case 'system':
                role = db.groupOtherBotRole
                break
            default:
                role = 'assistant'
                break
        }
    }
    // AGENTS.md 바꾸는 기능 > <Thoughts> 처리:
    // 기록(msg.data / msg.thoughts)은 DB 에 유지하되, 실제 AI 요청 본문 및 thoughts 에서 과거 추론(<Thoughts>, <think>, <thinking>)을 완전히 제외한다.
    const thoughts: string[] = []
    const strippedThoughts = formatedChat
        .replace(/<Thoughts>[\s\S]*?<\/Thoughts>/gi, '')
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
    if (strippedThoughts !== formatedChat) {
        formatedChat = strippedThoughts.trim()
    }

    formatedChat = await applyAssetPrompts(state, deps, formatedChat, multimodal)

    const chat:OpenAIChat = {
        role: role,
        content: formatedChat,
        memo: msg.chatId,
        attr: attr,
        multimodals: multimodal,
        thoughts: thoughts
    }
    if(chat.multimodals!.length === 0){
        delete chat.multimodals
    }
    return chat
}
