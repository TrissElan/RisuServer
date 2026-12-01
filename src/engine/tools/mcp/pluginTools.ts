// 플러그인이 등록하는 도구 묶음(plugin:*).
// 원본: reference/src/ts/process/mcp/pluginmcp.ts
// 플러그인 영역은 아직 없다. 플러그인이 넘기는 도구 목록과 호출 함수가 이 모양이면 된다.
import { MCPClientLike } from './clientLike'
import type { MCPTool, RPCToolCallContent } from './types'

// 원본: reference/src/ts/process/mcp/pluginmcp.ts:10-17 (CustomPluginMCPClient 생성 인자), 36-41 (registerMCPModule 인자)
export interface PluginMcpIdentity {
    identifier: string;
    name: string;
    version: string;
    description: string;
}

export type PluginMcpGetToolList = () => Promise<MCPTool[]>
export type PluginMcpCallTool = (toolName: string, content: any) => Promise<RPCToolCallContent[]>

// 원본: reference/src/ts/process/mcp/pluginmcp.ts:6-34
export class CustomPluginMCPClient extends MCPClientLike {

    #getToolList: PluginMcpGetToolList;
    #callTool: PluginMcpCallTool;
    constructor(arg: PluginMcpIdentity & {
        getToolList: PluginMcpGetToolList;
        callTool: PluginMcpCallTool;
    }) {
        super(arg.identifier);
        this.serverInfo.serverInfo.name = arg.name;
        this.serverInfo.serverInfo.version = arg.version;
        this.serverInfo.instructions = arg.description;
        this.#getToolList = arg.getToolList;
        this.#callTool = arg.callTool;
    }

    async getToolList() {
        return await this.#getToolList();
    }

    async callTool(toolName: string, args: any) {
        return await this.#callTool(toolName, args);
    }

}

// 플러그인이 등록한 도구 묶음을 담는 곳. 원본은 모듈 전역 Map(registeredCustomPluginMCPs)이었다.
export interface PluginMcpRegistry {
    // 원본: reference/src/ts/process/mcp/pluginmcp.ts:4 (registeredCustomPluginMCPs.get)
    get(identifier: string): CustomPluginMCPClient | undefined
    // 원본: reference/src/ts/process/mcp/pluginmcp.ts:36-54
    registerMCPModule(arg: PluginMcpIdentity, getToolList: PluginMcpGetToolList, callTool: PluginMcpCallTool): Promise<void>
    // 원본: reference/src/ts/process/mcp/pluginmcp.ts:56-58
    unregisterMCPModule(identifier: string): Promise<void>
}

// 원본: reference/src/ts/process/mcp/pluginmcp.ts:4,36-58
export function createPluginMcpRegistry(): PluginMcpRegistry {
    const registeredCustomPluginMCPs: Map<string, CustomPluginMCPClient> = new Map();

    return {
        get: (identifier) => registeredCustomPluginMCPs.get(identifier),

        async registerMCPModule(arg, getToolList, callTool) {
            if (!arg.identifier.startsWith('plugin:')) {
                throw new Error(`MCP module identifier must start with 'plugin:'.`);
            }
            const client = new CustomPluginMCPClient({
                ...arg,
                getToolList,
                callTool,
            });
            registeredCustomPluginMCPs.set(arg.identifier, client);
        },

        async unregisterMCPModule(identifier) {
            registeredCustomPluginMCPs.delete(identifier);
        },
    }
}
