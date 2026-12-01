// MCP 연결이 주고받는 값의 타입.
import type { MCPTool, RPCToolCallContent } from '../../contracts/tools'

export type { MCPTool, MCPToolWithURL, RPCToolCallContent, RPCToolCallTextContent, RPCToolCallImageAudioContent, RPCToolCallContentResource, toolCallData } from '../../contracts/tools'

// 원본: reference/src/ts/process/mcp/mcplib.ts:5-14
export type MCPPrompt = {
    name: string;              // Unique identifier for the prompt
    description?: string;      // Human-readable description
    arguments?:{               // Optional list of arguments
        name: string;          // Argument identifier
        description?: string;  // Argument description
        required?: boolean;    // Whether argument is required
    }[]
    url?:string
}

// 원본: reference/src/ts/process/mcp/mcplib.ts:23-32
export type JsonRPC = {
    jsonrpc: "2.0",
    id: number | string,
    result?: any,
    error?: {
        code: number,
        message: string,
        data?: any
    }
}

// 원본: reference/src/ts/process/mcp/mcplib.ts:34-38
export type JsonPing = {
    jsonrpc: "2.0",
    id: string,
    method: "ping"
}

// 원본: reference/src/ts/process/mcp/mcplib.ts:40-46
export type RPCRequestResult = {
    rpc:JsonRPC,
    http:{
        status: number,
        headers: Record<string, string>
    }
}

// 원본: reference/src/ts/process/mcp/mcplib.ts:48-51
export type SseEventDetail = {
    mcpClientObjectId: string,
    data: JsonRPC
}

// 원본: reference/src/ts/process/mcp/mcplib.ts:100-110 (serverInfo), mcp.ts 의 getMCPMeta 가 돌려주는 값
export type McpServerInfo = {
    protocolVersion: string,
    capabilities: {
        [key: string]: any
    },
    serverInfo: {
        name: string,
        version: string
    },
    instructions?: string
}

// 원본: reference/src/ts/process/mcp/mcplib.ts:118-130 (registerRefreshToken, getRefreshToken 의 인자와 반환)
export type McpRefreshToken = {
    clientId:string
    clientSecret:string
    refreshToken:string
    tokenUrl:string
}

// 도구 목록과 도구 호출을 갖는 연결의 공통 모양. 외부 서버 연결(MCPClient)과 내부 묶음(MCPClientLike)이 따른다.
// 원본: reference/src/ts/process/mcp/mcp.ts:17-18 (`MCPClient|MCPClientLike`)
export interface McpConnection {
    serverInfo: McpServerInfo
    checkHandshake(): Promise<McpServerInfo> | McpServerInfo
    getToolList(): Promise<MCPTool[]>
    callTool(toolName: string, args: any): Promise<RPCToolCallContent[]>
    destroy(): void
}
