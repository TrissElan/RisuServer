// 채팅과 채팅 변수 API. Lua 에 선언하는 함수의 인자 순서, 동기/비동기, 반환 모양, throw 하는 값이 원본과 같아야 한다.
import type { Message } from '../../../domain/chat'
import type { LuaApiScope, LuaDeclare } from './scope'

// 원본: reference/src/ts/process/scriptings.ts:111-311,759-761,1016-1091
export function declareChatApi(declare: LuaDeclare, scope: LuaApiScope): void {
    const { state, keys } = scope
    const safe = (id: string) => keys.safe.has(id)

    declare('getChatVar', (id: string, key: string) => {
        return state.getVar!(key)
    })
    declare('setChatVar', (id: string, key: string, value: string) => {
        if (!keys.safe.has(id) && !keys.editDisplay.has(id)) {
            return
        }
        state.setVar!(key, value)
    })
    declare('setChatVarChanged', (id: string, key: string, value: string) => {
        if (!keys.safe.has(id) && !keys.editDisplay.has(id)) {
            return
        }
        if (state.setVar!(key, value) === true) {
            return true
        }
    })
    declare('getGlobalVar', (id: string, key: string) => {
        return state.env!.getGlobalChatVar(key)
    })
    declare('stopChat', (id: string) => {
        if (!safe(id)) {
            return
        }
        scope.creation.flags.stopSending = true
    })

    declare('getChatMain', (id: string, index: number) => {
        const chat = state.chat!.message.at(index)
        if (!chat) {
            return JSON.stringify(null)
        }
        const data = {
            role: chat.role,
            data: chat.data,
            time: chat.time ?? 0,
            chatId: chat.chatId,
        }
        return JSON.stringify(data)
    })

    declare('getChatData', (id: string, index: number) => {
        const chat = state.chat!.message.at(index)
        return chat?.data ?? ''
    })

    declare('getChatRole', (id: string, index: number) => {
        const chat = state.chat!.message.at(index)
        return chat?.role ?? ''
    })

    declare('getRecentChatsMain', (id: string, count: number) => {
        const chats = state.chat!.message
        const safeCount = Math.max(0, Math.floor(count || 0))
        const start = Math.max(0, chats.length - safeCount)
        return JSON.stringify(chats.slice(start).map((v) => ({
            role: v.role,
            data: v.data,
            time: v.time ?? 0,
            chatId: v.chatId,
        })))
    })

    declare('setChat', (id: string, index: number, value: string) => {
        if (!safe(id)) {
            return
        }
        const message = state.chat!.message?.at(index)
        if (message) {
            message.data = value ?? ''
            state.env!.onMutated?.('chat')
        }
    })
    declare('setChatRole', (id: string, index: number, value: string) => {
        if (!safe(id)) {
            return
        }
        const message = state.chat!.message?.at(index)
        if (message) {
            message.role = value === 'user' ? 'user' : 'char'
            state.env!.onMutated?.('chat')
        }
    })
    declare('cutChat', (id: string, start: number, end: number) => {
        if (!safe(id)) {
            return
        }
        state.chat!.message = state.chat!.message.slice(start, end)
        state.env!.onMutated?.('chat')
    })
    declare('removeChat', (id: string, index: number) => {
        if (!safe(id)) {
            return
        }
        state.chat!.message.splice(index, 1)
        state.env!.onMutated?.('chat')
    })
    declare('addChat', (id: string, role: string, value: string) => {
        if (!safe(id)) {
            return
        }
        const roleData: 'user' | 'char' = role === 'user' ? 'user' : 'char'
        state.chat!.message.push({ role: roleData, data: value ?? '' })
        state.env!.onMutated?.('chat')
    })
    declare('insertChat', (id: string, index: number, role: string, value: string) => {
        if (!safe(id)) {
            return
        }
        const roleData: 'user' | 'char' = role === 'user' ? 'user' : 'char'
        state.chat!.message.splice(index, 0, { role: roleData, data: value ?? '' })
        state.env!.onMutated?.('chat')
    })

    declare('getChatLength', (id: string) => {
        return state.chat!.message.length
    })

    declare('getFullChatMain', (id: string) => {
        const data = JSON.stringify(state.chat!.message.map((v) => {
            return {
                role: v.role,
                data: v.data,
                time: v.time ?? 0,
                chatId: v.chatId,
            }
        }))
        return data
    })

    declare('setFullChatMain', (id: string, value: string) => {
        if (!safe(id)) {
            return
        }
        const realValue = JSON.parse(value)
        const byChatId = new Map<string, Message>()
        for (const message of state.chat!.message) {
            if (message.chatId) {
                byChatId.set(message.chatId, message)
            }
        }

        state.chat!.message = realValue.map((v: any) => {
            const role: 'user' | 'char' = v.role === 'user' ? 'user' : 'char'
            const data = v.data ?? ''
            const original = byChatId.get(v.chatId)
            if (!original) {
                return { role, data }
            }
            byChatId.delete(v.chatId)
            original.role = role
            original.data = data
            return original
        })
        state.env!.onMutated?.('chat')
    })

    declare('getAuthorsNote', (id: string) => {
        return state.chat?.note ?? ''
    })

    // 원본은 getCharacterLastMessage, getUserLastMessage 를 두 번씩 선언한다(1016-1053, 1055-1091). 내용이 같아 한 번만 선언한다.
    declare('getCharacterLastMessage', (id: string) => {
        const chat = state.chat
        if (!chat) {
            return ''
        }

        const env = state.env!
        const selchar = env.db.characters[env.selectedCharID]

        let pointer = chat.message.length - 1
        while (pointer >= 0) {
            if (chat.message[pointer].role === 'char') {
                const messageData = chat.message[pointer].data
                return messageData
            }
            pointer--
        }

        return (selchar as any).firstMessage
    })

    declare('getUserLastMessage', (id: string) => {
        const chat = state.chat
        if (!chat) {
            return ''
        }

        let pointer = chat.message.length - 1
        while (pointer >= 0) {
            if (chat.message[pointer].role === 'user') {
                const messageData = chat.message[pointer].data
                return messageData
            }
            pointer--
        }

        return ''
    })
}
