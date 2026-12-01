// 사용자가 입력한 MCP 주소로 모듈을 만들어 설정에 더한다.
// 원본: reference/src/ts/process/mcp/mcp.ts:286-344 (importMCPModule)
import type { Database } from '../../../domain/database'
import type { IdGenerator } from '../../../ports/id'
import type { Logger } from '../../../ports/logger'
import type { UserDialog } from '../../../ports/userDialog'
import type { McpServerInfo } from './types'

// 원본 목록에서 AGENTS.md "제외하는 기능"인 파일 도구 묶음(internal:fs)을 뺀 것.
export const IMPORT_MCP_CHOICES: [string, string][] = [
    ['internal:aiaccess', 'LLM Call Client (internal:aiaccess)'],
    ['internal:risuai', 'Risu Access Client (internal:risuai)'],
    ['internal:googlesearch', 'Google Search Client (internal:googlesearch)'],
    ['internal:dice', 'Dice Tool Client (internal:dice)'],
    ['internal:graphmem', 'Graph Memory Client (internal:graphmem)'],
    ['https://mcp.paypal.com/sse', 'PayPal MCP (https://mcp.paypal.com/sse)'],
    ['https://mcp.linear.app/sse', 'Linear MCP (https://mcp.linear.app/sse)'],
    ['https://rag-mcp-2.whatsmcp.workers.dev/sse', 'OneContext MCP (https://rag-mcp-2.whatsmcp.workers.dev/sse)'],
    ['https://browser.mcp.cloudflare.com/sse', 'Cloudflare Browser MCP (https://browser.mcp.cloudflare.com/sse)'],
    ['https://mcp.deepwiki.com/mcp', 'DeepWiki MCP (https://mcp.deepwiki.com/mcp)'],
]

export interface ImportMcpModuleDeps {
    userDialog: UserDialog
    ids: IdGenerator
    getDatabase(): Pick<Database, 'modules'>
    getMCPMeta(additionalMCPs?: string[]): Promise<Record<string, McpServerInfo>>
    logger?: Logger
}

export function createImportMcpModule(deps: ImportMcpModuleDeps): () => Promise<void> {
    return async function importMCPModule(){
        const x = await deps.userDialog.alertInput('Please enter the URL of the MCP module to import:', IMPORT_MCP_CHOICES)

        if(
            !x.startsWith('http://localhost') &&
            !x.startsWith('http://127') &&
            !x.startsWith('https:') &&
            !x.startsWith('internal:') &&
            !x.startsWith('stdio:') &&
            !x.startsWith('plugin:')
        ){
            deps.userDialog.alertError('Invalid URL');
            return;
        }
        try {
            const metas = (await deps.getMCPMeta([x]))
            deps.logger?.debug(metas)
            const meta = metas[x];
            if(!meta) {
                deps.userDialog.alertError('MCP module not found or invalid URL');
                return;
            }
            const db = deps.getDatabase();
            db.modules.push({
                name: meta.serverInfo.name,
                description: "MCP from " + x,
                mcp: {
                    url: x
                },
                id: deps.ids.uuid(),
                lorebook: [{
                    comment: "MCP Info",
                    content: `@@mcp\n\n<MCP Info>Name:${meta.serverInfo.name}\nVersion:${meta.serverInfo.version}\nInst:${meta.instructions ?? 'None'}</MCP Info>`,
                    key: '',
                    alwaysActive: true,
                    secondkey: "",
                    insertorder: 0,
                    mode: "normal",
                    selective: false
                }]
            })
            deps.userDialog.alertNormal(`MCP module imported successfully!\nName: ${meta.serverInfo.name}`);

        } catch (error) {
            deps.userDialog.alertError(error as Error)
        }
    }
}
