// 감정·그림 처리 단계. 원본 reference/src/ts/process/index.svelte.ts:1991-2191
// 캐릭터가 인레이 화면을 쓰지 않을 때만, 화면 방식(viewScreen)에 따라 감정을 고르거나 그림을 만든다.
import { generateChatImage } from './imageGeneration'
import { selectEmotion } from './emotionSelect'
import { CONTINUE, type Stage } from './stage'

// 원본: reference/src/ts/process/index.svelte.ts:1991-2191
export const viewScreen: Stage = async (state, deps) => {
    const currentChar = state.currentChar

    if(!currentChar.inlayViewScreen){
        if(currentChar.viewScreen === 'emotion' && (!state.emoChanged) && (state.abortSignal.aborted === false)){
            return await selectEmotion(state, deps)
        }
        else if(currentChar.viewScreen === 'imggen'){
            await generateChatImage(state, deps)
        }
    }
    return CONTINUE
}
