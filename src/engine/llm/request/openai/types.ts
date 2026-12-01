// OpenAI 계열 요청(OpenAI, OpenRouter, NanoGPT, Mistral, 역프록시·사용자 지정 주소, Responses API)이
// 읽는 설정과, 이 요청을 만들 때 받는 바깥 것(deps)의 모양.
import type { OpenAIChat } from '../../../../domain/chat'
import type { Database } from '../../../../domain/database'
import type { FetchLogRecorder, HttpClient } from '../../../../ports/http'
import type { Logger } from '../../../../ports/logger'
import type { UserDialog } from '../../../../ports/userDialog'
import type { ModelModeExtended } from '../../../contracts/llmRequest'
import type { StrongBan, TokenEncoder } from '../../../contracts/tokenizer'
import type { ToolRuntime } from '../../../contracts/tools'
import type { LLMModel } from '../../catalog/types'
import type { AdditionalParamSettings, ParameterSettings } from '../../params/shared'
import type { RequestDataArgumentExtended } from '../types'

// 이 요청들이 읽는 설정. 원본: getDatabase() 의 같은 이름 필드
export type OpenAISettings = Pick<Database,
    | 'gptVisionQuality'
    | 'newOAIHandle'
    | 'reverseProxyOobaMode'
    | 'reverseProxyOobaArgs'
    | 'proxyRequestModel'
    | 'customProxyRequestModel'
    | 'openrouterRequestModel'
    | 'nanogptRequestModel'
    | 'generationSeed'
    | 'jsonSchemaEnabled'
    | 'OAIPrediction'
    | 'openrouterFallback'
    | 'openrouterMiddleOut'
    | 'openrouterProvider'
    | 'useInstructPrompt'
    | 'deepseekThinkingType'
    | 'deepseekReasoningEffort'
    | 'modelTools'
    | 'autofillRequestUrl'
    | 'openAIFlexProcessing'
    | 'proxyKey'
    | 'openAIKey'
    | 'openrouterKey'
    | 'mistralKey'
    | 'nanogptKey'
    | 'nanogptProvider'
    | 'nanogptUseSubscriptionEndpoint'
    | 'OaiCompAPIKeys'
    | 'simplifiedToolUse'
    | 'requestRetrys'
    | 'cipherChat'
    | 'genTime'
    | 'localNetworkMode'
    | 'localNetworkTimeoutSec'
> & ParameterSettings & AdditionalParamSettings

// 원본이 전역·다른 모듈에서 가져다 쓰던 것. 이 요청을 만드는 쪽(src/engine/llm/request 를 연결하는 쪽)이 묶어 넣는다.
export interface OpenAIRequestDeps {
    // 원본: getDatabase(). 호출할 때마다 현재 설정을 돌려준다.
    // 원본 requestOpenAI 는 `db.cipherChat = false` 로 설정 객체에 직접 쓰므로, 돌려주는 객체는 쓸 수 있는 실제 설정이어야 한다.
    getSettings(): OpenAISettings
    // 원본: globalFetch, fetchNative (globalApi.svelte.ts)
    http: HttpClient
    // 원본: addFetchLog (globalApi.svelte.ts)
    fetchLog: Pick<FetchLogRecorder, 'addFetchLog'>
    // 원본: alertError (alert.ts)
    userDialog: Pick<UserDialog, 'alertError'>
    // 원본: language.errors.httpError
    messages: { httpError: string }
    // 원본: tokenizeNum, strongBan (tokenizer.ts)
    tokenizeNum: TokenEncoder
    strongBan: StrongBan
    // 원본: getFreeOpenRouterModels (model/openrouter.ts:139)
    getFreeOpenRouterModels(): Promise<string>
    // 원본: applyChatTemplate (templates/chatTemplate.ts)
    applyChatTemplate(messages: OpenAIChat[]): string
    // 원본: supportsInlayImage (files/inlays.ts:259)
    supportsInlayImage(): boolean
    // 원본: getOpenAIJSONSchema, extractJSON (templates/jsonSchema.ts)
    getOpenAIJSONSchema(schema?: string): any
    extractJSON(data: string, format: string): any
    // 원본: callTool, decodeToolCall, encodeToolCall (mcp/mcp.ts)
    tools: Pick<ToolRuntime, 'callTool' | 'encodeToolCall' | 'decodeToolCall'>
    // 원본의 console.log, console.error 자리. 없으면 남기지 않는다.
    logger?: Pick<Logger, 'debug' | 'error'>
}

// 이 파일들의 함수가 쓰는 인자. 원본은 modelInfo 와 mode 가 항상 있다고 보고 읽는다.
export type OpenAIArg = RequestDataArgumentExtended & {
    modelInfo: LLMModel
    mode: ModelModeExtended
}
