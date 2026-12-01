// sendChat 안쪽에서 단계들이 함께 쓰는 작은 함수들. 원본 sendChat 안에 중첩 정의돼 있던 것들이다.
import type { Chat, Message } from '../../../domain/chat'
import type { character } from '../../../domain/character'
import type { SendChatDeps } from './deps'
import type { SendChatState } from './state'

// 원본: reference/src/ts/process/index.svelte.ts:130-141 (findCharacterbyIdwithCache)
export function findCharacterbyIdwithCache(state: SendChatState, deps: SendChatDeps, id: string): character {
    const d = state.findCharCache[id]
    if(!!d){
        return d
    }
    else{
        const r = deps.findCharacterbyId(id)
        state.findCharCache[id] = r
        return r
    }
}

// 원본: reference/src/ts/process/index.svelte.ts:144-150 (runCurrentChatFunction)
export function runCurrentChatFunction(state: SendChatState, deps: SendChatDeps, chat: Chat): Chat {
    chat.message = chat.message.map((v) => {
        v.data = deps.parseCbs(v.data, {chara: state.currentChar, runVar: true})
        return v
    })
    return chat
}

// 원본: reference/src/ts/process/index.svelte.ts:152-157 (reformatContent. 두 갈래가 같은 값을 돌려준다)
export function reformatContent(state: SendChatState, data: string): string {
    if(state.chatProcessIndex === -1){
        return data.trim()
    }
    return data.trim()
}

// 원본: reference/src/ts/process/index.svelte.ts:159-210 (throwError)
// 'inlayErrorResponse' 설정이 꺼져 있으면 사용자에게 알리고, 켜져 있으면 마지막 응답 글에 오류 블록을 붙인다(마지막이 응답이 아니면 새 응답을 만든다).
export function throwError(state: SendChatState, deps: SendChatDeps, error: string): void {
    if(!deps.db?.inlayErrorResponse){
        deps.dialog.alertError(error)
        return
    }

    try{
        const db = deps.db

        // Prefer already-resolved selection, but fall back to current store/db pointers.
        const sc = state.selectedChar >= 0 ? state.selectedChar : deps.stores.selectedCharID.get()
        const charRoom = db.characters?.[sc]
        if(!charRoom){
            deps.dialog.alertError(error)
            return
        }
        const st = state.selectedChat >= 0 ? state.selectedChat : charRoom.chatPage
        const chatRoom = charRoom.chats?.[st]
        if(!chatRoom || !Array.isArray(chatRoom.message)){
            deps.dialog.alertError(error)
            return
        }

        const messages = chatRoom.message
        const last = messages[messages.length - 1]
        const suffix = `\n\`\`\`risuerror\n${error}\n\`\`\``

        if(last?.role === 'char'){
            last.data += suffix
            return
        }

        const m:Message = {
            role: 'char',
            data: `\`\`\`risuerror\n${error}\n\`\`\``,
            time: deps.clock.now(),
        }
        if(state.currentChar?.chaId){
            m.saying = state.currentChar.chaId
        }
        if(state.generationInfo){
            m.generationInfo = state.generationInfo
        }
        messages.push(m)
        return
    }
    catch(e){
        deps.logger.error(e)
        deps.dialog.alertError(error)
        return
    }
}
