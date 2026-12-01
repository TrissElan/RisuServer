import type { TokenIds } from '../../ports/tokenizer'
import type { TokenizerLoaders } from './loaders'
import type { GoogleCountTokensFetch, TokenizerModelInfo, TokenizerSettings } from './types'

// 원본: reference/src/ts/tokenizer.ts:216-251 (googleCloudTokenizedCache 는 이 함수 안에 둔다)
export function createGoogleCloudTokenizer(deps: {
    getSettings(): TokenizerSettings
    getModelInfo(id: string): TokenizerModelInfo
    fetch: GoogleCountTokensFetch
    tokenizeWebTokenizers: TokenizerLoaders['tokenizeWebTokenizers']
}): (text: string) => Promise<TokenIds> {
    const cache = new Map<string, number>()

    return async function tokenizeGoogleCloud(text: string): Promise<TokenIds> {
        const db = deps.getSettings()
        const model = deps.getModelInfo(db.aiModel)
        const cacheKey = text + model.internalID

        if (cache.has(cacheKey)) {
            const count = cache.get(cacheKey) ?? 0
            return new Uint32Array(count)
        }

        const res = await deps.fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model.internalID}:countTokens?key=${db.google?.accessToken}`, {
            method: 'POST',
            headers: {
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                contents: [{
                    parts: [{
                        text: text
                    }]
                }]
            }),
        })

        if (res.status !== 200) {
            return await deps.tokenizeWebTokenizers(text, 'gemma')
        }

        const json = await res.json()
        cache.set(cacheKey, json.totalTokens as number)
        const count = json.totalTokens as number

        return new Uint32Array(count)
    }
}
