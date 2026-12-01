import type { OpenAIChat } from '../../../../domain/chat'
import { LLMFlags } from '../../../../domain/llm'
import type { LLMModel } from '../../catalog/types'
import type { RequestSettings } from '../deps'

// reformater 가 읽는 설정. 원본: getDatabase() 의 같은 이름 필드
export type ReformaterSettings = Pick<RequestSettings, 'systemContentReplacement' | 'systemRoleReplacement'>

export interface ReformaterOptions {
    // 참이면 대화 중간에 섞인 system 메시지까지 모두 꺼내 맨 앞 system 메시지 하나로 합친다.
    mergeSystemPromptsToTop?: boolean
}

// 원본: reference/src/ts/process/request/request.ts:348-432
export function reformater(
    db: ReformaterSettings,
    formated:OpenAIChat[],
    modelInfo:LLMModel|LLMFlags[],
    options: ReformaterOptions = {},
){

    const flags = Array.isArray(modelInfo) ? modelInfo : modelInfo.flags

    let systemPrompt:OpenAIChat|null = null

    if (options.mergeSystemPromptsToTop) {
        const rest: OpenAIChat[] = []
        for (const msg of formated) {
            if (msg.role === 'system') {
                if (systemPrompt) {
                    systemPrompt.content += '\n\n' + msg.content
                }
                else {
                    systemPrompt = { ...msg }
                }
            }
            else {
                rest.push(msg)
            }
        }
        formated = rest
    }
    else if(!flags.includes(LLMFlags.hasFullSystemPrompt)){
        if(flags.includes(LLMFlags.hasFirstSystemPrompt)){
            while(formated[0].role === 'system'){
                if(systemPrompt){
                    systemPrompt.content += '\n\n' + formated[0].content
                }
                else{
                    systemPrompt = formated[0]
                }
                formated = formated.slice(1)
            }
        }

        for(let i=0;i<formated.length;i++){
            if(formated[i].role === 'system'){
                formated[i].content = db.systemContentReplacement ? db.systemContentReplacement.replace('{{slot}}', formated[i].content) : `system: ${formated[i].content}`
                formated[i].role = (db.systemRoleReplacement || 'user') as OpenAIChat['role']
            }
        }
    }

    if(flags.includes(LLMFlags.requiresAlternateRole)){
        let newFormated:OpenAIChat[] = []
        for(let i=0;i<formated.length;i++){
            const m = formated[i]
            if(newFormated.length === 0){
                newFormated.push(m)
                continue
            }

            if(newFormated[newFormated.length-1].role === m.role){

                newFormated[newFormated.length-1].content += '\n' + m.content

                if(m.multimodals){
                    if(!newFormated[newFormated.length-1].multimodals){
                        newFormated[newFormated.length-1].multimodals = []
                    }
                    newFormated[newFormated.length-1].multimodals!.push(...m.multimodals)
                }

                if(m.thoughts){
                    if(!newFormated[newFormated.length-1].thoughts){
                        newFormated[newFormated.length-1].thoughts = []
                    }
                    newFormated[newFormated.length-1].thoughts!.push(...m.thoughts)
                }

                if(m.cachePoint){
                    if(!newFormated[newFormated.length-1].cachePoint){
                        newFormated[newFormated.length-1].cachePoint = true
                    }
                }

                continue
            }
            else{
                newFormated.push(m)
            }
        }
        formated = newFormated
    }

    if(flags.includes(LLMFlags.mustStartWithUserInput)){
        if(formated.length === 0 || formated[0].role !== 'user'){
            formated.unshift({
                role: 'user',
                content: ' '
            })
        }
    }

    if(systemPrompt){
        formated.unshift(systemPrompt)
    }

    return formated
}
