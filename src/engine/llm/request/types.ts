// AI 요청이 쓰는 타입 모음. 함수는 두지 않는다.
// 원본 타입 이름과 필드 이름을 그대로 둔다. 원본에서 이름이 겹친 ToolCall 하나만 OpenAIToolCall 로 바꾼다(아래 참고).
import type { OpenAIChat, MultiModal } from '../../../domain/chat'
import type { UnifiedReasoningEffort, UnifiedThinkingMode } from '../../../domain/unifiedModel'
import type { LLMModel } from '../catalog/types'
import type { LLMParameter } from '../params/shared'
import type { ModelModeExtended, requestDataArgument } from '../../contracts/llmRequest'

// 이 파일의 타입 중 다른 engine 폴더도 써야 하는 것은 contracts 가 정의하고 여기서 다시 내보낸다(한 벌만 둔다).
export type {
    MCPTool,
    ModelModeExtended,
    requestDataArgument,
    requestDataResponse,
    RequestChatData,
    StreamResponseChunk,
} from '../../contracts/llmRequest'

// 원본: reference/src/ts/process/request/shared.ts:4-18 (src/engine/llm/params/shared.ts 가 정의한 것을 다시 내보낸다)
export type { LLMParameter }

// 원본: reference/src/ts/process/request/request.ts:24-27
// 원본에는 openAI/types.ts 에도 ToolCall 이 따로 있다. 한 파일에 둘을 담으려고 그쪽은 OpenAIToolCall 로 부른다.
export type ToolCall = {
    name: string;
    arguments: string;
}

// 원본: reference/src/ts/process/request/request.ts:56-66
export interface RequestDataArgumentExtended extends requestDataArgument{
    aiModel?:string
    multiGen?:boolean
    abortSignal?:AbortSignal
    modelInfo?:LLMModel
    customURL?:string
    useFullUrl?:boolean
    mode?:ModelModeExtended
    key?:string
    additionalOutput?:string
    saveSignatures?:boolean
    // 통합 모델 프리셋(db.unifiedModels) 전용 추론 강도 및 추가 요청 파라미터
    unifiedReasoning?: {
        thinkingMode?: UnifiedThinkingMode
        reasoningEffort?: UnifiedReasoningEffort
        thinkingBudget?: number
    }
    unifiedAdditionalParams?: [string, string][]
}

// 원본: reference/src/ts/process/request/request.ts:95
export type OllamaThinkMode = boolean | 'low' | 'medium' | 'high'

// 원본: reference/src/ts/process/request/request.ts:1505-1515
export interface KoboldSamplerSettingsSchema {
    rep_pen?: number;
    rep_pen_range?: number;
    rep_pen_slope?: number;
    top_k?: number;
    top_a?: number;
    top_p?: number;
    tfs?: number;
    typical?: number;
    temperature?: number;
}

// 원본: reference/src/ts/process/request/request.ts:1517-1539
export interface KoboldGenerationInputSchema extends KoboldSamplerSettingsSchema {
    prompt: string;
    use_memory?: boolean;
    use_story?: boolean;
    use_authors_note?: boolean;
    use_world_info?: boolean;
    use_userscripts?: boolean;
    soft_prompt?: string;
    max_length?: number;
    max_context_length?: number;
    n: number;
    disable_output_formatting?: boolean;
    frmttriminc?: boolean;
    frmtrmblln?: boolean;
    frmtrmspch?: boolean;
    singleline?: boolean;
    disable_input_formatting?: boolean;
    frmtadsnsp?: boolean;
    quiet?: boolean;
    sampler_order?: number[];
    sampler_seed?: number;
    sampler_full_determinism?: boolean;
}

// 원본: reference/src/ts/process/request/openAI/types.ts:3-21
export interface ResponseInputItem {
    content: (
        | {
              type: 'input_text'
              text: string
          }
        | {
              detail: 'high' | 'low' | 'auto'
              type: 'input_image'
              image_url: string
          }
        | {
              type: 'input_file'
              file_data: string
              filename?: string
          }
    )[]
    role: 'user' | 'system' | 'developer'
}

// 원본: reference/src/ts/process/request/openAI/types.ts:23-32
export type ResponseOutputContent =
    | {
        type: 'output_text'
        text: string
        annotations: unknown[]
    }
    | {
        type: 'refusal'
        refusal: string
    }

// 원본: reference/src/ts/process/request/openAI/types.ts:34-39
export interface ResponseOutputItem {
    content: ResponseOutputContent[]
    type: 'message'
    status: 'in_progress' | 'completed' | 'incomplete'
    role: 'assistant'
}

// 원본: reference/src/ts/process/request/openAI/types.ts:41-48
export interface ResponseFunctionCallItem {
    type: 'function_call'
    id?: string
    call_id: string
    name: string
    arguments: string
    status?: string
}

// 원본: reference/src/ts/process/request/openAI/types.ts:50-54
export interface ResponseFunctionCallOutputItem {
    type: 'function_call_output'
    call_id: string
    output: string
}

// 원본: reference/src/ts/process/request/openAI/types.ts:56-66
export interface ResponseReasoningItem {
    type: 'reasoning'
    id?: string
    status?: string
    summary?: unknown
    content?: unknown
    text?: string
    summary_text?: string
    reasoning_text?: string
    reasoning?: string
}

// 원본: reference/src/ts/process/request/openAI/types.ts:68
export type ResponseItem = ResponseInputItem | ResponseOutputItem | ResponseFunctionCallItem | ResponseFunctionCallOutputItem | ResponseReasoningItem

// 원본: reference/src/ts/process/request/openAI/types.ts:70-73
export interface TextContents {
    type: 'text'
    text: string
}

// 원본: reference/src/ts/process/request/openAI/types.ts:75-81
export interface ImageContents {
    type: 'image' | 'image_url'
    image_url: {
        url: string
        detail: string
    }
}

// 원본: reference/src/ts/process/request/openAI/types.ts:83
export type Contents = TextContents | ImageContents

// 원본: reference/src/ts/process/request/openAI/types.ts:85-92 (원본 이름은 ToolCall)
export interface OpenAIToolCall {
    function: {
        name: string
        arguments: string
    }
    id: string
    type: 'function'
}

// 원본: reference/src/ts/process/request/openAI/types.ts:94-100
export interface OpenAIChatFull extends OpenAIChat {
    function_call?: {
        name: string
        arguments: string
    }
    tool_calls?: OpenAIToolCall[]
}

// 원본: reference/src/ts/process/request/openAI/types.ts:102-122
export interface OpenAIChatExtra {
    role: 'system' | 'user' | 'assistant' | 'function' | 'developer' | 'tool'
    content: string | Contents[]
    memo?: string
    name?: string
    removable?: boolean
    attr?: string[]
    multimodals?: MultiModal[]
    thoughts?: string[]
    prefix?: boolean
    reasoning_content?: string
    cachePoint?: boolean
    function?: {
        name: string
        description?: string
        parameters: any
        strict: boolean
    }
    tool_call_id?: string
    tool_calls?: OpenAIToolCall[]
}
