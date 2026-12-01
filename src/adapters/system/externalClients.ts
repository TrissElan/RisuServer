// AI 요청이 브라우저의 fetch, WebSocket, Ollama 클래스를 직접 쓰던 자리의 Node 구현.
// 원본: reference/src/ts/process/request/request.ts (requestHorde 의 fetch, requestOobaLegacy 의 WebSocket, requestOllama 의 Ollama)
// 모양은 src/engine/llm/request/deps.ts 의 RequestExternalClients 와 같다. adapters 는 engine 을 가져다 쓸 수 없어 모양만 맞춘다.
import { Ollama } from 'ollama/dist/browser.mjs'

export interface ExternalClients {
    fetch(input: string, init?: RequestInit): Promise<Response>
    openWebSocket(url: string): any
    createOllamaClient(options: { host: string, headers?: Record<string, string>, fetch?: (input: string | URL | Request, init?: RequestInit) => Promise<Response> }): { chat(body: any): Promise<any> }
}

export function createNodeExternalClients(): ExternalClients {
    return {
        fetch: (input, init) => fetch(input, init),
        openWebSocket: (url) => new WebSocket(url),
        createOllamaClient: (options) => new Ollama(options as never) as never,
    }
}
