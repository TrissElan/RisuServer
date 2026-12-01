// 이미지 생성이 바깥에서 받는 값과 함수의 타입.
import type { Database } from '../../domain/database'
import type { Clock } from '../../ports/clock'
import type { HttpClient } from '../../ports/http'
import type { ImageProcessor } from '../../ports/image'
import type { RandomSource } from '../../ports/random'
import type { UserDialog } from '../../ports/userDialog'

// 원본: reference/src/ts/process/stableDiff.ts:453-460 (Stability 가 부르는 브라우저 기본 fetch) 가 돌려주는 Response 중 쓰는 것
export interface ImageGenPlainResponse {
    ok: boolean
    headers: unknown
    arrayBuffer(): Promise<ArrayBuffer>
}

// 원본: reference/src/ts/process/stableDiff.ts:453 (fetch). HttpClient 에는 없는 요청이다(요청 본문이 multipart 양식이고 globalFetch 의 우회 길을 타지 않는다). 연결하는 쪽이 Node 의 fetch 로 채운다.
export type ImageGenPlainFetch = (url: string, init: { body: FormData, headers: { [key: string]: string }, method: 'POST' }) => Promise<ImageGenPlainResponse>

// 원본: reference/src/ts/stores.svelte.ts:29 (CharEmotion). 원본은 그 캐릭터 자리를 [[그림, 그림, 시각]] 으로 통째로 바꾼다.
export interface CharEmotionStore {
    set(chaId: string, emotions: [string, string, number][]): void
}

export interface ImageGenContext {
    // 원본: getDatabase()
    db: Database
    dialog: Pick<UserDialog, 'alertError'>
    // 원본: globalFetch, fetchNative
    http: HttpClient
    plainFetch: ImageGenPlainFetch
    clock: Clock
    random: RandomSource
    sleep: (ms: number) => Promise<void>
    charEmotion: CharEmotionStore
    // 원본: reference/src/ts/globalApi.svelte.ts:211-224 (readImage)
    readImage: (path: string) => Promise<Uint8Array | null | undefined>
    image: Pick<ImageProcessor, 'fitSquareOnBlack'>
    // 원본: reference/src/ts/characterCards.ts:28 (hubURL). Kei 주소의 기본값(hubUrl + '/kei')에 쓴다.
    hubUrl: string
}
