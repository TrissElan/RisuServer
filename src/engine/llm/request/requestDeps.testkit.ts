// AI 요청 시험용 도우미. 바깥 세계(HTTP, 플러그인, 트리거, 소켓, Ollama)를 가짜로 채운 RequestDeps 를 만든다.
import { vi } from 'vitest'
import { LLMFlags, LLMFormat, LLMTokenizer } from '../../../domain/llm'
import type { GlobalFetchArgs, GlobalFetchResult } from '../../../ports/http'
import type { LLMModel } from '../catalog/types'
import type { RequestDeps, RequestSettings, WebSocketLike } from './deps'
import type { requestDataArgument, requestDataResponse } from './types'

export function makeSettings(over: Record<string, any> = {}): RequestSettings {
    return {
        fallbackModels: { memory: [], emotion: [], translate: [], otherAx: [], model: [] },
        banCharacterset: [],
        fallbackWhenBlankResponse: false,
        antiServerOverloads: false,
        requestRetrys: 2,
        aiModel: 'gpt4o',
        subModel: 'gpt35',
        seperateModelsForAxModels: false,
        seperateModels: { memory: '', emotion: '', translate: '', otherAx: '' },
        maxResponse: 300,
        temperature: 80,
        useStreaming: true,
        genTime: 1,
        extractJson: '',
        customProxyRequestModel: 'proxy-model',
        customAPIFormat: LLMFormat.OpenAICompatible,
        forceReplaceUrl: 'https://proxy.example/v1',
        proxyKey: 'proxy-key',
        customModels: [],
        systemContentReplacement: '',
        systemRoleReplacement: '',
        NAIadventure: false,
        NAIsettings: {
            topK: 1, topP: 2, topA: 3, tailFreeSampling: 4, repetitionPenalty: 5, repetitionPenaltyRange: 6,
            repetitionPenaltySlope: 7, frequencyPenalty: 8, presencePenalty: 9, typicalp: 10,
        },
        novelai: { token: 'nai-token' },
        textgenWebUIStreamURL: 'http://ooba.local:5005/api/v1/generate',
        textgenWebUIBlockingURL: 'http://ooba.local:5000/api/v1/generate',
        localStopStrings: undefined,
        ooba: {
            do_sample: true, top_p: 0.5, typical_p: 0.6, repetition_penalty: 1.1, encoder_repetition_penalty: 1.2,
            top_k: 30, min_length: 1, no_repeat_ngram_size: 2, num_beams: 3, penalty_alpha: 0.1, length_penalty: 1,
            ban_eos_token: false, add_bos_token: true,
        },
        top_p: 0.9,
        top_k: 40,
        mancerHeader: 'mancer-key',
        PresensePenalty: 10,
        frequencyPenalty: 20,
        reverseProxyOobaArgs: {},
        currentPluginProvider: 'plug',
        echoDelay: 0,
        echoMessage: 'Echo Message',
        koboldURL: 'http://kobold.local:5001',
        maxContext: 4000,
        novellistAPI: 'nl-key',
        ainconfig: {
            top_p: 1, top_k: 2, rep_pen: 3, top_a: 4, rep_pen_slope: 5, rep_pen_range: 6, typical_p: 7, badwords: 'bw', stoptokens: 'st',
        },
        ollamaRequestFormat: LLMFormat.Ollama,
        ollamaCloudModel: 'cloud-model',
        ollamaModel: 'local-model',
        ollamaThinkingMode: 'auto',
        ollamaApiKey: 'ollama-key',
        ollamaURL: 'http://ollama.local:11434',
        ollamaModelSource: 'local',
        cohereAPIKey: 'co-key',
        hordeConfig: { apiKey: 'x' },
        // 파라미터 설정
        repetition_penalty: 1.05,
        min_p: 0.02,
        top_a: 0.3,
        reasoningEffort: 1,
        verbosity: 1,
        thinkingTokens: 1024,
        seperateParametersEnabled: false,
        seperateParametersByModel: false,
        seperateParameters: { memory: {}, emotion: {}, translate: {}, otherAx: {}, overrides: {} },
        // 추가 파라미터 설정
        additionalParams: [],
        applyAdditionalParamsToAll: false,
        ...over,
    } as unknown as RequestSettings
}

export function makeModel(over: Partial<LLMModel> = {}): LLMModel {
    return {
        id: 'm',
        name: 'm',
        provider: 0,
        flags: [LLMFlags.hasFullSystemPrompt],
        format: LLMFormat.OpenAICompatible,
        parameters: [],
        tokenizer: LLMTokenizer.tiktokenCl100kBase,
        ...over,
    } as LLMModel
}

export interface FetchCall { url: string, arg?: GlobalFetchArgs }

export interface TestKit {
    deps: RequestDeps
    settings: RequestSettings
    fetchCalls: FetchCall[]
    globalFetchResults: GlobalFetchResult[]
    providerCalls: { name: string, arg: any }[]
    sleeps: number[]
    logs: unknown[][]
    models: Record<string, LLMModel>
    sockets: FakeSocket[]
    rawFetchCalls: { input: string, init?: RequestInit }[]
    rawFetchResponses: Response[]
    ollamaCalls: { options: any, body: any }[]
    ollamaResponse: { value: any }
    triggerCalls: any[]
    triggerResult: { value: any }
    currentChar: { value: any }
    providerResults: { [name: string]: requestDataResponse[] }
}

export class FakeSocket implements WebSocketLike {
    onopen: (() => void) | null = null
    onerror: (() => void) | null = null
    onclose: ((event: { code: number }) => void) | null = null
    onmessage: ((event: { data: string }) => void) | null = null
    sent: string[] = []
    closed = 0
    constructor(public url: string) {}
    send(data: string) { this.sent.push(data) }
    close() { this.closed++ }
}

export function makeKit(over: { settings?: Record<string, any> } = {}): TestKit {
    const kit: TestKit = {
        settings: makeSettings(over.settings),
        fetchCalls: [],
        globalFetchResults: [],
        providerCalls: [],
        sleeps: [],
        logs: [],
        models: {},
        sockets: [],
        rawFetchCalls: [],
        rawFetchResponses: [],
        ollamaCalls: [],
        ollamaResponse: { value: undefined },
        triggerCalls: [],
        triggerResult: { value: undefined },
        currentChar: { value: { type: 'character', name: 'Char' } },
        providerResults: {},
        deps: undefined as unknown as RequestDeps,
    }

    const provider = (name: string) => vi.fn(async (arg: any): Promise<requestDataResponse> => {
        kit.providerCalls.push({ name, arg })
        const queue = kit.providerResults[name]
        if (queue && queue.length > 0) {
            return queue.length > 1 ? queue.shift()! : queue[0]
        }
        return { type: 'success', result: name }
    })

    kit.deps = {
        getSettings: () => kit.settings,
        selection: {
            getCurrentCharacter: () => kit.currentChar.value,
            getCurrentChat: () => ({ message: [], note: '', name: 'chat', localLore: [] }),
        },
        http: {
            async globalFetch(url: string, arg?: GlobalFetchArgs) {
                kit.fetchCalls.push({ url, arg })
                const r = kit.globalFetchResults.length > 1 ? kit.globalFetchResults.shift()! : kit.globalFetchResults[0]
                return r ?? { ok: true, data: {}, headers: {}, status: 200 }
            },
            async fetchNative() { throw new Error('fetchNative not faked') },
        },
        external: {
            async fetch(input: string, init?: RequestInit) {
                kit.rawFetchCalls.push({ input, init })
                const r = kit.rawFetchResponses.length > 1 ? kit.rawFetchResponses.shift()! : kit.rawFetchResponses[0]
                return r
            },
            openWebSocket(url: string) {
                const s = new FakeSocket(url)
                kit.sockets.push(s)
                return s
            },
            createOllamaClient(options: any) {
                return {
                    async chat(body: any) {
                        kit.ollamaCalls.push({ options, body })
                        return kit.ollamaResponse.value
                    },
                }
            },
        },
        providers: {
            requestOpenAI: provider('requestOpenAI'),
            requestOpenAILegacyInstruct: provider('requestOpenAILegacyInstruct'),
            requestOpenAIResponseAPI: provider('requestOpenAIResponseAPI'),
            requestClaude: provider('requestClaude'),
            requestGoogleCloudVertex: provider('requestGoogleCloudVertex'),
        },
        plugins: {
            replacersBeforeRequest: () => before,
            replacersAfterRequest: () => after,
            getProvider: (name: string) => pluginProviders.get(name),
            pluginProcess: async () => ({ success: false, content: 'plugin provider not found' }),
        },
        prompt: {
            getStopStrings: () => ['STOP1', 'STOP2'],
            unstringlizeChat: (text: string, _f: any, char?: string) => `U[${char}]${text}`,
            stringlizeAINChat: (_f: any, char: string, cont: boolean) => `AIN[${char}|${cont}]`,
            unstringlizeAIN: (data: string, _f: any, char?: string) => [['char', `${char}:${data}`]],
            stringlizeNAIChat: (_f: any, char: string, cont: boolean) => `NAI[${char}|${cont}]`,
            applyChatTemplate: (messages: any[]) => 'TEMPLATE:' + messages.map(m => m.content).join('|'),
            oobaParams: ['min_p', 'top_k'],
            novelAIBadWordIds: [[60], [62]],
        },
        getModelInfo: (id?: string | null) => kit.models[id ?? ''] ?? makeModel({ id: id ?? '', format: LLMFormat.OpenAICompatible }),
        getTools: async () => [],
        runTrigger: async (_char: any, _mode: any, arg: any) => {
            kit.triggerCalls.push(arg)
            return kit.triggerResult.value === undefined ? { displayData: arg.displayData } as any : kit.triggerResult.value
        },
        tokenizeNum: async (text: string) => Array.from(text).map(c => c.charCodeAt(0)),
        risuChatParser: (text: string) => text.toUpperCase(),
        risuEscape: (t: string) => `E(${t})`,
        risuUnescape: (t: string) => `UE(${t})`,
        sleep: async (ms: number) => { kit.sleeps.push(ms) },
        messages: { unknownModel: 'Error: Unknown model selected', httpError: 'Error: error in request:' },
        logger: {
            debug: (...a: unknown[]) => { kit.logs.push(a) },
            info: (...a: unknown[]) => { kit.logs.push(a) },
            warn: (...a: unknown[]) => { kit.logs.push(a) },
            error: (...a: unknown[]) => { kit.logs.push(a) },
        },
    }

    const before = new Set<any>()
    const after = new Set<any>()
    const pluginProviders = new Map<string, any>()
    ;(kit as any).before = before
    ;(kit as any).after = after
    ;(kit as any).pluginProviders = pluginProviders
    return kit
}

export function baseArg(over: Partial<requestDataArgument> = {}): requestDataArgument {
    return {
        formated: [
            { role: 'system', content: 'sys' },
            { role: 'user', content: 'hello' },
        ],
        bias: {},
        ...over,
    }
}
