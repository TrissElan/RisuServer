// hypaMemoryV3 가 바깥에서 받는 값의 타입. 저장되는 데이터의 타입(HypaV3Data, Summary 등)은 src/domain/memory.ts 에 있다.
import type { OpenAIChat } from '../../../domain/chat'
import type { Database } from '../../../domain/database'
import type { SerializableHypaV3Data, Summary } from '../../../domain/memory'
import type { Clock } from '../../../ports/clock'
import type { Logger } from '../../../ports/logger'
import type { RandomSource } from '../../../ports/random'
import type { memoryVector } from '../../contracts/embedding'
import type { RequestChatData } from '../../contracts/llmRequest'
import type { ParseChatML } from '../../contracts/prompt'
import type { EmbeddingEnvironment } from '../embedding'

export type {
    HypaV3Preset,
    HypaV3Settings,
    HypaV3Data,
    SerializableHypaV3Data,
    Summary,
    SerializableSummary,
} from '../../../domain/memory'

// 원본이 getDatabase() 로 읽던 설정
export type HypaV3Database = Pick<Database,
    'maxResponse' | 'subModel' | 'hypaModel' | 'hypaV3Presets' | 'hypaV3PresetId'>

// 원본 hypaV3ProgressStore 에 넣던 값(reference/src/ts/stores.svelte.ts 의 hypaV3ProgressStore)
export interface HypaV3Progress {
    open: boolean
    miniMsg: string
    msg: string
    subMsg: string
}

export interface HypaV3Environment {
    // 원본 getDatabase() 자리. 원본은 부를 때마다 DB 를 다시 읽으므로 함수로 받는다.
    getDb: () => HypaV3Database
    // 원본 `new HypaProcesserEx(...)`, `new HypaProcessorV2(...)` 자리
    embedding: EmbeddingEnvironment
    // 원본 requestChatData 자리(subModel 요약)
    requestChatData: RequestChatData
    // 원본 parseChatML 자리(CBS 해석기는 연결하는 쪽이 이미 넣어 둔다)
    parseChatML: ParseChatML
    // 원본 Math.random 자리
    random: RandomSource
    // 원본 performance.now 자리(걸린 시간 기록에만 쓴다)와 요청 횟수 제한의 시각
    clock: Clock
    // 원본 hypaV3ProgressStore.set 자리. 화면에 진행 표시를 띄우고 닫는 일은 화면 계층이 한다.
    setProgress: (progress: HypaV3Progress) => void
    // 원본 console.log, console.debug 자리(없으면 남기지 않는다)
    logger?: Logger
}

// 원본: reference/src/ts/process/memory/hypav3.ts:98-103
export interface HypaV3Result {
    currentTokens: number
    chats: OpenAIChat[]
    error?: string
    memory?: SerializableHypaV3Data
}

// 원본: reference/src/ts/process/memory/hypav3.ts:93-96
export interface SummaryChunk {
    text: string
    summary: Summary
}

// 원본: reference/src/ts/process/memory/hypav3.ts:1922-1925
export interface SummaryChunkVector {
    chunk: SummaryChunk
    vector: memoryVector
}
