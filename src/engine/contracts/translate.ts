// 번역을 다른 영역(채팅 화면 처리, TTS, 허브 요약 화면, 플러그인 v3, 설정)이 부를 때 쓰는 함수 타입.
// 구현은 src/engine/translate 의 createTranslator 가 돌려준다.
import type { simpleCharacterArgument } from '../../domain/simpleCharacter'

// 원본: reference/src/ts/translator/translator.ts:39 (translate)
export type Translate = (text: string, reverse: boolean) => Promise<string>

// 원본: reference/src/ts/translator/translator.ts:57 (runTranslator 의 네 번째 인자 뒤 exarg)
export type RunTranslatorExtraArg = { translatorNote?: string }

// 원본: reference/src/ts/translator/translator.ts:57 (runTranslator)
export type RunTranslator = (text: string, reverse: boolean, from: string, target: string, exarg?: RunTranslatorExtraArg) => Promise<string>

// 원본: reference/src/ts/translator/translator.ts:243 (translateVox)
export type TranslateVox = (text: string) => Promise<string>

// 원본: reference/src/ts/translator/translator.ts:252 (isExpTranslator)
export type IsExpTranslator = () => boolean

// 원본: reference/src/ts/translator/translator.ts:257 (translateHTML)
// charArg 가 문자열(빈 문자열 제외)이면 지금 선택된 캐릭터를 쓰고, 빈 문자열이면 정규식 후처리를 하지 않는다.
export type TranslateHTML = (
    html: string,
    reverse: boolean,
    charArg?: simpleCharacterArgument | string,
    chatID?: number,
    regenerate?: boolean,
) => Promise<string>

// 원본: reference/src/ts/translator/translator.ts:579 (getLLMCache)
export type GetLLMCache = (text: string) => Promise<string | null>

// 원본: reference/src/ts/translator/translator.ts:583 (searchLLMCache)
export type SearchLLMCache = (partialKey: string) => Promise<{ key: string, value: string }[]>

// 원본: reference/src/ts/translator/translator.ts:593 (setLLMCache)
export type SetLLMCache = (key: string, value: string) => Promise<void>

// 번역 묶음. 부르는 쪽에는 이 타입(또는 그 일부)으로 넘긴다.
export interface TranslateService {
    translate: Translate
    runTranslator: RunTranslator
    translateVox: TranslateVox
    isExpTranslator: IsExpTranslator
    translateHTML: TranslateHTML
    getLLMCache: GetLLMCache
    searchLLMCache: SearchLLMCache
    setLLMCache: SetLLMCache
    // 원본: reference/src/ts/translator/translator.ts:597 (exportLLMCacheAsJSON)
    exportLLMCacheAsJSON(): Promise<Record<string, string>>
    // 원본: reference/src/ts/translator/translator.ts:605 (importLLMCacheFromJSON)
    importLLMCacheFromJSON(data: Record<string, string>): Promise<{ count: number, failed: number }>
    // 원본: reference/src/ts/translator/translator.ts:619 (clearLLMCache). 놀이터 화면이 LLMCacheStorage.clear() 를 직접 부르는 자리(reference/src/lib/Playground/PlaygroundTranslation.svelte:156)도 이것으로 돌린다.
    clearLLMCache(): Promise<void>
}
