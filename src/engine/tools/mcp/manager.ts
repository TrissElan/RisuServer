// 도구 목록 모으기, 이름으로 도구 찾아 부르기, 연결 관리.
// 원본: reference/src/ts/process/mcp/mcp.ts
// 원본의 모듈 전역(MCPs, callOnlyMCPs)은 이 함수가 돌려주는 객체 안에 둔다.
// 설정(DB), 모듈이 가진 MCP 주소, 내부 묶음을 만드는 함수, 플러그인 등록부는 인자로 받는다.
import type { Database } from '../../../domain/database'
import type { BlobStore } from '../../../ports/blobStore'
import type { HttpClient } from '../../../ports/http'
import type { IdGenerator } from '../../../ports/id'
import type { Logger } from '../../../ports/logger'
import type { UrlOpener } from '../../../ports/urlOpener'
import type { UserDialog } from '../../../ports/userDialog'
import type { MCPToolWithURL, ToolRuntime } from '../../contracts/tools'
import { MCPClient } from './client'
import type { MCPClientLike } from './clientLike'
import { createImportMcpModule } from './importModule'
import type { PluginMcpRegistry } from './pluginTools'
import { createToolCallCodec } from './toolCallStore'
import type { McpConnection, McpRefreshToken, McpServerInfo, RPCToolCallContent } from './types'

// 원본: reference/src/ts/process/mcp/mcp.ts:19-21
const callOnlyMCPUrls = [
    'internal:risuai',
]

// AGENTS.md "제외하는 기능": AI에게 주는 파일 도구 묶음(internal:fs) 12개 전체.
// 원본은 mcp.ts:47-51 에서 이 주소를 FileSystemClient 로 만들었다. 서버판은 만들지 않고, 목록에도 부름에도 나오지 않게 건너뛴다.
export const EXCLUDED_INTERNAL_MCPS: readonly string[] = ['internal:fs']

// 원본: reference/src/ts/process/mcp/mcp.ts:19-21, 45-77
// 원본은 internal:risuai 를 늘 만든다. 만드는 함수가 없으면 타입 오류가 되게 한다.
export type InternalClientFactories = Record<string, () => MCPClientLike> & { 'internal:risuai': () => MCPClientLike }

export interface McpManagerDeps {
    http: HttpClient
    ids: IdGenerator
    userDialog: UserDialog
    urlOpener: UrlOpener
    // 도구 호출 기록(encodeToolCall) 저장
    store: BlobStore
    logger?: Logger
    // 원본: getDatabase() 중 이 폴더가 읽고 고치는 필드(authRefreshes, modules). 원본처럼 제자리에서 고친다.
    getDatabase(): Pick<Database, 'authRefreshes'|'modules'>
    // 원본: reference/src/ts/process/modules.ts:509-513 (getModuleMcps). 매번 새 배열을 돌려준다.
    getModuleMcps(): string[]
    // 내부 도구 묶음을 만드는 함수. 키는 'internal:aiaccess' 같은 주소. internal:risuai 는 반드시 넣는다(원본은 늘 만든다).
    // internal:fs 는 넣지 않는다.
    internalClients: InternalClientFactories
    pluginMcps: PluginMcpRegistry
}

export interface McpManager extends ToolRuntime {
    // 원본: reference/src/ts/process/mcp/mcp.ts:23-233
    initializeMCPs(additionalMCPs?: string[]): Promise<void>
    // 원본: reference/src/ts/process/mcp/mcp.ts:235-249
    getMCPTools(additionalMCPs?: string[]): Promise<MCPToolWithURL[]>
    // 원본: reference/src/ts/process/mcp/mcp.ts:251-258
    getMCPMeta(additionalMCPs?: string[]): Promise<Record<string, McpServerInfo>>
    // 원본: reference/src/ts/process/mcp/mcp.ts:260-274
    callMCPTool(methodName: string, args: any): Promise<RPCToolCallContent[]>
    // 원본: reference/src/ts/process/mcp/mcp.ts:286-344 (importMCPModule)
    importMCPModule(): Promise<void>
}

export function createMcpManager(deps: McpManagerDeps): McpManager {
    const MCPs: Record<string, McpConnection> = {};
    const callOnlyMCPs: Record<string, McpConnection> = {};
    const codec = createToolCallCodec({ store: deps.store, ids: deps.ids })

    // 원본: reference/src/ts/process/mcp/mcp.ts:23-233
    async function initializeMCPs(additionalMCPs?:string[]) {
        const mcpUrls = [...deps.getModuleMcps()]
        if(additionalMCPs && additionalMCPs.length > 0) {
            for(const mcp of additionalMCPs) {
                if(!mcpUrls.includes(mcp)) {
                    mcpUrls.push(mcp);
                }
            }
        }
        const callOnlyMCPUrlsThatIsNotInDefault:string[] = [];
        for(const mcp of callOnlyMCPUrls) {
            if(!mcpUrls.includes(mcp)) {
                mcpUrls.push(mcp);
                callOnlyMCPUrlsThatIsNotInDefault.push(mcp);
            }
        }
        for(const mcp of mcpUrls) {
            if(!MCPs[mcp]) {

                let mcpUrl = mcp;

                if(mcp.startsWith('internal:')) {
                    if(EXCLUDED_INTERNAL_MCPS.includes(mcp)) {
                        continue;
                    }
                    const factory = deps.internalClients[mcp]
                    if(factory) {
                        MCPs[mcp] = factory();
                    }

                    await MCPs[mcp].checkHandshake();
                    continue;
                }

                if(mcp.startsWith('plugin:')){
                    const customMCP = deps.pluginMcps.get(mcp);
                    if(customMCP){
                        MCPs[mcp] = customMCP;
                        await MCPs[mcp].checkHandshake();
                        continue;
                    }
                }
                if(mcp.startsWith('stdio:')){
                    const MCPJSON = mcp.slice('stdio:'.length);
                    try {
                        const MCPData = JSON.parse(MCPJSON);
                        if(MCPData.url) {
                            mcpUrl = MCPData.url;
                        }
                        else if(MCPData.command && MCPData.args) {
                            // 원본: Node 서버판(isTauri 거짓)은 여기서 항상 이 오류다.
                            throw new Error('stdio MCPs are only supported in Local Version');
                        }
                        else {
                            throw new Error('MCP JSON does not contain a valid URL');
                        }
                    }
                    catch (error) {
                        throw new Error(`Failed to parse MCP JSON: ${error}`);
                    }
                }

                const registerRefresh = (arg: McpRefreshToken) => {
                    deps.getDatabase().authRefreshes.push({
                        url: mcp,
                        ...arg
                    })
                }

                const getRefresh = async () => {
                    return deps.getDatabase().authRefreshes.find(refresh => refresh.url === mcp);
                }

                try {

                    if(
                        !mcpUrl.startsWith('https://') &&
                        !mcpUrl.startsWith('http://')
                    ){
                        throw new Error('Invalid MCP URL');
                    }

                    const mcpClient = new MCPClient(mcpUrl, {
                        http: deps.http,
                        ids: deps.ids,
                        userDialog: deps.userDialog,
                        urlOpener: deps.urlOpener,
                        logger: deps.logger,
                    });
                    mcpClient.registerRefreshToken = registerRefresh;
                    mcpClient.getRefreshToken = getRefresh;
                    await mcpClient.checkHandshake()
                    MCPs[mcp] = mcpClient;
                } catch (error) {
                    deps.logger?.error(`MCP: Failed to initialize MCP at ${mcp}:`, error);
                }
            }
        }

        for(const key of Object.keys(MCPs)) {
            if(!mcpUrls.includes(key)) {
                MCPs[key].destroy()
                delete MCPs[key];
            }
        }

        for(const mcp of callOnlyMCPUrlsThatIsNotInDefault) {
            if(MCPs[mcp]) {
                callOnlyMCPs[mcp] = MCPs[mcp];
                delete MCPs[mcp];
            }
        }
    }

    // 원본: reference/src/ts/process/mcp/mcp.ts:235-249
    async function getMCPTools(additionalMCPs?:string[]) {
        await initializeMCPs(additionalMCPs);
        const tools:MCPToolWithURL[] = [];
        for(const key of Object.keys(MCPs)) {
            const t = (await MCPs[key].getToolList()).map(tool => {
                return {
                    ...tool,
                    mcpURL: key
                }
            })

            tools.push(...t);
        }
        return tools;
    }

    // 원본: reference/src/ts/process/mcp/mcp.ts:251-258
    async function getMCPMeta(additionalMCPs?:string[]) {
        await initializeMCPs(additionalMCPs);
        const meta:Record<string, McpServerInfo> = {};
        for(const key of Object.keys(MCPs)) {
            meta[key] = MCPs[key].serverInfo
        }
        return meta;
    }

    // 원본: reference/src/ts/process/mcp/mcp.ts:260-274
    async function callMCPTool(methodName:string, args:any):Promise<RPCToolCallContent[]> {
        await initializeMCPs();
        const combinedMCPs = {...MCPs, ...callOnlyMCPs};
        for(const key of Object.keys(combinedMCPs)) {
            const tools = await combinedMCPs[key].getToolList();
            const tool = tools.find(t => t.name === methodName);
            if(tool) {
                return await combinedMCPs[key].callTool(methodName, args);
            }
        }
        return  [{
            type: 'text',
            text: `Tool ${methodName} not found on any MCP`
        }]
    }

    const importMCPModule = createImportMcpModule({
        userDialog: deps.userDialog,
        ids: deps.ids,
        getDatabase: deps.getDatabase,
        getMCPMeta,
        logger: deps.logger,
    })

    return {
        initializeMCPs,
        getMCPTools,
        getMCPMeta,
        callMCPTool,
        //Currently just a wrapper for getMCPTools, but can be extended later for more than MCPs
        // 원본: reference/src/ts/process/mcp/mcp.ts:276-279
        getTools: () => getMCPTools(),
        //Currently just a wrapper for callMCPTool, but can be extended later for more than MCPs
        // 원본: reference/src/ts/process/mcp/mcp.ts:281-284
        callTool: (methodName, args) => callMCPTool(methodName, args),
        importMCPModule,
        encodeToolCall: codec.encodeToolCall,
        decodeToolCall: codec.decodeToolCall,
    }
}
