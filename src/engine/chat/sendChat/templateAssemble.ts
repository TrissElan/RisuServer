// 프롬프트 틀(promptTemplate)의 항목을 차례로 돌며 요청용 글(state.formated)을 만든다.
// 원본 reference/src/ts/process/index.svelte.ts:1271-1462. 토큰 세기(templateTokens.ts)가 같은 틀을 도는 것과 짝이다.
import type { OpenAIChat } from '../../../domain/chat'
import type { PromptItem } from '../../../domain/prompt'
import { safeStructuredClone } from '../../../shared/clone'
import type { SendChatDeps } from './deps'
import { prebuiltAssetCommand } from './prebuiltAssetCommand'
import {
    applyPromptBlockRole, convertPromptRole, getDescriptionPrompts, positionParser,
} from './promptBlocks'
import { pushPromptInfoBody, pushPrompts } from './pushPrompts'
import type { SendChatState } from './state'
import { systemizeChat } from './systemizeChat'

// 원본: reference/src/ts/process/index.svelte.ts:1271-1462
export function assembleByTemplate(state: SendChatState, deps: SendChatDeps, template: PromptItem[]): void {
    const db = deps.db
    const currentChar = state.currentChar
    const unformated = state.unformated
    const usingPromptTemplate = state.usingPromptTemplate
    const keepPromptText = () => db.promptInfoInsideChat && db.promptTextInfoInsideChat

    for(const card of template){
        switch(card.type){
            case 'persona':{
                let pmt = safeStructuredClone(unformated.personaPrompt)
                applyPromptBlockRole(deps, pmt, card.role2)
                if(card.innerFormat && pmt.length > 0){
                    for(let i=0;i<pmt.length;i++){
                        pmt[i].content = deps.parseCbs(positionParser(state, deps, card.innerFormat,card.type), {chara: currentChar}).replace('{{slot}}', pmt[i].content)

                        if(keepPromptText()){
                            pushPromptInfoBody(deps, pmt[i].role, card.innerFormat, state.promptBodyformatedForChatStore)
                        }
                    }
                }

                pushPrompts(state, deps, pmt)
                break
            }
            case 'description':{
                let pmt = getDescriptionPrompts(state, deps, card.role2)
                if(card.innerFormat && pmt.length > 0){
                    for(let i=0;i<pmt.length;i++){
                        pmt[i].content = deps.parseCbs(positionParser(state, deps, card.innerFormat,card.type), {chara: currentChar}).replace('{{slot}}', pmt[i].content)

                        if(keepPromptText()){
                            pushPromptInfoBody(deps, pmt[i].role, card.innerFormat, state.promptBodyformatedForChatStore)
                        }
                    }
                }

                pushPrompts(state, deps, pmt)
                break
            }
            case 'authornote':{
                let pmt = safeStructuredClone(unformated.authorNote)
                applyPromptBlockRole(deps, pmt, card.role2)
                if(card.innerFormat && pmt.length > 0){
                    for(let i=0;i<pmt.length;i++){
                        pmt[i].content = deps.parseCbs(positionParser(state, deps, card.innerFormat,card.type), {chara: currentChar}).replace('{{slot}}', pmt[i].content || card.defaultText || '')

                        if(keepPromptText()){
                            pushPromptInfoBody(deps, pmt[i].role, card.innerFormat, state.promptBodyformatedForChatStore)
                        }
                    }
                }

                pushPrompts(state, deps, pmt)
                break
            }
            case 'lorebook':{
                pushPrompts(state, deps, unformated.lorebook)
                break
            }
            case 'postEverything':{
                pushPrompts(state, deps, unformated.postEverything)
                if(usingPromptTemplate && db.promptSettings.postEndInnerFormat){
                    pushPrompts(state, deps, [{
                        role: 'system',
                        content: db.promptSettings.postEndInnerFormat
                    }])
                }
                break
            }
            case 'plain':
            case 'jailbreak':
            case 'cot':{
                if((!db.jailbreakToggle) && (card.type === 'jailbreak')){
                    continue
                }
                if((!db.chainOfThought) && (card.type === 'cot')){
                    continue
                }

                const posType = card.type === 'plain' ? card.type2 : card.type
                let content = positionParser(state, deps, card.text, posType)

                if(card.type2 === 'globalNote'){
                    if(currentChar.replaceGlobalNote){
                        content = positionParser(state, deps, currentChar.replaceGlobalNote, posType).replaceAll('{{original}}', content)
                    }
                    if(currentChar.prebuiltAssetCommand && !card.text.includes('{{//@customimageinstruction}}')){
                        content += prebuiltAssetCommand
                    }
                    content = (deps.parseCbs(content, {chara: currentChar, role: card.role}))
                }
                else if(card.type2 === 'main'){
                    content = (deps.parseCbs(content, {chara: currentChar, role: card.role}))
                }
                else{
                    content = deps.parseCbs(content, {chara: currentChar, role: card.role})
                }

                const prompt:OpenAIChat ={
                    role: convertPromptRole[card.role],
                    content: content
                }

                if(keepPromptText() && card.type2 !== 'globalNote'){
                    pushPromptInfoBody(deps, prompt.role, prompt.content, state.promptBodyformatedForChatStore)
                }

                pushPrompts(state, deps, [prompt])
                break
            }
            case 'chatML':{
                // 원본은 null 이면 pushPrompts 의 for-of 에서 오류가 난다(그대로 둔다)
                let prompts = deps.parseChatML(card.text)
                pushPrompts(state, deps, prompts as OpenAIChat[])
                break
            }
            case 'chat':{
                let start = card.rangeStart
                let end = (card.rangeEnd === 'end') ? unformated.chats.length : card.rangeEnd
                if(start === -1000){
                    start = 0
                    end = unformated.chats.length
                }
                if(start < 0){
                    start = unformated.chats.length + start
                    if(start < 0){
                        start = 0
                    }
                }
                if(end < 0){
                    end = unformated.chats.length + end
                    if(end < 0){
                        end = 0
                    }
                }

                if(start >= end){
                    break
                }

                let chats = unformated.chats.slice(start, end)
                if(usingPromptTemplate && db.promptSettings.sendChatAsSystem && (!card.chatAsOriginalOnSystem)){
                    chats = systemizeChat(chats)
                }
                pushPrompts(state, deps, chats)

                if(db.automaticCachePoint && !state.hasCachePoint){
                    let pointer = state.formated.length - 1
                    let depthRemaining = 3
                    while(pointer >= 0){
                        if(depthRemaining === 0){
                            break
                        }
                        if(state.formated[pointer].role === 'user'){
                            state.formated[pointer].cachePoint = true
                            depthRemaining--
                        }
                        pointer--
                    }
                }
                break
            }
            case 'memory':{
                let pmt = safeStructuredClone(state.memories)
                applyPromptBlockRole(deps, pmt, card.role2)
                if(card.innerFormat && pmt.length > 0){
                    for(let i=0;i<pmt.length;i++){
                        pmt[i].content = deps.parseCbs(card.innerFormat, {chara: currentChar}).replace('{{slot}}', pmt[i].content)

                        if(keepPromptText()){
                            pushPromptInfoBody(deps, pmt[i].role, card.innerFormat, state.promptBodyformatedForChatStore)
                        }
                    }
                }

                pushPrompts(state, deps, pmt)
                break
            }
            case 'cache':{
                let pointer = state.formated.length - 1
                let depthRemaining = card.depth
                while(pointer >= 0){
                    if(depthRemaining === 0){
                        break
                    }
                    if(state.formated[pointer].role === card.role || card.role === 'all'){
                        state.formated[pointer].cachePoint = true
                        depthRemaining--
                    }
                    pointer--
                }
                break
            }
        }
    }
}
