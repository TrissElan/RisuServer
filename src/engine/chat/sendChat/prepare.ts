// 준비 단계. 원본 reference/src/ts/process/index.svelte.ts:99-346
// 중복 실행 막기, 프리셋 체인, 프롬프트 정보, 그룹 분기, 현재 채팅과 토크나이저를 정한다.
import { changeToPreset } from '../../../domain/preset'
import { sendToGroupMembers } from './groupChat'
import type { SendChatDeps } from './deps'
import { findCharacterbyIdwithCache, runCurrentChatFunction, throwError } from './helpers'
import { createPromptInfo } from './promptInfo'
import { CONTINUE, finishWith, type Stage } from './stage'

// 원본: reference/src/ts/process/index.svelte.ts:108-346
// 원본 238-249 의 다중 사용자 방 확인(connectionOpen, peerSafeCheck, peerSync)은 제외 기능이라 옮기지 않았다.
export const prepare: Stage = async (state, deps) => {
    const db = deps.db
    const stores = deps.stores

    stores.chatProcessStage.set(0)

    let isDoing = stores.doingChat.get()

    if(isDoing){
        if(state.chatProcessIndex === -1){
            return finishWith(false)
        }
    }
    stores.doingChat.set(true)

    if(state.chatProcessIndex === -1 && db.presetChain){
        applyPresetChain(deps)
    }

    db.statics.messages += 1
    state.selectedChar = stores.selectedCharID.get()
    const nowChatroom = db.characters[state.selectedChar]
    state.nowChatroom = nowChatroom
    nowChatroom.lastInteraction = deps.clock.now()
    state.selectedChat = nowChatroom.chatPage
    nowChatroom.chats[nowChatroom.chatPage].message = nowChatroom.chats[nowChatroom.chatPage].message.map((v) => {
        v.chatId = v.chatId ?? deps.ids.uuid()
        return v
    })

    state.promptInfo = createPromptInfo(deps)

    let caculatedChatTokens = 0
    if(db.aiModel.startsWith('gpt')){
        caculatedChatTokens += 5
    }
    else{
        caculatedChatTokens += 3
    }

    if(nowChatroom.type === 'group'){
        if(state.chatProcessIndex === -1){
            return finishWith(await sendToGroupMembers(state, deps, nowChatroom, caculatedChatTokens))
        }
        else{
            state.currentChar = findCharacterbyIdwithCache(state, deps, nowChatroom.characters[state.chatProcessIndex])
            if(!state.currentChar){
                throwError(state, deps, `cannot find character: ${nowChatroom.characters[state.chatProcessIndex]}`)
                return finishWith(false)
            }
        }
    }
    else{
        state.currentChar = nowChatroom
    }

    let chatAdditonalTokens = state.arg.chatAdditonalTokens ?? caculatedChatTokens
    state.tokenizer = deps.createChatTokenizer(chatAdditonalTokens, db.aiModel.startsWith('gpt') ? 'noName' : 'name')
    state.currentChat = runCurrentChatFunction(state, deps, nowChatroom.chats[state.selectedChat])
    nowChatroom.chats[state.selectedChat] = state.currentChat
    state.maxContextTokens = db.maxContext

    return CONTINUE
}

// 원본: reference/src/ts/process/index.svelte.ts:221-236 (프리셋 체인: 쉼표로 나눈 이름 중 하나를 무작위로 골라 그 프리셋으로 바꾼다)
function applyPresetChain(deps: SendChatDeps): void {
    const db = deps.db
    const names = db.presetChain.split(',').map((v) => v.trim())
    const randomSelect = Math.floor(deps.random.random() * names.length)
    const ele = names[randomSelect]

    const findId = db.botPresets.findIndex((v) => {
        return v.name === ele
    })

    if(findId === -1){
        deps.dialog.alertToast(`Cannot find preset: ${ele}`)
    }
    else{
        changeToPreset(db, findId, true)
    }
}
