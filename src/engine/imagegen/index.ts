import type { ChatImageGenerator, ImageGenerator } from '../contracts/imagegen'
import { generateAIImage } from './generateAIImage'
import { stableDiff } from './stableDiff'
import type { RequestChatData } from '../contracts/llmRequest'
import type { ImageGenContext } from './types'

export { applyImageOrientation } from './orientation'
export type * from './types'

// 원본에 없음. 조립. 묶는 원본: reference/src/ts/process/stableDiff.ts:12-950 (stableDiff 12-62, generateAIImage 64-950)
// 이미지 생성 묶음. 부르는 쪽(트리거, Lua, 채팅 처리, 놀이터)에는 src/engine/contracts/imagegen.ts 의 함수 타입으로 넘긴다.
export function createImageGeneration(ctx: ImageGenContext, requestChat: RequestChatData): { generateAIImage: ImageGenerator, stableDiff: ChatImageGenerator } {
    return {
        generateAIImage: (genPrompt, currentChar, neg, returnSdData, options) => generateAIImage(ctx, genPrompt, currentChar, neg, returnSdData, options),
        stableDiff: (currentChar, prompt) => stableDiff(ctx, requestChat, currentChar, prompt),
    }
}
