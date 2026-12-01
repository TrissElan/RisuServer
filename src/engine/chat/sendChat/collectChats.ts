// 메시지 모으기 단계. 원본 reference/src/ts/process/index.svelte.ts:613-1218
// 토큰을 세고, 채팅 메시지를 요청용으로 바꾸고, 한도를 넘으면 기억으로 줄이거나 오래된 메시지를 버린 뒤 unformated.chats 에 담는다.
import type { OpenAIChat } from '../../../domain/chat'
import {
    applyTriggerSystemPrompts, buildBiases, countDepthPromptTokens, pickDepthPrompts, placeChatsAndDepthPrompts,
} from './finalChats'
import { buildFirstMessageChat, makeMs, setCurrentChat } from './messageHistory'
import { messageToChat } from './messageToChat'
import { reduceByMemory } from './memoryStage'
import { CONTINUE, finishWith, type Stage } from './stage'
import { countPromptTokens } from './templateTokens'

// 원본: reference/src/ts/process/index.svelte.ts:613-1218
export const collectChats: Stage = async (state, deps) => {
    const db = deps.db
    const tokenizer = state.tokenizer

    //await tokenize currernt
    state.currentTokens = db.maxResponse
    state.supaMemoryCardUsed = false

    //for unexpected error
    state.currentTokens += 50

    state.hasCachePoint = false

    await countPromptTokens(state, deps)

    const examples = deps.exampleMessage(state.currentChar, deps.getUserName())

    for(const example of examples){
        state.currentTokens += await tokenizer.tokenizeChat(example)
    }

    let chats:OpenAIChat[] = examples

    if(!db.aiModel.startsWith('novelai') && !db?.promptSettings?.trimStartNewChat){
        chats.push({
            role: 'system',
            content: '[Start a new chat]',
            memo: "NewChat"
        })
    }

    let made = makeMs(state.currentChat)
    let ms = made.ms

    if(state.nowChatroom.type !== 'group' && !made.reseted){
        const chat = await buildFirstMessageChat(state, deps)
        chats.push(chat)
        state.currentTokens += await tokenizer.tokenizeChat(chat)
    }

    deps.logger.debug('Prepared messages for token calculation:', ms)

    const triggerResult = await deps.runTrigger(state.currentChar, 'start', {chat: state.currentChat})
    if(triggerResult){
        state.currentChat = triggerResult.chat
        setCurrentChat(deps, state.currentChat)
        ms = makeMs(state.currentChat).ms
        state.currentTokens += triggerResult.tokens
        if(triggerResult.stopSending){
            deps.stores.doingChat.set(false)
            return finishWith(false)
        }
    }

    let index = 0
    for(const msg of ms){
        const chat = await messageToChat(state, deps, msg, index, ms.length)
        chats.push(chat)
        state.currentTokens += await tokenizer.tokenizeChat(chat)
        index++
    }
    deps.logger.debug(chats)

    const depthPrompts = pickDepthPrompts(state)

    await countDepthPromptTokens(state, deps, depthPrompts)

    const reduced = await reduceByMemory(state, deps, chats)
    if(reduced === false){
        return finishWith(false)
    }
    chats = reduced

    state.biases = buildBiases(state, deps)

    placeChatsAndDepthPrompts(state, deps, chats, depthPrompts)

    if(triggerResult){
        applyTriggerSystemPrompts(state, triggerResult)
    }

    return CONTINUE
}
