// 작가 노트, 생각의 사슬, 캐릭터 설명, 페르소나, 감정·그림 안내문을 unformated 에 넣는다.
import { additionalInformations } from '../additionalInformations'
import type { SendChatDeps } from './deps'
import type { SendChatState } from './state'

// 원본: reference/src/ts/process/index.svelte.ts:442-496
export async function buildAuthorNoteAndDescription(state: SendChatState, deps: SendChatDeps): Promise<void> {
    const db = deps.db
    const currentChar = state.currentChar
    const currentChat = state.currentChat
    const unformated = state.unformated

    state.baseDescriptionPrompt = null
    state.beforeDescriptionPrompts = []
    state.afterDescriptionPrompts = []

    if(currentChat.note){
        unformated.authorNote.push({
            role: 'system',
            content: deps.parseCbs(currentChat.note, {chara: currentChar})
        })
    }
    else if(deps.getAuthorNoteDefaultText() !== ''){
        unformated.authorNote.push({
            role: 'system',
            content: deps.parseCbs(deps.getAuthorNoteDefaultText(), {chara: currentChar})
        })
    }

    if(db.chainOfThought && (!(state.usingPromptTemplate && db.promptSettings.customChainOfThought))){
        unformated.postEverything.push({
            role: 'system',
            content: `<instruction> - before respond everything, Think step by step as a ai assistant how would you respond inside <Thoughts> xml tag. this must be less than 5 paragraphs.</instruction>`
        })
    }

    {
        let description = deps.parseCbs((db.promptPreprocess ? db.descriptionPrefix: '') + currentChar.desc, {chara: currentChar})

        const additionalInfo = await additionalInformations({
            createSimilarityIndex: deps.createSimilarityIndex,
            getUserName: deps.getUserName,
        }, currentChar, currentChat)

        if(additionalInfo){
            description += '\n\n' + deps.parseCbs(additionalInfo, {chara:currentChar})
        }

        if(currentChar.personality){
            description += deps.parseCbs("\n\nDescription of {{char}}: " + currentChar.personality, {chara: currentChar})
        }

        if(currentChar.scenario){
            description += deps.parseCbs("\n\nCircumstances and context of the dialogue: " + currentChar.scenario, {chara: currentChar})
        }

        state.baseDescriptionPrompt = {
            role: 'system',
            content: description
        }
        unformated.description.push(state.baseDescriptionPrompt)

        if(state.nowChatroom.type === 'group'){
            const systemMsg = `[Write the next reply only as ${currentChar.name}]`
            unformated.postEverything.push({
                role: 'system',
                content: systemMsg
            })
        }
    }
}

// 원본: reference/src/ts/process/index.svelte.ts:560-580
export function buildPersonaAndViewScreenPrompts(state: SendChatState, deps: SendChatDeps): void {
    const currentChar = state.currentChar
    const unformated = state.unformated

    if(deps.db.personaPrompt){
        unformated.personaPrompt.push({
            role: 'system',
            content: deps.parseCbs(deps.getPersonaPrompt(), {chara: currentChar})
        })
    }

    if(currentChar.inlayViewScreen){
        if(currentChar.viewScreen === 'emotion'){
            unformated.postEverything.push({
                role: 'system',
                content: currentChar.newGenData!.emotionInstructions.replaceAll('{{slot}}', currentChar.emotionImages.map((v) => v[0]).join(', '))
            })
        }
        if(currentChar.viewScreen === 'imggen'){
            unformated.postEverything.push({
                role: 'system',
                content: currentChar.newGenData!.instructions
            })
        }
    }
}
