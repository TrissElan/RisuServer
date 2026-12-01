// 응답이 알려 준 감정 처리. 원본 reference/src/ts/process/index.svelte.ts:1965-1989
// AI 요청이 돌려준 special.emotion 이 캐릭터의 감정 그림에 있으면 감정 기록에 더하고 감정이 바뀌었다고 표시한다.
import { pushEmotion, loadEmotionHistory } from './emotionHistory'
import { CONTINUE, type Stage } from './stage'

// 원본: reference/src/ts/process/index.svelte.ts:1965-1989
export const emotionSpecial: Stage = async (state, deps) => {
    const req = state.req!
    const currentChar = state.currentChar

    if(req.special){
        if(req.special.emotion){
            let currentEmotion = currentChar.emotionImages

            const history = loadEmotionHistory(deps, currentChar)

            for(const emo of currentEmotion){
                if(emo[0] === req.special.emotion){
                    pushEmotion(deps, currentChar, history, emo)
                    state.emoChanged = true
                    break
                }
            }
        }
    }
    return CONTINUE
}
