// 한 번에 오는 응답(success)과 여러 응답(multiline)을 받는 갈래. 원본 reference/src/ts/process/index.svelte.ts:1795-1883
// 정규식 스크립트를 거친 글을 채팅에 넣고, 나머지 응답은 다시 굴리기 후보로 남긴다.
import { trimUntilPunctuation } from '../../../shared/text'
import type { requestDataResponse } from '../../contracts/llmRequest'
import type { SendChatDeps } from './deps'
import { reformatContent, runCurrentChatFunction } from './helpers'
import { findMessageIndexByChatId, runChatOutputListeners } from './outputListeners'
import { bumpReloadKeys, selectedChatOf, setSelectedChatOf } from './roomAccess'
import { CONTINUE, type StageOutcome } from './stage'
import type { SendChatState } from './state'

// 원본: reference/src/ts/process/index.svelte.ts:1795-1883
export async function receiveMessages(state: SendChatState, deps: SendChatDeps, req: requestDataResponse): Promise<StageOutcome> {
    const db = deps.db
    const currentChar = state.currentChar
    const nowChatroom = state.nowChatroom
    const generationInfo = state.generationInfo
    const generationId = state.generationId

    const msgs: ['user'|'char', string][] = (req.type === 'success') ? [['char', req.result]]
                : (req.type === 'multiline') ? req.result
                : []
    let mrerolls:string[] = []
    let outputMessageIndex = -1
    let outputMessageId: string | undefined
    for(let i=0;i<msgs.length;i++){
        let msg = msgs[i]
        let mess = msg[1]
        let msgIndex = selectedChatOf(state, deps).message.length
        let result2 = await deps.processScriptFull(nowChatroom, reformatContent(state, mess), 'editoutput', msgIndex)
        if(i === 0 && state.arg.continue){
            msgIndex -= 1
            let beforeChat = selectedChatOf(state, deps).message[msgIndex]
            result2 = await deps.processScriptFull(nowChatroom, reformatContent(state, beforeChat.data + mess), 'editoutput', msgIndex)
        }
        if(db.removeIncompleteResponse){
            result2.data = trimUntilPunctuation(result2.data)
        }
        state.result = result2.data
        const inlayResult = deps.runInlayScreen(currentChar, state.result)
        state.result = inlayResult.text
        state.emoChanged = result2.emoChanged
        if(i === 0 && state.arg.continue){
            selectedChatOf(state, deps).message[msgIndex] = {
                role: 'char',
                data: state.result,
                saying: currentChar.chaId,
                time: deps.clock.now(),
                generationInfo,
                promptInfo: state.promptInfo,
                chatId: generationId,
            }
            if(inlayResult.promise){
                const p = await inlayResult.promise
                selectedChatOf(state, deps).message[msgIndex].data = p
            }
            outputMessageIndex = msgIndex
            outputMessageId = selectedChatOf(state, deps).message[msgIndex]?.chatId
        }
        else if(i===0){
            selectedChatOf(state, deps).message.push({
                role: msg[0],
                data: state.result,
                saying: currentChar.chaId,
                time: deps.clock.now(),
                generationInfo,
                promptInfo: state.promptInfo,
                chatId: generationId,
            })
            const ind = selectedChatOf(state, deps).message.length - 1
            if(inlayResult.promise){
                const p = await inlayResult.promise
                selectedChatOf(state, deps).message[ind].data = p
            }
            mrerolls.push(state.result)
            outputMessageIndex = ind
            outputMessageId = selectedChatOf(state, deps).message[ind]?.chatId
        }
        else{
            mrerolls.push(state.result)
        }
        bumpReloadKeys(state, deps)
        if(db.ttsAutoSpeech){
            await deps.sayTTS(currentChar, state.result)
        }
    }

    if(mrerolls.length >1){
        deps.prereroller.addRerolls(generationId, mrerolls)
    }

    setSelectedChatOf(state, deps, runCurrentChatFunction(state, deps, selectedChatOf(state, deps)))
    state.currentChat = selectedChatOf(state, deps)

    const triggerResult = await deps.runTrigger(currentChar, 'output', {chat: state.currentChat})
    if(triggerResult && triggerResult.chat){
        setSelectedChatOf(state, deps, triggerResult.chat)
    }
    if(triggerResult && triggerResult.sendAIprompt){
        state.resendChat = true
    }
    state.currentChat = selectedChatOf(state, deps)
    if(outputMessageId){
        outputMessageIndex = findMessageIndexByChatId(state.currentChat, outputMessageId)
        await runChatOutputListeners(deps, currentChar, state.currentChat, state.selectedChar, state.selectedChat, outputMessageIndex)
    }
    return CONTINUE
}
