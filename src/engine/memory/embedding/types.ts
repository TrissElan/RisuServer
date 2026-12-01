// 임베딩 처리기가 바깥에서 받는 값의 타입.
import type { Database } from '../../../domain/database'
import type { BlobStore } from '../../../ports/blobStore'
import type { Clock } from '../../../ports/clock'
import type { HttpClient } from '../../../ports/http'
import type { Logger } from '../../../ports/logger'

export type { HypaModel } from '../../../domain/memory'
export type { VectorArray, memoryVector } from '../../contracts/embedding'

// 원본이 getDatabase() 로 읽던 설정(hypaModel, hypaCustomSettings).
// 원본은 부를 때마다 DB 를 다시 읽으므로, 값을 한 번 복사해 두지 않고 함수로 받는다.
// AGENTS.md 바꾸는 기능: 임베딩 모델은 custom 만. hypaModel 의 값은 쓰지 않고, 쓰는 것은 hypaCustomSettings 뿐이다.
export type EmbeddingSettings = Pick<Database, 'hypaModel'|'hypaCustomSettings'> & {
    useFullUrl?: boolean
}

// 임베딩 처리기가 바깥 세계와 닿는 곳을 한데 묶은 것
export interface EmbeddingEnvironment {
    // 원본 globalFetch 자리
    http: HttpClient
    // 원본 localforage.createInstance({name:"hypaVector"}) 자리
    blobStore: BlobStore
    // TaskRateLimiter 의 시각
    clock: Clock
    // 원본 getDatabase() 자리
    getSettings: () => EmbeddingSettings
    // 원본 console.debug 자리(없으면 남기지 않는다)
    logger?: Logger
}
