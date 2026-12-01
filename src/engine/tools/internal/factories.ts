// 내부 도구 묶음을 만드는 함수 모음. MCP 관리자(mcp/manager.ts)의 internalClients 에 그대로 넘긴다.
// 원본: reference/src/ts/process/mcp/mcp.ts:45-77 (internal:* 주소별 클라이언트 만들기)
// internal:fs(파일 도구 묶음)는 AGENTS.md "제외하는 기능"이라 없다.
// internal:risuai 는 연결하는 쪽이 반드시 더한다(manager 의 InternalClientFactories 가 강제한다): `{ ...createInternalClientFactories(deps), 'internal:risuai': () => new RisuAccessClient(...) }`
import type { MCPClientLike } from '../mcp/clientLike'
import { AIAccessClient, type AIAccessDeps } from './aiAccess'
import { DiceClient, type DiceDeps } from './dice'
import { GoogleSearchClient, type GoogleSearchDeps } from './googleSearch'
import { GraphMemClient, type GraphMemDeps } from './graphMem'

export interface InternalClientDeps {
    aiAccess: AIAccessDeps
    dice: DiceDeps
    googleSearch: GoogleSearchDeps
    graphMem: GraphMemDeps
}

export function createInternalClientFactories(deps: InternalClientDeps): Record<string, () => MCPClientLike> {
    return {
        'internal:aiaccess': () => new AIAccessClient(deps.aiAccess),
        'internal:googlesearch': () => new GoogleSearchClient(deps.googleSearch),
        'internal:graphmem': () => new GraphMemClient(deps.graphMem),
        'internal:dice': () => new DiceClient(deps.dice),
    }
}
