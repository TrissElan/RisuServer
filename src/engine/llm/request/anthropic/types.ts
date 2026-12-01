// Anthropic 계열 요청(Anthropic API, 역프록시, AWS Bedrock)이 쓰는 타입과, 이 요청을 만들 때 받는 바깥 것(deps)의 모양.
import type { Database } from '../../../../domain/database'
import type { Clock } from '../../../../ports/clock'
import type { FetchLogRecorder, HttpClient } from '../../../../ports/http'
import type { IdGenerator } from '../../../../ports/id'
import type { Logger } from '../../../../ports/logger'
import type { CallTool, DecodeToolCall, EncodeToolCall } from '../../../contracts/tools'
import type { ModelModeExtended } from '../../../contracts/llmRequest'
import type { LLMModel } from '../../catalog/types'
import type { AdditionalParamSettings, ParameterSettings } from '../../params/shared'
import type { RequestDataArgumentExtended } from '../types'

// 원본: reference/src/ts/process/request/anthropic.ts:17-24
export interface Claude3TextBlock {
    type: 'text',
    text: string,
    cache_control?: {
        "type": "ephemeral",
        "ttl"?: "5m" | "1h"
    }
}

// 원본: reference/src/ts/process/request/anthropic.ts:26-37
export interface Claude3ImageBlock {
    type: 'image',
    source: {
        type: 'base64'
        media_type: string,
        data: string
    }
    cache_control?: {
        "type": "ephemeral"
        "ttl"?: "5m" | "1h"
    }
}

// 원본: reference/src/ts/process/request/anthropic.ts:39-48
export interface Claude3ToolUseBlock {
    "type": "tool_use",
    "id": string,
    "name": string,
    "input": any,
    cache_control?: {
        "type": "ephemeral"
        "ttl"?: "5m" | "1h"
    }
}

// 원본: reference/src/ts/process/request/anthropic.ts:50-58
export interface Claude3ToolResponseBlock {
    type: "tool_result",
    tool_use_id: string
    content: Claude3ContentBlock[]
    cache_control?: {
        "type": "ephemeral"
        "ttl"?: "5m" | "1h"
    }
}

// 원본: reference/src/ts/process/request/anthropic.ts:60
export type Claude3ContentBlock = Claude3TextBlock|Claude3ImageBlock|Claude3ToolUseBlock|Claude3ToolResponseBlock

// 원본: reference/src/ts/process/request/anthropic.ts:62-65
export interface Claude3Chat {
    role: 'user'|'assistant'
    content: Claude3ContentBlock[]
}

// 원본: reference/src/ts/process/request/anthropic.ts:67-70
export interface Claude3ExtendedChat {
    role: 'user'|'assistant'
    content: Claude3ContentBlock[]|string
}

// 이 요청이 읽는 설정. 원본: getDatabase() 의 같은 이름 필드
export type AnthropicSettings = Pick<Database,
    | 'proxyKey'
    | 'claudeAPIKey'
    | 'autofillRequestUrl'
    | 'claude1HourCaching'
    | 'thinkingType'
    | 'adaptiveThinkingEffort'
    | 'usePlainFetch'
    | 'claudeBatching'
    | 'claudeRetrivalCaching'
    | 'antiServerOverloads'
    | 'jsonSchemaEnabled'
    | 'jsonSchema'
> & ParameterSettings & AdditionalParamSettings

// 원본이 전역·다른 모듈에서 가져다 쓰던 것. 이 요청을 만드는 쪽(src/engine/llm/request 를 연결하는 쪽)이 묶어 넣는다.
export interface AnthropicRequestDeps {
    // 원본: getDatabase() (anthropic.ts:74, 1061). 호출할 때마다 현재 설정을 돌려준다.
    getSettings(): AnthropicSettings
    // 원본: globalFetch, fetchNative (anthropic.ts:4)
    http: HttpClient
    // 원본: addFetchLog (anthropic.ts:4)
    fetchLog: Pick<FetchLogRecorder, 'addFetchLog'>
    // 원본: Date.now() (anthropic.ts:699, 720)와 Bedrock 서명 시각(SignatureV4 가 new Date() 로 구하던 것)
    clock: Clock
    // 원본: v4() (anthropic.ts:627)
    ids: IdGenerator
    // 원본: sleep (anthropic.ts:9)
    sleep(ms: number): Promise<void>
    // 원본의 toLocaleLowerCase() 에 쓰는 사용자 브라우저 언어(ClientInfo.language)
    language(): string
    // 원본: callTool, decodeToolCall, encodeToolCall (anthropic.ts:13)
    tools: {
        callTool: CallTool
        encodeToolCall: EncodeToolCall
        decodeToolCall: DecodeToolCall
    }
    // 원본: extractJSON (anthropic.ts:12)
    extractJSON(data: string, format: string): any
    // 원본: registerClaudeObserver (anthropic.ts:7). 만드는 쪽은 claudeObserver.ts 의 createClaudeObserver.
    registerClaudeObserver(arg: { url: string, body: any, headers: any }): void
    // 원본의 console.error 자리
    logger?: Pick<Logger, 'error'>
}

// 이 요청이 읽는 인자. 원본은 modelInfo 와 mode 가 항상 있다고 보고 읽는다.
export type AnthropicArg = RequestDataArgumentExtended & {
    modelInfo: LLMModel
    mode: ModelModeExtended
}
