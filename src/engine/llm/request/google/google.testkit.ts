// 테스트 전용. 제품 코드에서 가져오지 않는다.
// Google 요청 단위 테스트용 가짜 바깥 것(HttpClient, 인레이 저장, 도구 등).
import { LLMFlags, LLMFormat } from '../../../../domain/llm'
import type { LLMModel } from '../../catalog/types'
import type { FetchNativeArgs } from '../../../../ports/http'
import type { RPCToolCallContent, toolCallData } from '../../../contracts/tools'
import type { GoogleArg, GoogleRequestDeps } from './types'

export interface CapturedFetch { url: string, arg: FetchNativeArgs }

export function makeDb(over: Record<string, any> = {}): any {
    return {
        temperature: 80,
        top_k: 0,
        top_p: 100,
        PresensePenalty: 0,
        frequencyPenalty: 0,
        google: { accessToken: 'DBKEY', projectId: 'proj' },
        vertexRegion: 'us-central1',
        vertexAccessToken: 'TOKEN',
        vertexAccessTokenExpires: 9e12,
        vertexClientEmail: '',
        vertexPrivateKey: '',
        jsonSchemaEnabled: false,
        gptVisionQuality: 'low',
        requestRetrys: 1,
        antiServerOverloads: false,
        simplifiedToolUse: false,
        streamGeminiThoughts: false,
        saveSignatures: false,
        additionalParams: [],
        applyAdditionalParamsToAll: false,
        customModels: [],
        seperateParametersEnabled: false,
        ...over,
    }
}

export function makeModel(over: Partial<LLMModel> = {}): LLMModel {
    return {
        id: 'gemini-test',
        name: 'Gemini Test',
        internalID: 'gemini-test-internal',
        provider: 'GoogleCloud' as any,
        flags: [LLMFlags.hasImageInput, LLMFlags.hasStreaming],
        format: LLMFormat.GoogleCloud,
        parameters: ['temperature'],
        tokenizer: 0 as any,
        ...over,
    }
}

export function makeArg(model: LLMModel, over: Record<string, any> = {}): GoogleArg {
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

export function makeDeps(opts: {
    db?: any
    responses?: (Response | ((url: string, arg: FetchNativeArgs) => Response))[]
    toolResults?: Record<string, RPCToolCallContent[]>
    decoded?: Record<string, toolCallData>
    subtle?: SubtleCrypto | null
    now?: number
    uuids?: string[]
} = {}) {
    const db = opts.db ?? makeDb()
    const fetches: CapturedFetch[] = []
    const responses = [...(opts.responses ?? [])]
    const alerts: string[] = []
    const fetchLogs: any[] = []
    const savedSignatures: { id: string, sig: any }[] = []
    const inlayImages: { src: string, arg: any }[] = []
    const inlayAssets: { id: string, asset: any }[] = []
    const toolCalls: { name: string, args: any }[] = []
    const interceptions: { body: any, type: string }[] = []
    const uuids = [...(opts.uuids ?? [])]
    let counter = 0
    const deps: GoogleRequestDeps = {
        getDatabase: () => db,
        setDatabase: (d) => { Object.assign(db, d) },
        http: {
            async globalFetch() { throw new Error('unused') },
            async fetchNative(url, arg) {
                fetches.push({ url, arg })
                const r = responses.shift()
                if (!r) throw new Error('no more responses')
                return typeof r === 'function' ? r(url, arg) : r
            },
        },
        userDialog: { alertError: (m) => { alerts.push(String(m)) } },
        fetchLog: { addFetchLog: (a) => { fetchLogs.push(a); return 0 } },
        bodyInterceptors: () => [{ id: 'i', callback: async (body, type) => { interceptions.push({ body, type }) } }],
        clock: { now: () => opts.now ?? 1_700_000_000_000 },
        ids: { uuid: () => uuids.shift() ?? `uuid-${++counter}` },
        subtle: opts.subtle ?? null,
        inlay: {
            async writeInlayImage(src, arg) { inlayImages.push({ src, arg }); return arg?.id ?? '' },
            async setInlayAsset(id, asset) { inlayAssets.push({ id, asset }) },
            async saveInlayedSignature(id, sig) { savedSignatures.push({ id, sig }); return id },
        },
        tools: {
            async callTool(name, args) { toolCalls.push({ name, args }); return opts.toolResults?.[name] ?? [] },
            async encodeToolCall(call) { return `<tool_call>${call.call.id}\uF100${call.call.name}</tool_call>\n\n` },
            async decodeToolCall(text) {
                const id = text.trim().split('\uF100')[0]
                return opts.decoded?.[id]
            },
        },
        getGeneralJSONSchema: (schema, excludes) => ({ schema, excludes }),
        extractJSON: (data, format) => `${format}:${data}`,
    }
    return { deps, db, fetches, alerts, fetchLogs, savedSignatures, inlayImages, inlayAssets, toolCalls, interceptions }
}
