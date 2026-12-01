// 번역 묶음을 만든다. 원본의 모듈 전역 상태(번역 캐시, DeepLX 대기 시각, LLM 캐시 저장소)를 이 객체 안에 둔다.
import type { TranslateService } from '../contracts/translate'
import type { DeepLXWaitState } from './externalServices'
import {
    createClearLLMCache,
    createExportLLMCacheAsJSON,
    createGetLLMCache,
    createImportLLMCacheFromJSON,
    createLLMCacheStorage,
    createSearchLLMCache,
    createSetLLMCache,
} from './llmCache'
import { createHtmlTranslator } from './translateHtml'
import { createTextTranslator, createTranslateTextCache } from './translateText'
import type { TranslatorDeps } from './types'

// 원본: reference/src/ts/translator/translator.ts 의 내보내는 함수 전부(translate, runTranslator, translateVox, isExpTranslator, translateHTML, LLM 캐시 함수들)
export function createTranslator(deps: TranslatorDeps): TranslateService {
    const llmCache = createLLMCacheStorage(deps.blobStore)
    // 원본: reference/src/ts/translator/translator.ts:33 (waitTrans = 0)
    const wait: DeepLXWaitState = { waitTrans: 0 }
    const text = createTextTranslator(deps, llmCache, createTranslateTextCache(), wait)
    const getLLMCache = createGetLLMCache(llmCache)
    const translateHTML = createHtmlTranslator({
        deps,
        llmCache,
        translate: text.translate,
        isExpTranslator: text.isExpTranslator,
        getLLMCache,
    })

    return {
        translate: text.translate,
        runTranslator: text.runTranslator,
        translateVox: text.translateVox,
        isExpTranslator: text.isExpTranslator,
        translateHTML,
        getLLMCache,
        searchLLMCache: createSearchLLMCache(llmCache),
        setLLMCache: createSetLLMCache(llmCache),
        exportLLMCacheAsJSON: createExportLLMCacheAsJSON(llmCache),
        importLLMCacheFromJSON: createImportLLMCacheFromJSON(llmCache),
        clearLLMCache: createClearLLMCache(llmCache),
    }
}
