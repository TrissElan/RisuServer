// 정규식·트리거·Lua 가 받는 유사도 색인 만들기(contracts/similarity.ts 의 SimilarityIndexFactory).
import type { SimilarityIndexFactory } from '../../contracts/similarity'
import { HypaProcesser } from './hypaProcesser'
import type { EmbeddingEnvironment } from './types'

// 원본: reference/src/ts/process/triggers.ts:1513-1517, scripts.ts:360-361, scriptings.ts:339-341
// (new HypaProcesser() 뒤 addText(후보), similaritySearch(검색어))
export function createSimilarityIndexFactory(env: EmbeddingEnvironment): SimilarityIndexFactory {
    return async (candidates) => {
        const processer = new HypaProcesser(env)
        await processer.addText(candidates)
        return {
            similaritySearch: (query) => processer.similaritySearch(query),
        }
    }
}
