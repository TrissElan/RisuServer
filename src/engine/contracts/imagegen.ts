// 이미지 생성을 다른 영역(트리거, Lua, 채팅 처리, 놀이터)이 부를 때 쓰는 함수 타입.
import type { character } from '../../domain/character'

// 원본: reference/src/ts/process/stableDiff.ts:952-952
export type ImageOrientation = 'landscape' | 'portrait'

// 원본: reference/src/ts/process/stableDiff.ts:954-956
export interface ImageGenerationOptions {
    orientation?: ImageOrientation
}

// 원본: reference/src/ts/process/stableDiff.ts:64-64 (generateAIImage)
// returnSdData 가 'inlay' 이면 만든 그림의 주소(data URL 이나 URL)를 돌려준다. 실패하면 false 나 '' 를 돌려준다.
// 'inlay' 가 아니면 만든 그림을 그 캐릭터의 감정 그림 자리에 넣고 returnSdData 를 돌려준다(공급자마다 예외가 있다. 원본대로).
export type ImageGenerator = (
    genPrompt: string,
    currentChar: character,
    neg: string,
    returnSdData: string,
    options?: ImageGenerationOptions,
) => Promise<string | false>

// 원본: reference/src/ts/process/stableDiff.ts:12-12 (stableDiff). 채팅 글에서 프롬프트를 뽑아 그림을 만들어 감정 그림 자리에 넣는다.
export type ChatImageGenerator = (currentChar: character, prompt: string) => Promise<string | false>
