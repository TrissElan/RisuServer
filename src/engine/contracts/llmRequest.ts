// 다른 engine 폴더가 AI 요청을 인자로 받을 때 쓰는 함수 타입과 그 인자·응답 타입.
// src/engine/llm 을 가져다 쓸 수 없는 가장 아래 계층이므로 src/domain 의 타입만 쓴다.
// src/engine/llm/request/types.ts 가 이 파일의 타입을 다시 내보내 한 벌만 있게 한다.
import type { OpenAIChat } from '../../domain/chat'
import type { character } from '../../domain/character'

// 원본: reference/src/ts/process/mcp/mcplib.ts:16-21
export type MCPTool = {
    name: string
    description: string
    inputSchema: any // JSON schema for input validation
    annotations?: any // Annotations for the tool, can be used for documentation or metadata
}

// 원본: reference/src/ts/process/request/shared.ts:20 (src/engine/llm/params/shared.ts 에도 같은 문자열 합집합이 있다)
export type ModelModeExtended = 'model' | 'submodel' | 'memory' | 'emotion' | 'otherAx' | 'translate'

// 원본: reference/src/ts/process/request/request.ts:29-54
export interface requestDataArgument{
    formated: OpenAIChat[]
    bias: {[key:number]:number}
    biasString?: [string,number][]
    currentChar?: character
    temperature?: number
    maxTokens?:number
    PresensePenalty?: number
    frequencyPenalty?: number,
    useStreaming?:boolean
    forceStreaming?:boolean
    isGroupChat?:boolean
    useEmotion?:boolean
    continue?:boolean
    chatId?:string
    noMultiGen?:boolean
    schema?:string
    extractJson?:string
    imageResponse?:boolean
    previewBody?:boolean
    staticModel?: string
    escape?:boolean
    tools?: MCPTool[]
    rememberToolUsage?: boolean
    blockPlugins?:boolean
}

// 원본: reference/src/ts/process/request/request.ts:93
export interface StreamResponseChunk{[key:string]:string}

// 원본: reference/src/ts/process/request/request.ts:68-91
export type requestDataResponse = {
    type: 'success'|'fail'
    result: string
    noRetry?: boolean,
    special?: {
        emotion?: string
    },
    failByServerError?: boolean
    model?: string
}|{
    type: "streaming",
    result: ReadableStream<StreamResponseChunk>,
    special?: {
        emotion?: string
    }
    model?: string
}|{
    type: "multiline",
    result: ['user'|'char',string][],
    special?: {
        emotion?: string
    }
    model?: string
}

// 원본: reference/src/ts/process/request/request.ts:205 (requestChatData 의 인자와 반환 모양)
// 원본은 설정(DB)과 "지금 선택된 캐릭터·채팅"을 전역에서 읽었다. 이 함수를 만드는 쪽(src/engine/llm/request)이 그 값을 묶어 넣는다.
export type RequestChatData = (
    arg: requestDataArgument,
    model: ModelModeExtended,
    abortSignal?: AbortSignal | null,
) => Promise<requestDataResponse>
