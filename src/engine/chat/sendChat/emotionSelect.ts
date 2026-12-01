// 응답 글로 감정 고르기. 원본 reference/src/ts/process/index.svelte.ts:1991-2170 (viewScreen 이 'emotion' 일 때)
// 임베딩으로 고르거나(emotionProcesser === 'embedding'), 감정 단어 목록을 AI 에 주고 한 단어를 받아 고른다.
import type { OpenAIChat } from '../../../domain/chat'
import { localeLowerCase } from '../../../shared/locale'
import type { SendChatDeps } from './deps'
import { loadEmotionHistory, pushEmotion } from './emotionHistory'
import { throwError } from './helpers'
import { finishWith, type StageOutcome } from './stage'
import type { SendChatState } from './state'

// 원본: reference/src/ts/process/index.svelte.ts:1992-2168
// 돌려주는 값은 원본이 이 자리에서 `return true` 하던 자리들이다(모든 길이 true 로 끝난다. 시간 기록은 거치지 않는다).
export async function selectEmotion(state: SendChatState, deps: SendChatDeps): Promise<StageOutcome> {
    const db = deps.db
    const currentChar = state.currentChar
    const abortSignal = state.abortSignal
    const result = state.result

    let currentEmotion = currentChar.emotionImages
    let emotionList = currentEmotion.map((a) => {
        return a[0]
    })
    const history = loadEmotionHistory(deps, currentChar)
    const tempEmotion = history.tempEmotion

    if(db.emotionProcesser === 'embedding'){
        const hypaProcesser = await deps.createScoredSimilarityIndex(emotionList.map((v) => 'emotion:' + v))
        let searched = (await hypaProcesser.similaritySearchScored(result)).map((v) => {
            v[0] = v[0].replace("emotion:",'')
            return v
        })

        //give panaltys
        for(let i =0;i<tempEmotion.length;i++){
            const emo = tempEmotion[i]
            //give panalty index
            const index = searched.findIndex((v) => {
                return v[0] === emo[0]
            })

            const modifier = ((5 - ((tempEmotion.length - (i + 1))))) / 200

            if(index !== -1){
                searched[index][1] -= modifier
            }
        }

        //make a sorted array by score
        const emoresult = searched.sort((a,b) => {
            return b[1] - a[1]
        }).map((v) => {
            return v[0]
        })

        for(const emo of currentEmotion){
            if(emo[0] === emoresult[0]){
                pushEmotion(deps, currentChar, history, emo)
                break
            }
        }

        return finishWith(true)
    }

    function shuffleArray(array:string[]) {
        for (let i = array.length - 1; i > 0; i--) {
            const j = Math.floor(deps.random.random() * (i + 1));
            [array[i], array[j]] = [array[j], array[i]];
        }
        return array
    }

    let emobias:{[key:number]:number} = {}

    for(const emo of emotionList){
        const tokens = await deps.tokenizeNum(emo)
        for(const token of tokens){
            emobias[token] = 10
        }
    }

    for(let i =0;i<tempEmotion.length;i++){
        const emo = tempEmotion[i]

        const tokens = await deps.tokenizeNum(emo[0])
        const modifier = 20 - ((tempEmotion.length - (i + 1)) * (20/4))

        for(const token of tokens){
            emobias[token] -= modifier
            if(emobias[token] < -100){
                emobias[token] = -100
            }
        }
    }

    const promptbody:OpenAIChat[] = [
        {
            role:'system',
            content: `${db.emotionPrompt2 || "From the list below, choose a word that best represents a character's outfit description, action, or emotion in their dialogue. Prioritize selecting words related to outfit first, then action, and lastly emotion. Print out the chosen word."}\n\n list: ${shuffleArray(emotionList).join(', ')} \noutput only one word.`
        },
        {
            role: 'user',
            content: `"Good morning, Master! Is there anything I can do for you today?"`
        },
        {
            role: 'assistant',
            content: 'happy'
        },
        {
            role: 'user',
            content: result
        },
    ]

    const rq = await deps.requestChatData({
        formated: promptbody,
        bias: emobias,
        currentChar: currentChar,
        maxTokens: 30,
    }, 'emotion', abortSignal)

    if(rq.type === 'fail'){
        if(abortSignal.aborted){
            return finishWith(true)
        }
        throwError(state, deps, rq.result)
        return finishWith(true)
    }
    if(rq.type === 'streaming' || rq.type === 'multiline'){
        if(abortSignal.aborted){
            return finishWith(true)
        }
        throwError(state, deps, 'Unexpected response type')
        return finishWith(true)
    }
    else{
        emotionList = currentEmotion.map((a) => {
            return a[0]
        })
        try {
            const emotion:string = localeLowerCase(rq.result.replace(/ |\n/g,'').trim(), deps.clientInfo.language)
            let emotionSelected = false
            for(const emo of currentEmotion){
                if(emo[0] === emotion){
                    pushEmotion(deps, currentChar, history, emo)
                    emotionSelected = true
                    break
                }
            }
            if(!emotionSelected){
                for(const emo of currentEmotion){
                    if(emotion.includes(emo[0])){
                        pushEmotion(deps, currentChar, history, emo)
                        emotionSelected = true
                        break
                    }
                }
            }
            if(!emotionSelected && emotionList.includes('neutral')){
                const emo = currentEmotion[emotionList.indexOf('neutral')]
                pushEmotion(deps, currentChar, history, emo)
                emotionSelected = true
            }
        } catch (error) {
            throwError(state, deps, deps.language.errors.httpError + `${error}`)
            return finishWith(true)
        }
    }

    return finishWith(true)
}
