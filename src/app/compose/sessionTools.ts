// AI 도구(MCP 관리자와 내부 도구 묶음)를 이 세션으로 묶는다.
// Risuai 내부 접근 도구가 DB 를 고친 뒤의 저장과 화면 갱신은 도구 호출 뒤에 여기서 한다(AGENTS.md "연결할 때 지킬 것").
// AI 도구의 그래프 기억에는 src/engine/memory/embedding 의 HypaProcesser 를 그대로 넘긴다.
import { collectModuleMcps } from '../../domain/moduleCollect'
import { getChatVar, setChatVar } from '../../engine/cbs/chatVar'
import type { RequestChatData } from '../../engine/contracts/llmRequest'
import type { ToolRuntime } from '../../engine/contracts/tools'
import { HypaProcesser } from '../../engine/memory/embedding/hypaProcesser'
import { createInternalClientFactories } from '../../engine/tools/internal/factories'
import { createMcpManager } from '../../engine/tools/mcp/manager'
import type { McpManager } from '../../engine/tools/mcp/manager'
import { RisuAccessClient } from '../../engine/tools/risuaccess'
import type { HttpClient } from '../../ports/http'
import type { Session } from '../session/session'
import type { ServerContext } from './context'
import type { BrowserPorts } from './browserPorts'
import type { Selection } from './selection'
import type { ServerEngines } from './serverEngines'

export interface SessionTools {
    manager: McpManager
    // 도구를 부른 뒤 저장 시점을 올리고 화면을 다시 그리게 하는 묶음
    runtime: ToolRuntime
}

export function createSessionTools(
    server: ServerContext,
    engines: ServerEngines,
    session: Session,
    selection: Selection,
    http: HttpClient,
    getRequestChatData: () => RequestChatData,
    browser: BrowserPorts,
): SessionTools {
    const { deps } = server
    const getDb = () => server.getDb()
    const varCtx = {
        get db() { return getDb() },
        get selectedCharID() { return selection.selectedCharID() },
    }

    const manager = createMcpManager({
        http,
        ids: deps.ids,
        userDialog: session.dialog,
        urlOpener: browser.urlOpener,
        store: deps.blobStore,
        logger: deps.logger,
        getDatabase: () => getDb(),
        getModuleMcps: () => collectModuleMcps(selection.modules()),
        pluginMcps: engines.pluginMcps,
        internalClients: {
            ...createInternalClientFactories({
                aiAccess: { requestChatData: (...args) => getRequestChatData()(...args) },
                dice: { random: deps.random },
                googleSearch: { http, userDialog: session.dialog, store: deps.blobStore },
                graphMem: {
                    chatVars: {
                        getChatVar: (key: string) => getChatVar(varCtx, key),
                        setChatVar: (key: string, value: string) => setChatVar(varCtx, key, value),
                    },
                    createEmbedder: () => new HypaProcesser({
                        http,
                        blobStore: deps.blobStore,
                        clock: deps.clock,
                        getSettings: () => getDb(),
                        logger: deps.logger,
                    }),
                },
            }),
            'internal:risuai': () => new RisuAccessClient({
                getDatabase: () => getDb(),
                getSelectedCharacter: () => selection.character() as never,
                userDialog: session.dialog,
                getAccessPromptTemplate: () => server.getLanguage().mcpAccessPrompt,
            } as never),
        },
    })

    const runtime: ToolRuntime = {
        getTools: manager.getTools,
        callTool: async (...args) => {
            try {
                return await manager.callTool(...args)
            } finally {
                // 내부 접근 도구가 DB 를 고쳤을 수 있다
                server.markDatabaseChanged(session)
                server.sessions.notifyDatabaseChanged()
            }
        },
        encodeToolCall: manager.encodeToolCall,
        decodeToolCall: manager.decodeToolCall,
    }

    return { manager, runtime }
}
