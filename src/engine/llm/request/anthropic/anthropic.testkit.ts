// 테스트 전용. 제품 코드에서 가져오지 않는다.
// Anthropic 요청 단위 테스트용 가짜 바깥 것(HttpClient, 시계, 도구 등).
import { LLMFlags, LLMFormat } from '../../../../domain/llm'
import type { FetchNativeArgs, GlobalFetchArgs, GlobalFetchResult } from '../../../../ports/http'
import type { LLMModel } from '../../catalog/types'
import type { AnthropicArg, AnthropicRequestDeps } from './types'

export interface CapturedNative { url: string, arg: FetchNativeArgs }
export interface CapturedGlobal { url: string, arg: GlobalFetchArgs }

export function makeDb(over: Record<string, any> = {}): any {
    return {
        temperature: 80,
        top_k: 0,
        top_p: 100,
        PresensePenalty: 0,
        frequencyPenalty: 0,
        proxyKey: 'PROXYKEY',
        claudeAPIKey: 'DBKEY',
        autofillRequestUrl: true,
        claude1HourCaching: false,
        thinkingType: 'budget',
        adaptiveThinkingEffort: 'high',
        usePlainFetch: false,
        claudeBatching: false,
        claudeRetrivalCaching: false,
        antiServerOverloads: false,
        jsonSchemaEnabled: false,
        jsonSchema: '',
        additionalParams: [],
        applyAdditionalParamsToAll: false,
        customModels: [],
        seperateParametersEnabled: false,
        ...over,
    }
}

export function makeModel(over: Partial<LLMModel> = {}): LLMModel {
    return {
        id: 'claude-test',
        name: 'Claude Test',
        internalID: 'claude-test-internal',
        provider: 'Anthropic' as any,
        flags: [LLMFlags.hasImageInput, LLMFlags.hasStreaming],
        format: LLMFormat.Anthropic,
        parameters: ['temperature'],
        tokenizer: 0 as any,
        ...over,
    }
}

export function makeArg(model: LLMModel, over: Record<string, any> = {}): AnthropicArg {
    return {
        formated: [
            { role: 'system', content: 'SYS' },
            { role: 'user', content: 'hello' },
        ],
        bias: {},
        maxTokens: 100,
        useStreaming: false,
        modelInfo: model,
        mode: 'model',
        aiModel: 'claude-test',
        ...over,
    } as any
}

export function jsonResponse(data: any, status = 200): Response {
    return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
}

export function sseResponse(events: any[], status = 200): Response {
    const text = events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join('')
    return new Response(text, { status })
}

export function globalOk(data: any): GlobalFetchResult {
    return { ok: true, data, headers: {}, status: 200 }
}

export function makeDeps(opts: {
    db?: any
    globalResponses?: (GlobalFetchResult | ((url: string, arg: GlobalFetchArgs) => GlobalFetchResult))[]
    nativeResponses?: (Response | ((url: string, arg: FetchNativeArgs) => Response))[]
    toolResults?: Record<string, any[]>
    decoded?: Record<string, any>
    now?: number
    uuids?: string[]
    language?: string
} = {}) {
    const db = opts.db ?? makeDb()
    const natives: CapturedNative[] = []
    const globals: CapturedGlobal[] = []
    const globalResponses = [...(opts.globalResponses ?? [])]
    const nativeResponses = [...(opts.nativeResponses ?? [])]
    const fetchLogs: any[] = []
    const toolCalls: { name: string, args: any }[] = []
    const observed: any[] = []
    const sleeps: number[] = []
    const errors: unknown[][] = []
    const uuids = [...(opts.uuids ?? [])]
    let counter = 0
    let nowValue = opts.now ?? 1_700_000_000_000
    const deps: AnthropicRequestDeps = {
        getSettings: () => db,
        http: {
            async globalFetch(url, arg) {
                globals.push({ url, arg: arg as GlobalFetchArgs })
                const r = globalResponses.shift()
                if (!r) throw new Error('no more global responses')
                return typeof r === 'function' ? r(url, arg as GlobalFetchArgs) : r
            },
            async fetchNative(url, arg) {
                natives.push({ url, arg })
                const r = nativeResponses.shift()
                if (!r) throw new Error('no more native responses')
                return typeof r === 'function' ? r(url, arg) : r
            },
        },
        fetchLog: { addFetchLog: (a) => { fetchLogs.push(a); return 0 } },
        clock: { now: () => nowValue },
        ids: { uuid: () => uuids.shift() ?? `uuid-${++counter}` },
        sleep: async (ms) => { sleeps.push(ms); nowValue += ms },
        language: () => opts.language ?? 'en-US',
        tools: {
            async callTool(name, args) { toolCalls.push({ name, args }); return opts.toolResults?.[name] ?? [] },
            async encodeToolCall(call) { return `<tool_call>${call.call.id}${call.call.name}</tool_call>\n\n` },
            async decodeToolCall(text) { return opts.decoded?.[text] },
        },
        extractJSON: (data, format) => `${format}:${data}`,
        registerClaudeObserver: (a) => { observed.push(a) },
        logger: { error: (...a: unknown[]) => { errors.push(a) } },
    }
    return { deps, db, natives, globals, fetchLogs, toolCalls, observed, sleeps, errors }
}

export async function readAll(stream: ReadableStream<any>): Promise<any[]> {
    const out: any[] = []
    const reader = stream.getReader()
    while (true) {
        const { done, value } = await reader.read()
        if (done) break
        out.push(value)
    }
    return out
}
