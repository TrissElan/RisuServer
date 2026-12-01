// 조립 단계. 원본 reference/src/ts/process/index.svelte.ts:1219-1546
// unformated 의 재료를 틀(또는 formatingOrder)에 따라 요청용 글(formated)로 합치고, 토큰을 다시 확인한다.
import type { OpenAIChat } from '../../../domain/chat'
import { safeStructuredClone } from '../../../shared/clone'
import { pushPrompts } from './pushPrompts'
import { CONTINUE, finishWith, type Stage } from './stage'
import { assembleByTemplate } from './templateAssemble'
import { fillGenerationInfo, recheckTokens } from './tokenRecheck'

// 원본: reference/src/ts/process/index.svelte.ts:1219-1546
export const assemble: Stage = async (state, deps) => {
    const db = deps.db
    const currentChar = state.currentChar
    const unformated = state.unformated

    //make into one

    state.formated = []
    const formatOrder = safeStructuredClone(db.formatingOrder) as string[]
    if(formatOrder){
        formatOrder.push('postEverything')
    }

    //continue chat model
    if(state.arg.continue && (db.aiModel.startsWith('claude') || db.aiModel.startsWith('gpt') || db.aiModel.startsWith('openrouter') || db.aiModel.startsWith('reverse_proxy'))){
        unformated.postEverything.push({
            role: 'system',
            content: '[Continue the last response]'
        })
    }

    state.promptBodyformatedForChatStore = []

    if(state.promptTemplate){
        assembleByTemplate(state, deps, state.promptTemplate)
    }
    else{
        for(let i=0;i<formatOrder.length;i++){
            const cha = (unformated as unknown as { [key: string]: OpenAIChat[] })[formatOrder[i]]
            pushPrompts(state, deps, cha)
        }
    }


    state.formated = state.formated.map((v) => {
        v.content = v.content.trim()
        return v
    })

    if(db.promptInfoInsideChat && db.promptTextInfoInsideChat){
        state.promptBodyformatedForChatStore = state.promptBodyformatedForChatStore.map((v) => {
            v.content = v.content.trim()
            return v
        })
    }


    if(currentChar.depth_prompt && currentChar.depth_prompt.prompt && currentChar.depth_prompt.prompt.length > 0){
        //depth_prompt
        const depthPrompt = currentChar.depth_prompt
        state.formated.splice(state.formated.length - depthPrompt.depth, 0, {
            role: 'system',
            content: deps.parseCbs(depthPrompt.prompt, {chara: currentChar})
        })
    }

    state.formated = await deps.runLuaEditTrigger(currentChar, 'editRequest', state.formated)

    if(db.promptInfoInsideChat && db.promptTextInfoInsideChat){
        state.promptBodyformatedForChatStore = await deps.runLuaEditTrigger(currentChar, 'editRequest', state.promptBodyformatedForChatStore)
        state.promptInfo.promptText = state.promptBodyformatedForChatStore
    }

    //token rechecking
    if(!(await recheckTokens(state, deps))){
        return finishWith(false)
    }

    //estimate tokens
    fillGenerationInfo(state, deps)

    return CONTINUE
}
