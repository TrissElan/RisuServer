// 임베딩 벡터와, 다른 engine 폴더가 메모리 영역(src/engine/memory/embedding)에서 받는 함수 타입.
// 유사도 색인(SimilarityIndexFactory)은 contracts/similarity.ts 에 있다.

// 원본: reference/src/ts/process/memory/hypamemory.ts:262-262
export type VectorArray = number[]|Float32Array

// 원본: reference/src/ts/process/memory/hypamemory.ts:264-268
export type memoryVector = {
    embedding:number[]|Float32Array,
    content:string,
    alreadySaved?:boolean
}

// 글 목록을 임베딩 벡터로 바꾸는 함수. 'query' 는 검색어, 'document' 는 저장할 글.
// 원본: reference/src/ts/process/memory/hypamemory.ts:77-77 (HypaProcesser.getEmbeds)
export type EmbedTexts = (input: string[]|string, inputType?: 'query'|'document') => Promise<VectorArray[]>

// 두 벡터의 유사도 계산 함수. 원본: reference/src/ts/process/memory/hypamemory.ts:232-250
export type VectorSimilarity = (a: VectorArray, b: VectorArray) => number
