// 토크나이저 포트. 불러온 토크나이저(tiktoken, 웹 토크나이저, gemma)를 돌려주는 바깥 세계의 지점이다. 구현은 두지 않는다.

// 원본: reference/src/ts/tokenizer.ts:47 (반환 타입)
export type TokenIds = number[] | Uint32Array | Int32Array

// 불러온 토크나이저. 원본 Tokenizer(@mlc-ai/web-tokenizers).encode, GemmaTokenizer.encode
export interface LoadedTokenEncoder {
    encode(text: string): TokenIds
}

// 원본 Tiktoken(@dqbd/tiktoken). free 는 원본 tikParser?.free()
export interface LoadedTiktoken extends LoadedTokenEncoder {
    free(): void
}

// 원본: reference/src/ts/tokenizer.ts:264-290
export type TiktokenEncodingName = 'cl100k_base' | 'o200k_base'

// 원본: reference/src/ts/tokenizer.ts:209
// 'googleCloud' 는 tokenizeWebTokenizers 로 부르는 자리가 없어(도달 불가) 뺐다.
export type WebTokenizerName = 'novellist' | 'claude' | 'novelai' | 'llama' | 'mistral' | 'llama3' | 'gemma' | 'cohere' | 'DeepSeek' | 'DeepSeekV4' | 'GLM4' | 'GLM5'

export interface TokenizerBackends {
    loadTiktoken(name: TiktokenEncodingName): Promise<LoadedTiktoken>
    loadWebTokenizer(name: WebTokenizerName): Promise<LoadedTokenEncoder>
    // 원본: tokenizer.ts:253-262 (@huggingface/transformers 의 GemmaTokenizer + /token/llama/llama3.json)
    loadGemmaTokenizer: () => Promise<LoadedTokenEncoder>
}
