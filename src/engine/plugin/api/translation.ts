// 번역 캐시 API: searchTranslationCache, getTranslationCache.
import type { PluginApiContext } from './context'

// 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:1373-1378
export function createTranslationApi(ctx: PluginApiContext) {
    const { deps } = ctx
    return {
        // 원본: reference/src/ts/plugins/apiV3/v3.svelte.ts:1373-1375
        searchTranslationCache: async (partialKey: string) => {
            return deps.searchLLMCache(partialKey)
        },
        // 원본: v3.svelte.ts:1376-1378
        getTranslationCache: async (key: string) => {
            return deps.getLLMCache(key)
        },
    }
}
