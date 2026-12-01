// 다른 engine 폴더(AI 요청, Lua 등)가 AI 도구 목록과 도구 호출을 인자로 받을 때 쓰는 함수 타입과 결과 모양.
// 만드는 쪽은 src/engine/tools 이다.
import type { MCPTool } from './llmRequest'

export type { MCPTool }

// 원본: reference/src/ts/process/mcp/mcplib.ts:53-56
export type RPCToolCallTextContent = {
    type: 'text',
    text: string
}

// 원본: reference/src/ts/process/mcp/mcplib.ts:58-62
export type RPCToolCallImageAudioContent = {
    type: 'image'|'audio',
    data: string // Base64 encoded image
    mimeType: string // e.g. 'image/png', 'image/jpeg'
}

// 원본: reference/src/ts/process/mcp/mcplib.ts:64-71
export type RPCToolCallContentResource = {
    type: "resource",
    resource: {
        uri: string,
        mimeType: string,
        text: string
    }
}

// 원본: reference/src/ts/process/mcp/mcplib.ts:73
export type RPCToolCallContent = RPCToolCallTextContent | RPCToolCallImageAudioContent | RPCToolCallContentResource

// 원본: reference/src/ts/process/mcp/mcp.ts:13-15
export type MCPToolWithURL = MCPTool & {
    mcpURL: string;
};

// 원본: reference/src/ts/process/mcp/mcp.ts:346-353
export type toolCallData = {
    call: {
        id: string,
        name: string,
        arg: any
    },
    response: RPCToolCallContent[],
}

// 원본: reference/src/ts/process/mcp/mcp.ts:276-279 (getTools)
export type GetTools = () => Promise<MCPToolWithURL[]>

// 원본: reference/src/ts/process/mcp/mcp.ts:281-284 (callTool)
export type CallTool = (methodName: string, args: any) => Promise<RPCToolCallContent[]>

// 원본: reference/src/ts/process/mcp/mcp.ts:360-364 (encodeToolCall). 호출 기록을 저장하고 본문에 넣을 표시 문자열을 돌려준다.
export type EncodeToolCall = (call: toolCallData) => Promise<string>

// 원본: reference/src/ts/process/mcp/mcp.ts:366-383 (decodeToolCall)
export type DecodeToolCall = (text: string) => Promise<toolCallData | undefined>

// AI 요청 영역이 원본의 `callTool, decodeToolCall, encodeToolCall, getTools` 를 부르던 자리에 쓰는 묶음.
export interface ToolRuntime {
    getTools: GetTools
    callTool: CallTool
    encodeToolCall: EncodeToolCall
    decodeToolCall: DecodeToolCall
}
