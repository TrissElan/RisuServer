//Although these are TECHNICALLY not MCPs, but for the users, we will stick to that name

import type { MCPTool, McpConnection, McpServerInfo, RPCToolCallContent } from './types'

//template for MCPClient-like classes that can be used in the MCP system
//Original MCPClient is located in src/ts/process/mcp/mcplib.ts

// 내부 도구 묶음(internal:*)과 플러그인이 등록하는 묶음이 따르는 기반 클래스.
// 원본: reference/src/ts/process/mcp/internalmcp.ts:8-54
export class MCPClientLike implements McpConnection {
    url: string;
    serverInfo: McpServerInfo;

    constructor(url: string) {
        this.url = url;
        this.serverInfo = {
            protocolVersion: "2025-03-26",
            capabilities: {
                tools: {}
            },
            serverInfo: {
                name: "Internal Tool",
                version: "1.0.0"
            }
        };
    }

    async checkHandshake() {
        return this.serverInfo;
    }

    async getToolList(): Promise<MCPTool[]> {
        return [];
    }

    async callTool(toolName: string, args: any): Promise<RPCToolCallContent[]> {
        return [{
            type: 'text',
            text: `Tool ${toolName} not implemented`
        }];
    }

    destroy() {
        // No cleanup needed for internal tools
    }
}
