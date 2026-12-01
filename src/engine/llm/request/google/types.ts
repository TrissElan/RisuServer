// Google 계열 요청(Gemini API, Vertex AI)이 쓰는 타입과, 이 요청을 만들 때 받는 바깥 것(deps)의 모양.
import type { Database } from '../../../../domain/database'
import type { LLMModel } from '../../catalog/types'
import type { Clock } from '../../../../ports/clock'
import type { IdGenerator } from '../../../../ports/id'
import type { Logger } from '../../../../ports/logger'
import type { UserDialog } from '../../../../ports/userDialog'
import type { BodyInterceptor, FetchLogRecorder, HttpClient } from '../../../../ports/http'
import type { InlaySaveSignature, InlayWriteAsset, InlayWriteFromSource } from '../../../contracts/inlay'
import type { ModelModeExtended } from '../../../contracts/llmRequest'
import type { CallTool, DecodeToolCall, EncodeToolCall } from '../../../contracts/tools'
import type { RequestDataArgumentExtended } from '../types'

// 원본: reference/src/ts/process/request/google.ts:15-19
export type GeminiFunctionCall = {
    id?: string;
    name: string;
    args: any
}

// 원본: reference/src/ts/process/request/google.ts:21-25
export type GeminiFunctionResponse = {
    id?: string;
    name: string;
    response: any
}

// 원본: reference/src/ts/process/request/google.ts:27-37
export interface GeminiPart{
    text?:string
    thought?:boolean
    thoughtSignature?:string
    "inlineData"?: {
        "mimeType": string,
        "data": string
    },
    functionCall?: GeminiFunctionCall
    functionResponse?: GeminiFunctionResponse
}

// 원본: reference/src/ts/process/request/google.ts:39-42
export interface GeminiChat {
    role?: "user"|"model"
    parts:|GeminiPart[]
}

// 원본이 전역·다른 모듈에서 가져다 쓰던 것. 이 요청을 만드는 쪽(src/engine/llm/request 를 연결하는 쪽)이 묶어 넣는다.
export interface GoogleRequestDeps {
    // 원본: getDatabase() / setDatabase() (google.ts:47, 503-506, 586, 1077)
    getDatabase(): Database
    setDatabase(db: Database): void
    // 원본: fetchNative (google.ts:650, 683, 1225)와 토큰 요청에 쓴 fetch (google.ts:478)
    http: HttpClient
    // 원본: alertError (google.ts:513, 924, 1249)
    userDialog: Pick<UserDialog, 'alertError'>
    // 원본: addFetchLog (google.ts:1235)
    fetchLog: Pick<FetchLogRecorder, 'addFetchLog'>
    // 원본: bodyIntercepterStore (google.ts:766, 1275). 호출할 때마다 현재 등록된 목록을 돌려준다.
    bodyInterceptors: () => readonly BodyInterceptor[]
    // 원본: Date.now() (google.ts:441, 505, 511)
    clock: Clock
    // 원본: v4() 와 crypto.randomUUID() (google.ts:722, 736, 749, 1013, 1032)
    ids: IdGenerator
    // 원본: Web Crypto 의 crypto.subtle (google.ts:459-474). 없으면 null.
    subtle: SubtleCrypto | null
    // 원본: writeInlayImage, setInlayAsset, saveInlayedSignature (google.ts:6)
    // writeInlayImage 는 그림 데이터 주소를 받아 인레이 id 를 돌려준다. 그릴 수 없는 그림이면 reject 한다.
    inlay: {
        writeInlayImage: InlayWriteFromSource
        setInlayAsset: InlayWriteAsset
        saveInlayedSignature: InlaySaveSignature
    }
    // 원본: callTool, encodeToolCall, decodeToolCall (google.ts:8)
    tools: {
        callTool: CallTool
        encodeToolCall: EncodeToolCall
        decodeToolCall: DecodeToolCall
    }
    // 원본: getGeneralJSONSchema, extractJSON (google.ts:7)
    getGeneralJSONSchema(schema: string | undefined, excludes: string[]): any
    extractJSON(data: string, format: string): any
    // 원본의 console.error 자리
    logger?: Pick<Logger, 'error'>
}

// 이 파일의 함수들이 쓰는 인자. 원본은 modelInfo 와 mode 가 항상 있다고 보고 읽는다.
export type GoogleArg = RequestDataArgumentExtended & {
    modelInfo: LLMModel
    mode: ModelModeExtended
}
