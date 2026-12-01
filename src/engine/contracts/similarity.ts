// 유사도 색인. 정규식·트리거·Lua 가 함께 쓴다.
// 원본: reference/src/ts/process/memory/hypamemory.ts:198-201 (HypaProcesser.similaritySearch)
export interface SimilarityIndex {
    // 유사한 순서로 정렬된 후보 문자열들
    similaritySearch(query: string): Promise<string[]>
}

// 원본: reference/src/ts/process/memory/hypamemory.ts:38-58,157-196 (new HypaProcesser() 뒤 addText(후보))
export type SimilarityIndexFactory = (candidates: string[]) => Promise<SimilarityIndex>

// 원본: reference/src/ts/process/index.svelte.ts:2009-2014 (new HypaProcesser() 뒤 addText(후보), similaritySearchScored(글))
// 감정을 임베딩으로 고를 때 쓴다. 돌려주는 점수 배열은 [후보, 점수] 이고 원본처럼 호출한 쪽이 제자리에서 고친다.
// 실제 구현: src/engine/memory/embedding/hypaProcesser.ts 의 HypaProcesser (similaritySearchScored)
export type ScoredSimilarityIndexFactory = (candidates: string[]) => Promise<{
    similaritySearchScored(query: string): Promise<[string, number][]>
}>
