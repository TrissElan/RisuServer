// 벡터 유사도. 이 앱의 데이터를 모르는 순수 함수.
import type { VectorArray } from '../../contracts/embedding'

// 원본: reference/src/ts/process/memory/hypamemory.ts:232-238 (정규화된 벡터의 내적)
export function similarity(a:VectorArray, b:VectorArray) {
    let dot = 0;
    for(let i=0;i<a.length;i++){
        dot += a[i] * b[i]
    }
    return dot
}

// 원본: reference/src/ts/process/memory/hypamemory.ts:240-250
export function cosineSimilarity(a:VectorArray, b:VectorArray):number {
    let dot = 0;
    let magA = 0;
    let magB = 0;
    for(let i=0;i<a.length;i++){
        dot += a[i] * b[i];
        magA += a[i] * a[i];
        magB += b[i] * b[i];
    }
    return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}
