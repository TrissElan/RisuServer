// 테스트 전용. 제품 코드에서 가져오지 않는다.
// OpenAI 계열 요청 단위 테스트용 가짜 바깥 것(HttpClient, 알림, 도구 등).
import { vi } from 'vitest'
import { LLMFlags, LLMFormat, LLMTokenizer } from '../../../../domain/llm'
import type { CallTool } from '../../../contracts/tools'
import type { FetchNativeArgs, GlobalFetchArgs, GlobalFetchResult } from '../../../../ports/http'
import { LLMProvider } from '../../catalog/types'
import type { LLMModel } from '../../catalog/types'
import type { OpenAIArg, OpenAIRequestDeps, OpenAISettings } from './types'

// 원본 requests.responses.test.ts:9-34 의 가짜 DB 에, 이 파일들이 읽는 나머지 설정을 채운 것
export function makeSettings(over: Record<string, any> = {}): OpenAISettings {
    return {
        OaiCompAPIKeys: {},
        additionalParams: [],
        applyAdditionalParamsToAll: false,
        autofillRequestUrl: false,
        customModels: [],
        gptVisionQuality: 'high',
        jsonSchema: '{"type":"object","properties":{"answer":{"type":"string"}},"required":["answer"],"additionalProperties":false}',
        jsonSchemaEnabled: false,
        localNetworkMode: false,
        localNetworkTimeoutSec: 600,
        modelTools: [] as string[],
        newOAIHandle: true,
        nanogptKey: 'nanogpt-key',
        nanogptProvider: '',
        nanogptRequestModel: 'nanogpt-model',
        nanogptUseSubscriptionEndpoint: false,
        openAIKey: 'openai-key',
        openrouterKey: 'openrouter-key',
        mistralKey: 'mistral-key',
        proxyKey: 'proxy-key',
        proxyRequestModel: '',
        customProxyRequestModel: 'custom-model',
        openrouterRequestModel: 'openrouter/model',
        openrouterFallback: false,
        openrouterMiddleOut: false,
        openrouterProvider: { order: [], only: [], ignore: [] },
        useInstructPrompt: false,
        generationSeed: -1,
        OAIPrediction: '',
        openAIFlexProcessing: false,
        reverseProxyOobaMode: false,
        reverseProxyOobaArgs: {},
        deepseekThinkingType: 'off',
        deepseekReasoningEffort: 'high',
        cipherChat: true,
        genTime: 1,
        requestRetrys: 0,
        reasoningEffort: 2,
        seperateParametersEnabled: false,
        seperateParametersByModel: {},
        seperateParameters: {},
        simplifiedToolUse: false,
        strictJsonSchema: true,
        temperature: 70,
        top_p: 0.9,
        top_k: 0,
        repetition_penalty: 0,
        min_p: 0,
        top_a: 0,
        thinkingTokens: 0,
        PresensePenalty: 0,
        frequencyPenalty: 0,
        verbosity: 0,
        ...over,
    } as any
}

export function makeModel(over: Partial<LLMModel> = {}): LLMModel {
    return {
        flags: [LLMFlags.DeveloperRole],
        format: LLMFormat.OpenAIResponseAPI,
        id: 'gpt-5-response-api',
        internalID: 'gpt-5',
        name: 'GPT-5 Responses',
        parameters: ['temperature', 'top_p', 'reasoning_effort', 'verbosity'],
        provider: LLMProvider.OpenAI,
        tokenizer: LLMTokenizer.Unknown,
        ...over,
    } as LLMModel
}

// 원본 requests.responses.test.ts:132-155 (baseArg)
export function baseArg(overrides: Record<string, any> = {}): OpenAIArg {
    return {
        aiModel: 'gpt-5-response-api',
        bias: {},
        biasString: [],
        formated: [
            { role: 'system', content: 'Follow policy.' },
            { role: 'user', content: 'Describe this.', multimodals: [{ type: 'image', base64: 'data:image/png;base64,abc' }] },
            { role: 'assistant', content: 'Previous assistant prefill' },
            { role: 'user', content: 'Also read file.', multimodals: [{ type: 'audio', base64: 'data:application/pdf;base64,def' }] },
        ],
        maxTokens: 321,
        mode: 'model',
        modelInfo: makeModel(),
        ...overrides,
    } as any
}

export async function collectStream<T>(stream: ReadableStream<T>): Promise<T[]> {
    const reader = stream.getReader()
    const chunks: T[] = []
    while (true) {
        const { done, value } = await reader.read()
        if (done) {
            return chunks
        }
        chunks.push(value)
    }
}

export function sseStream(events: string[]): ReadableStream<Uint8Array> {
    const encoder = new TextEncoder()
    return new ReadableStream<Uint8Array>({
        start(controller) {
            for (const event of events) {
                controller.enqueue(encoder.encode(event))
            }
            controller.close()
        }
    })
}

export function sseResponse(events: string[], status = 200): Response {
    return new Response(sseStream(events), { status, headers: { 'Content-Type': 'text/event-stream' } })
}

export interface OpenAIDepsKit {
    deps: OpenAIRequestDeps
    db: OpenAISettings
    globalFetch: ReturnType<typeof vi.fn<(url: string, arg?: GlobalFetchArgs) => Promise<GlobalFetchResult>>>
    fetchNative: ReturnType<typeof vi.fn<(url: string, arg: FetchNativeArgs) => Promise<Response>>>
    callTool: ReturnType<typeof vi.fn<CallTool>>
    alertError: ReturnType<typeof vi.fn>
    fetchLogs: any[]
}

// 원본 테스트가 vi.mock 으로 바꿔 놓은 것들을 같은 값으로 채운 가짜 deps
export function makeDeps(dbOver: Record<string, any> = {}, over: Partial<OpenAIRequestDeps> = {}): OpenAIDepsKit {
    const db = makeSettings(dbOver)
    const globalFetch = vi.fn<(url: string, arg?: GlobalFetchArgs) => Promise<GlobalFetchResult>>()
    const fetchNative = vi.fn<(url: string, arg: FetchNativeArgs) => Promise<Response>>()
    const callTool = vi.fn<CallTool>()
    const alertError = vi.fn()
    const fetchLogs: any[] = []
    const schema = { name: 'format', strict: true, schema: { type: 'object', properties: { answer: { type: 'string' } }, required: ['answer'], additionalProperties: false } }
    const deps: OpenAIRequestDeps = {
        getSettings: () => db,
        http: { globalFetch, fetchNative },
        fetchLog: { addFetchLog: (a) => { fetchLogs.push(a); return fetchLogs.length - 1 } },
        userDialog: { alertError },
        messages: { httpError: 'HTTP ' },
        tokenizeNum: async (text: string) => Array.from(text).map((c) => c.charCodeAt(0)),
        strongBan: async (_data, bias) => bias,
        getFreeOpenRouterModels: async () => 'free/model',
        applyChatTemplate: (messages) => messages.map((m) => `${m.role}:${m.content}`).join('|'),
        supportsInlayImage: () => false,
        getOpenAIJSONSchema: () => schema,
        extractJSON: (data: string) => data,
        tools: {
            callTool,
            encodeToolCall: async (call) => `<tool_call>${call.call.id}</tool_call>`,
            decodeToolCall: async () => undefined,
        },
        ...over,
    }
    return { deps, db, globalFetch, fetchNative, callTool, alertError, fetchLogs }
}
