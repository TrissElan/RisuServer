// 프롬프트 틀(promptTemplate)을 정하고, 틀이 없을 때 쓰는 main·jailbreak·globalNote 를 만든다.
import type { PromptItem } from '../../../domain/prompt'
import type { OpenAIChat } from '../../../domain/chat'
import { safeStructuredClone } from '../../../shared/clone'
import type { SendChatDeps } from './deps'
import type { SendChatState } from './state'

// 원본: reference/src/ts/process/index.svelte.ts:362-440
export function setupMainPrompts(state: SendChatState, deps: SendChatDeps): void {
    const db = deps.db
    const currentChar = state.currentChar
    const unformated = state.unformated

    let promptTemplate: PromptItem[] | undefined = safeStructuredClone(db.promptTemplate)
    const usingPromptTemplate = !!promptTemplate
    state.usingPromptTemplate = usingPromptTemplate
    if(promptTemplate){
        let hasPostEverything = false
        for(const card of promptTemplate){
            if(card.type === 'postEverything'){
                hasPostEverything = true
                break
            }
        }

        if(!hasPostEverything){
            promptTemplate.push({
                type: 'postEverything'
            })
        }
    }
    if(currentChar.utilityBot && (!(usingPromptTemplate && db.promptSettings.utilOverride))){
        promptTemplate = [
            {
              "type": "plain",
              "text": "",
              "role": "system",
              "type2": "main"
            },
            {
              "type": "description",
            },
            {
              "type": "lorebook",
            },
            {
              "type": "chat",
              "rangeStart": 0,
              "rangeEnd": "end"
            },
            {
              "type": "plain",
              "text": "",
              "role": "system",
              "type2": "globalNote"
            },
            {
                'type': "postEverything"
            }
        ]
    }
    state.promptTemplate = promptTemplate

    if((!currentChar.utilityBot) && (!promptTemplate)){
        const mainp = currentChar.systemPrompt?.replaceAll('{{original}}', db.mainPrompt) || db.mainPrompt


        function formatPrompt(data:string){
            if(!data.startsWith('@@')){
                data = "@@system\n" + data
            }
            const parts = data.split(/@@@?(user|assistant|system)\n/);

            // Initialize empty array for the chat objects
            const chatObjects: OpenAIChat[] = [];

            // Loop through the parts array two elements at a time
            for (let i = 1; i < parts.length; i += 2) {
              const role = parts[i] as 'user' | 'assistant' | 'system';
              const content = parts[i + 1]?.trim() || '';
              chatObjects.push({ role, content });
            }

            return chatObjects;
        }

        unformated.main.push(...formatPrompt(deps.parseCbs(mainp + ((db.additionalPrompt === '' || (!db.promptPreprocess)) ? '' : `\n${db.additionalPrompt}`), {chara: currentChar})))

        if(db.jailbreakToggle){
            unformated.jailbreak.push(...formatPrompt(deps.parseCbs(db.jailbreak, {chara: currentChar})))
        }

        unformated.globalNote.push(...formatPrompt(deps.parseCbs(currentChar.replaceGlobalNote?.replaceAll('{{original}}', db.globalNote) || db.globalNote, {chara:currentChar})))
    }
}
