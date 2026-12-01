// 요청에 실을 메시지 목록을 고르고, 첫 메시지와 시작 트리거를 처리한다.
import type { Chat, Message, OpenAIChat } from '../../../domain/chat'
import type { character } from '../../../domain/character'
import type { SendChatDeps } from './deps'
import type { SendChatState } from './state'

// 원본: reference/src/ts/process/index.svelte.ts:848-864 (makeMs)
// 끝에서부터 모으되, 끈 메시지(disabled: true)는 건너뛰고 'allBefore' 를 만나면 거기서 멈춘다(reseted).
export function makeMs(currentChat: Chat): { ms: Message[], reseted: boolean } {
    let mss:Message[] = []
    let msReseted = false
    for(let i=currentChat.message.length -1;i>=0;i--){
        const d = currentChat.message[i]
        if(d.disabled === true){
            continue
        }
        if(d.disabled === 'allBefore'){
            msReseted = true
            break
        }
        mss.unshift(d)
    }
    return { ms: mss, reseted: msReseted }
}

// 원본: reference/src/ts/process/index.svelte.ts:868-884 중 글을 만드는 부분
// 캐릭터 방의 첫 메시지를 assistant 메시지로 만든다. 토큰 세기와 목록에 넣는 일은 부르는 쪽이 한다.
export async function buildFirstMessageChat(state: SendChatState, deps: SendChatDeps): Promise<OpenAIChat> {
    const nowChatroom = state.nowChatroom as character
    const currentChat = state.currentChat
    const currentChar = state.currentChar

    const firstMsg = currentChat.fmIndex === -1 ? nowChatroom.firstMessage : nowChatroom.alternateGreetings[currentChat.fmIndex as number]

    const chat:OpenAIChat = {
        role: 'assistant',
        content: await (deps.processScript(nowChatroom,
            deps.parseCbs(firstMsg, {chara: currentChar}),
        'editprocess'))
    }

    if(state.usingPromptTemplate && deps.db.promptSettings.sendName){
        chat.content = `${currentChar.name}: ${chat.content}`
        chat.attr = ['nameAdded']
    }
    return chat
}

// 원본: reference/src/ts/storage/database.svelte.ts:778-782 (setCurrentChat)
// 지금 선택된 캐릭터의 현재 채팅 자리에 이 채팅을 넣는다.
export function setCurrentChat(deps: SendChatDeps, chat: Chat): void {
    const char = deps.db.characters[deps.stores.selectedCharID.get()]
    char.chats[char.chatPage] = chat
    deps.db.characters[deps.stores.selectedCharID.get()] = char
}
