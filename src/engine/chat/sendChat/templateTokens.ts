// 프롬프트 틀(또는 틀이 없을 때 unformated 전체)에 든 글의 토큰 수를 currentTokens 에 더한다.
// 원본 reference/src/ts/process/index.svelte.ts:676-829. 조립 단계가 같은 틀을 돌며 실제 글을 만드는 것과 짝이다.
import type { OpenAIChat } from '../../../domain/chat'
import { safeStructuredClone } from '../../../shared/clone'
import type { SendChatDeps } from './deps'
import { applyPromptBlockRole, convertPromptRole, getDescriptionPrompts, positionParser } from './promptBlocks'
import { prebuiltAssetCommand } from './prebuiltAssetCommand'
import type { SendChatState } from './state'
import { systemizeChat } from './systemizeChat'

// 원본: reference/src/ts/process/index.svelte.ts:676-829
export async function countPromptTokens(state: SendChatState, deps: SendChatDeps): Promise<void> {
    const db = deps.db
    const currentChar = state.currentChar
    const unformated = state.unformated
    const tokenizer = state.tokenizer
    const promptTemplate = state.promptTemplate
    const usingPromptTemplate = state.usingPromptTemplate

    if(promptTemplate){
        const template = promptTemplate

        // 원본: reference/src/ts/process/index.svelte.ts:679-684
        async function tokenizeChatArray(chats:OpenAIChat[]){
            for(const chat of chats){
                const tokens = await tokenizer.tokenizeChat(chat)
                state.currentTokens += tokens
            }
        }

        for(const card of template){
            switch(card.type){
                case 'persona':{
                    let pmt = safeStructuredClone(unformated.personaPrompt)
                    applyPromptBlockRole(deps, pmt, card.role2)
                    if(card.innerFormat && pmt.length > 0){
                        for(let i=0;i<pmt.length;i++){
                            pmt[i].content = deps.parseCbs(positionParser(state, deps, card.innerFormat,card.type), {chara: currentChar}).replace('{{slot}}', pmt[i].content)
                        }
                    }

                    await tokenizeChatArray(pmt)
                    break
                }
                case 'description':{
                    let pmt = getDescriptionPrompts(state, deps, card.role2)
                    if(card.innerFormat && pmt.length > 0){
                        for(let i=0;i<pmt.length;i++){
                            pmt[i].content = deps.parseCbs(positionParser(state, deps, card.innerFormat,card.type), {chara: currentChar}).replace('{{slot}}', pmt[i].content)
                        }
                    }

                    await tokenizeChatArray(pmt)
                    break
                }
                case 'authornote':{
                    let pmt = safeStructuredClone(unformated.authorNote)
                    applyPromptBlockRole(deps, pmt, card.role2)
                    if(card.innerFormat && pmt.length > 0){
                        for(let i=0;i<pmt.length;i++){
                            pmt[i].content = deps.parseCbs(positionParser(state, deps, card.innerFormat,card.type), {chara: currentChar}).replace('{{slot}}', pmt[i].content || card.defaultText || '')
                        }
                    }

                    await tokenizeChatArray(pmt)
                    break
                }
                case 'lorebook':{
                    await tokenizeChatArray(unformated.lorebook)
                    break
                }
                case 'postEverything':{
                    await tokenizeChatArray(unformated.postEverything)
                    if(usingPromptTemplate && db.promptSettings.postEndInnerFormat){
                        await tokenizeChatArray([{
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

                    await tokenizeChatArray([prompt])
                    break
                }
                case 'chatML':{
                    // 원본은 null 이면 for-of 에서 오류가 난다(그대로 둔다)
                    let prompts = deps.parseChatML(card.text)
                    await tokenizeChatArray(prompts as OpenAIChat[])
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
                    await tokenizeChatArray(chats)
                    break
                }
                case 'memory':{
                    state.supaMemoryCardUsed = true
                    break
                }
                case 'cache':{
                    state.hasCachePoint = true
                    break
                }
            }
        }
    }
    else{
        const all = unformated as unknown as { [key: string]: OpenAIChat[] }
        for(const key in all){
            const chats = all[key]
            for(const chat of chats){
                state.currentTokens += await tokenizer.tokenizeChat(chat)
            }
        }
    }
}
