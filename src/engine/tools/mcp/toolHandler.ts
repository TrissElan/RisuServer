import type { MCPTool, RPCToolCallContent } from './types'

// 도구 묶음 하나를 담당하는 처리기의 틀. 내부 묶음(예: internal:risuai)이 여러 처리기를 모아 하나의 연결로 낸다.
// 원본: reference/src/ts/process/mcp/mcplib.ts:75-78
export abstract class MCPToolHandler {
    abstract getTools(): MCPTool[];
    abstract handle(toolName: string, args: any): Promise<RPCToolCallContent[] | null>;
}
