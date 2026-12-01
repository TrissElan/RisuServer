import type { OpenAIChat } from '../../domain/chat'
import type { character } from '../../domain/character'
import type { ClientInfo } from '../../ports/clientInfo'
import type { RisuChatParser } from '../contracts/cbs'
import { localeLowerCase } from '../../shared/locale'

// 예시 메시지 변환이 바깥에서 받는 것
export interface ExampleMessageContext {
    // 원본: risuChatParser (CBS 해석)
    chatParser: RisuChatParser
    // 원본의 소문자 변환은 브라우저의 언어 설정을 따랐다. ClientInfo.language 로 같은 값을 계산한다.
    client: Pick<ClientInfo, 'language'>
}

// 원본: reference/src/ts/process/exampleMessages.ts:5-67
export function exampleMessage(ctx:ExampleMessageContext, char:character, userName:string):OpenAIChat[]{
    if(char.exampleMessage === ''){
        return []
    }

    const messages = char.exampleMessage.split('\n')
    let result:OpenAIChat[] = []
    let currentMessage:OpenAIChat|null = null

    function add(){
        if(currentMessage){
            result.push(currentMessage)
        }
    }

    for(const mes of messages){
        const trimed = mes.trim()
        // 원본: reference/src/ts/process/exampleMessages.ts:22
        const lowered = localeLowerCase(trimed, ctx.client.language)


        if(lowered === '<start>'){
            add()
            result.push({
                role: "system",
                content: '[Start a new chat]',
                memo: "NewChatExample",
            })
            currentMessage = null
        }
        else if(lowered.startsWith('{{char}}:')  || lowered.startsWith('<bot>:') || lowered.startsWith(`${char.name}:`)){
            add()
            currentMessage = {
                role: "assistant",
                content: trimed.split(':', 2)[1].trimStart(),
                name: 'example_assistant'
            }
        }
        else if(lowered.startsWith('{{user}}:') || lowered.startsWith('<user>:')){
            add()
            currentMessage = {
                role: "user",
                content: trimed.split(':', 2)[1].trimStart(),
                name: 'example_user'
            }
        }
        else{
            if(currentMessage){
                (currentMessage as OpenAIChat).content += "\n" + trimed
            }
        }
    }
    add()

    result = result.map((r) => {
        return {
            role: r.role,
            content: ctx.chatParser(r.content, {chara: char}),
            name: r.name,
            memo: r.memo
        }
    })

    return result
}
