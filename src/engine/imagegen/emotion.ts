import type { ImageGenContext } from './types'

// 원본: reference/src/ts/process/stableDiff.ts:103-108 (공급자마다 되풀이되는 CharEmotion 갱신)
// 그 캐릭터의 감정 그림 자리를 [[img, img, 지금 시각]] 으로 바꾼다.
export function setEmotionImage(ctx: ImageGenContext, chaId: string, img: string): void {
    const emos: [string, string, number][] = [[img, img, ctx.clock.now()]]
    ctx.charEmotion.set(chaId, emos)
}
