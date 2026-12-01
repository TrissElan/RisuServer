import type { OpenAIChat } from '../../../domain/chat'

// 사용자·assistant 메시지를 system 으로 바꾸고 앞에 역할 이름을 붙인다. 받은 배열의 항목을 제자리에서 고친다.
// 원본: reference/src/ts/process/index.svelte.ts:2210-2226 (systemizeChat. 원본 805, 1408 에서 쓴다)
export function systemizeChat(chat: OpenAIChat[]): OpenAIChat[] {
    for(let i=0;i<chat.length;i++){
        if(chat[i].role === 'user' || chat[i].role === 'assistant'){
            const attr = chat[i].attr ?? []
            if(chat[i].name?.startsWith('example_')){
                chat[i].content = chat[i].name + ': ' + chat[i].content
            }
            else if(!attr.includes('nameAdded')){
                chat[i].content = chat[i].role + ': ' + chat[i].content
            }
            chat[i].role = 'system'
            delete chat[i].memo
            delete chat[i].name
        }
    }
    return chat
}
