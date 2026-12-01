// 채팅 변수와 전역 변수 읽기·쓰기.
import type { Database } from '../../domain/database'
import type { Chat } from '../../domain/chat'
import type { character, groupChat } from '../../domain/character'
import { parseKeyValue } from '../../shared/keyValue'

// 원본이 DBState.db 와 get(selectedCharID) 로 읽던 두 값.
export interface ChatVarContext {
    db: Database
    selectedCharID: number
}

// 원본: reference/src/ts/storage/database.svelte.ts:757-764 (getCharacterByIndex), 746-748 (getCurrentCharacter)
export function getCurrentCharacter(ctx: ChatVarContext): character | groupChat {
    if(!ctx.db.characters){
        ctx.db.characters = []
    }
    return ctx.db.characters[ctx.selectedCharID]
}

// 원본: reference/src/ts/storage/database.svelte.ts:773-776
export function getCurrentChat(ctx: ChatVarContext): Chat | undefined {
    const char = getCurrentCharacter(ctx)
    return char?.chats?.[char.chatPage]
}

// 원본: reference/src/ts/parser/chatVar.svelte.ts:6-26
export function getChatVar(ctx: ChatVarContext, key: string): string {
    const selectedChar = ctx.selectedCharID
    const char = ctx.db.characters[selectedChar] as character | undefined
    if(!char){
        return 'null'
    }
    const chat = char.chats[char.chatPage]
    chat.scriptstate ??= {}
    const state = (chat.scriptstate['$' + key])
    if(state === undefined || state === null){
        const defaultVariables = parseKeyValue(char.defaultVariables as string).concat(parseKeyValue(ctx.db.templateDefaultVariables))
        const findResult = defaultVariables.find((f) => {
            return f[0] === key
        })
        if(findResult){
            return findResult[1]
        }
        return 'null'
    }
    return state.toString()
}

// 원본: reference/src/ts/parser/chatVar.svelte.ts:28-40
export function setChatVar(ctx: ChatVarContext, key: string, value: string): boolean {
    const selectedChar = ctx.selectedCharID
    const chat = ctx.db.characters[selectedChar].chats[ctx.db.characters[selectedChar].chatPage]
    chat.scriptstate ??= {}

    const stateKey = '$' + key
    if(chat.scriptstate[stateKey] === value){
        return false
    }

    chat.scriptstate[stateKey] = value
    return true
}

// 원본: reference/src/ts/parser/chatVar.svelte.ts:42-46
export function getGLChatVar(ctx: ChatVarContext, key: string): string | undefined {
    const chat = getCurrentChat(ctx)
    return chat?.GLGlobalVariables?.[key]
}

// 원본: reference/src/ts/parser/chatVar.svelte.ts:48-56
export function setGLChatVar(ctx: ChatVarContext, key: string, value: string) {
    const chat = getCurrentChat(ctx)
    if(chat){
        chat.GLGlobalVariables ??= {}
        chat.GLGlobalVariables[key] = value
    }
}

// 원본: reference/src/ts/parser/chatVar.svelte.ts:58-64
export function getGlobalChatVar(ctx: ChatVarContext, key: string): string {
    const vt = getGLChatVar(ctx, key)
    if(vt !== 'null' && vt){
        return vt
    }
    return ctx.db.globalChatVariables[key] ?? 'null'
}

// 원본: reference/src/ts/parser/chatVar.svelte.ts:66-75
export function setGlobalChatVar(ctx: ChatVarContext, key: string, value: string) {
    if(getCurrentChat(ctx)?.useLocallySetGlobalVariables){
        setGLChatVar(ctx, key, value)
        return
    }
    else if(getGLChatVar(ctx, key) !== undefined){
        delete getCurrentChat(ctx)!.GLGlobalVariables![key]
    }
    ctx.db.globalChatVariables[key] = value
}

// 원본: reference/src/ts/parser/chatVar.svelte.ts:77-79
export function isLocallyHandledGlobalChatVar(ctx: ChatVarContext, key: string): boolean {
    return !!getGLChatVar(ctx, key)
}

// 원본: reference/src/ts/parser/chatVar.svelte.ts:81-87
export function removeLocallyHandledGlobalChatVar(ctx: ChatVarContext, key: string): boolean {
    if(getGLChatVar(ctx, key) !== undefined){
        delete getCurrentChat(ctx)!.GLGlobalVariables![key]
        return true
    }
    return false
}
