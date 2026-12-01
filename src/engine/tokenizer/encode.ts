import { LRUMap } from 'mnemonist'
import { LLMTokenizer } from '../../domain/llm'
import type { TokenIds, WebTokenizerName } from '../../ports/tokenizer'
import { createGoogleCloudTokenizer } from './googleCloud'
import { createTokenizerLoaders } from './loaders'
import type { EncoderDeps, TokenizerModelInfo } from './types'

// 원본: reference/src/ts/tokenizer.ts:13
const MAX_CACHE_SIZE = 1500

export interface Encoder {
    encode(data: string): Promise<TokenIds>
    encodeWithTokenizer(data: string, tokenizerType: string): Promise<TokenIds>
}

// 원본: reference/src/ts/tokenizer.ts:17-28
function getHash(
    data: string,
    aiModel: string,
    customTokenizer: string,
    currentPluginProvider: string,
    googleClaudeTokenizing: boolean,
    modelInfo: TokenizerModelInfo,
    pluginTokenizer: string
): string {
    const combined = `${data}::${aiModel}::${customTokenizer}::${currentPluginProvider}::${googleClaudeTokenizing ? '1' : '0'}::${modelInfo.tokenizer}::${pluginTokenizer}`
    return combined
}

// 원본: reference/src/ts/tokenizer.ts:47-207 (encodeCache 는 이 함수가 돌려주는 객체 안에 둔다)
export function createEncoder(deps: EncoderDeps): Encoder {
    const encodeCache = new LRUMap<string, TokenIds>(MAX_CACHE_SIZE)
    const loaders = createTokenizerLoaders(deps.backends)
    const { tikJS, tokenizeWebTokenizers, gemmaTokenize } = loaders
    const tokenizeGoogleCloud = createGoogleCloudTokenizer({
        getSettings: deps.getSettings,
        getModelInfo: deps.getModelInfo,
        fetch: deps.fetchGoogleCountTokens,
        tokenizeWebTokenizers,
    })

    // 원본: reference/src/ts/tokenizer.ts:47-78
    async function encodeWithTokenizer(data: string, tokenizerType: string): Promise<TokenIds> {
        switch (tokenizerType) {
            case 'tik':
                return await tikJS(data, 'cl100k_base')
            case 'mistral':
                return await tokenizeWebTokenizers(data, 'mistral')
            case 'novelai':
                return await tokenizeWebTokenizers(data, 'novelai')
            case 'claude':
                return await tokenizeWebTokenizers(data, 'claude')
            case 'llama':
                return await tokenizeWebTokenizers(data, 'llama')
            case 'llama3':
                return await tokenizeWebTokenizers(data, 'llama3')
            case 'novellist':
                return await tokenizeWebTokenizers(data, 'novellist')
            case 'gemma':
                return await gemmaTokenize(data)
            case 'cohere':
                return await tokenizeWebTokenizers(data, 'cohere')
            case 'deepseek':
                return await tokenizeWebTokenizers(data, 'DeepSeek')
            case 'deepseek-v4':
                return await tokenizeWebTokenizers(data, 'DeepSeekV4')
            case 'glm4':
                return await tokenizeWebTokenizers(data, 'GLM4')
            case 'glm5':
                return await tokenizeWebTokenizers(data, 'GLM5')
            default:
                return await tikJS(data, 'cl100k_base')
        }
    }

    // 원본 104-132 와 133-167 의 공통 표. llama3 → 'llama' 는 원본 117, 146 그대로다.
    // 그 밖은 undefined 를 돌려주고 부르는 쪽이 기본값(tikJS o200k_base)을 고른다.
    async function byCustomName(data: string, name: string): Promise<TokenIds | undefined> {
        const web: Record<string, WebTokenizerName> = {
            mistral: 'mistral',
            llama: 'llama',
            novelai: 'novelai',
            claude: 'claude',
            novellist: 'novellist',
            llama3: 'llama',
            cohere: 'cohere',
            deepseek: 'DeepSeek',
            'deepseek-v4': 'DeepSeekV4',
            glm4: 'GLM4',
            glm5: 'GLM5',
        }
        if (name === 'gemma') return await gemmaTokenize(data)
        if (Object.prototype.hasOwnProperty.call(web, name)) return await tokenizeWebTokenizers(data, web[name])
        return undefined
    }

    // 원본: reference/src/ts/tokenizer.ts:80-207
    async function encode(data: string): Promise<TokenIds> {
        const db = deps.getSettings()
        const modelInfo = deps.getModelInfo(db.aiModel)
        const pluginTokenizer = deps.getPluginProviderOptions(db.currentPluginProvider)?.tokenizer ?? "none"

        let cacheKey = ''
        if (db.useTokenizerCaching) {
            cacheKey = getHash(
                data,
                db.aiModel,
                db.customTokenizer,
                db.currentPluginProvider,
                db.googleClaudeTokenizing,
                modelInfo,
                pluginTokenizer
            )
            const cachedResult = encodeCache.get(cacheKey)
            if (cachedResult !== undefined) {
                return cachedResult
            }
        }

        let result: TokenIds | undefined

        if (db.aiModel === 'openrouter' || db.aiModel === 'reverse_proxy') {
            result = (await byCustomName(data, db.customTokenizer)) ?? await tikJS(data, 'o200k_base')
        } else if (db.aiModel === 'custom' && pluginTokenizer) {
            switch (pluginTokenizer) {
                case 'o200k_base':
                    result = await tikJS(data, 'o200k_base'); break
                case 'cl100k_base':
                    result = await tikJS(data, 'cl100k_base'); break
                case 'custom':
                    result = await deps.getPluginProviderOptions(db.currentPluginProvider)?.tokenizerFunc?.(data) ?? [0]; break
                default:
                    result = (await byCustomName(data, pluginTokenizer)) ?? await tikJS(data, 'o200k_base'); break
            }
        }

        // Fallback
        if (result === undefined) {
            if (modelInfo.tokenizer === LLMTokenizer.NovelList) {
                result = await tokenizeWebTokenizers(data, 'novellist')
            } else if (modelInfo.tokenizer === LLMTokenizer.Claude) {
                result = await tokenizeWebTokenizers(data, 'claude')
            } else if (modelInfo.tokenizer === LLMTokenizer.NovelAI) {
                result = await tokenizeWebTokenizers(data, 'novelai')
            } else if (modelInfo.tokenizer === LLMTokenizer.Mistral) {
                result = await tokenizeWebTokenizers(data, 'mistral')
            } else if (modelInfo.tokenizer === LLMTokenizer.Llama) {
                result = await tokenizeWebTokenizers(data, 'llama')
            } else if (modelInfo.tokenizer === LLMTokenizer.tiktokenO200Base) {
                result = await tikJS(data, 'o200k_base')
            } else if (modelInfo.tokenizer === LLMTokenizer.GoogleCloud && db.googleClaudeTokenizing) {
                result = await tokenizeGoogleCloud(data)
            } else if (modelInfo.tokenizer === LLMTokenizer.Gemma || modelInfo.tokenizer === LLMTokenizer.GoogleCloud) {
                result = await gemmaTokenize(data)
            } else if (modelInfo.tokenizer === LLMTokenizer.DeepSeek) {
                result = await tokenizeWebTokenizers(data, 'DeepSeek')
            } else if (modelInfo.tokenizer === LLMTokenizer.DeepSeekV4) {
                result = await tokenizeWebTokenizers(data, 'DeepSeekV4')
            } else if (modelInfo.tokenizer === LLMTokenizer.GLM4) {
                result = await tokenizeWebTokenizers(data, 'GLM4')
            } else if (modelInfo.tokenizer === LLMTokenizer.GLM5) {
                result = await tokenizeWebTokenizers(data, 'GLM5')
            } else if (modelInfo.tokenizer === LLMTokenizer.Cohere) {
                result = await tokenizeWebTokenizers(data, 'cohere')
            } else {
                result = await tikJS(data)
            }
        }
        if (db.useTokenizerCaching) {
            encodeCache.set(cacheKey, result)
        }

        return result
    }

    return { encode, encodeWithTokenizer }
}
