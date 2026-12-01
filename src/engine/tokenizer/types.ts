import type { Database } from '../../domain/database'
import type { LLMFlags, LLMTokenizer } from '../../domain/llm'
import type { TokenizerBackends } from '../../ports/tokenizer'

// 원본: getDatabase() 의 같은 이름 필드. gptVisionQuality 는 토큰 세기(T2)가 쓴다.
export type TokenizerSettings = Pick<Database,
    | 'aiModel'
    | 'customTokenizer'
    | 'currentPluginProvider'
    | 'googleClaudeTokenizing'
    | 'useTokenizerCaching'
    | 'gptVisionQuality'
    | 'google'
>

// 원본 getModelInfo(reference/src/ts/model/modellist.ts:775)의 결과 중 쓰는 것.
// engine/llm 을 가져다 쓰지 않는다. 연결하는 쪽이 모델 목록의 getModelInfo 를 넘긴다.
export type TokenizerModelInfo = {
    tokenizer: LLMTokenizer
    internalID: string
    flags: LLMFlags[]
}

// 원본: reference/src/ts/plugins/plugins.svelte.ts:445-448 PluginV2ProviderOptions
export type PluginTokenizerOptions = {
    tokenizer?: string
    tokenizerFunc?: (content: string) => number[] | Promise<number[]>
}

// 원본: reference/src/ts/tokenizer.ts:228 의 브라우저 fetch(globalFetch 가 아니다). 연결하는 쪽이 Node fetch 를 넘긴다.
export type GoogleCountTokensFetch = (
    url: string,
    init: { method: 'POST'; headers: Record<string, string>; body: string },
) => Promise<{ status: number; json(): Promise<any> }>

// getSettings·getModelInfo·getPluginProviderOptions 는 원본처럼 encode 할 때마다 부른다(원본 81-83, 219-220).
export interface EncoderDeps {
    // 원본: getDatabase()
    getSettings(): TokenizerSettings
    // 원본: getModelInfo
    getModelInfo(id: string): TokenizerModelInfo
    // 원본: pluginV2.providerOptions.get(name)
    getPluginProviderOptions(name: string): PluginTokenizerOptions | undefined
    backends: TokenizerBackends
    fetchGoogleCountTokens: GoogleCountTokensFetch
}
