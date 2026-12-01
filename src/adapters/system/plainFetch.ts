// 우회 길을 타지 않는 요청(원본의 브라우저 기본 fetch)과 Web Crypto 의 Node 구현.
// 이미지 생성(원본: reference/src/ts/process/stableDiff.ts:453)과 TTS(reference/src/ts/process/tts.ts:133 등)가 쓴다.
import { webcrypto } from 'node:crypto'

// 원본: 브라우저 fetch. 상태 코드와 머리글을 그대로 본다.
export function createPlainFetch(): (url: string, init?: any) => Promise<Response> {
    return (url, init) => fetch(url, init)
}

// 원본: reference/src/ts/process/request/google.ts:459-474 (crypto.subtle)
export function createSubtleCrypto(): SubtleCrypto {
    return webcrypto.subtle as unknown as SubtleCrypto
}
