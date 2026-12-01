// AI 요청 처리가 바깥에서 받는 것들의 모양.
// 원본 request.ts 는 설정(getDatabase), 지금 선택된 캐릭터·채팅, 플러그인 저장소, 트리거, 토크나이저, 문자열화,
// 네트워크, 기다리기를 전역·직접 import 로 썼다. 여기서는 모두 인자로 받는다.
import type { Chat, OpenAIChat } from '../../../domain/chat'
import type { character, groupChat } from '../../../domain/character'
import type { Database } from '../../../domain/database'
import type { HttpClient } from '../../../ports/http'
import type { Logger } from '../../../ports/logger'
import type { RisuChatParser } from '../../contracts/cbs'
import type { TokenEncoder } from '../../contracts/tokenizer'
import type { TriggerRunner } from '../../contracts/trigger'
import type { LLMModel } from '../catalog/types'
import type { AdditionalParamSettings, ParameterSettings } from '../params/shared'
import type { RequestProviders } from './providers'
import type { MCPTool } from './types'

// 요청 처리 전체가 읽는 설정. 원본: getDatabase() 의 같은 이름 필드
export type RequestSettings = Pick<Database,
    | 'fallbackModels'
    | 'banCharacterset'
    | 'fallbackWhenBlankResponse'
    | 'antiServerOverloads'
    | 'requestRetrys'
    | 'aiModel'
    | 'subModel'
    | 'seperateModelsForAxModels'
    | 'seperateModels'
    | 'maxResponse'
    | 'temperature'
    | 'useStreaming'
    | 'genTime'
    | 'extractJson'
    | 'customProxyRequestModel'
    | 'customAPIFormat'
    | 'forceReplaceUrl'
    | 'proxyKey'
    | 'customModels'
    | 'systemContentReplacement'
    | 'systemRoleReplacement'
    | 'NAIadventure'
    | 'NAIsettings'
    | 'novelai'
    | 'textgenWebUIStreamURL'
    | 'textgenWebUIBlockingURL'
    | 'localStopStrings'
    | 'ooba'
    | 'top_p'
    | 'top_k'
    | 'mancerHeader'
    | 'PresensePenalty'
    | 'frequencyPenalty'
    | 'reverseProxyOobaArgs'
    | 'currentPluginProvider'
    | 'echoDelay'
    | 'echoMessage'
    | 'koboldURL'
    | 'maxContext'
    | 'novellistAPI'
    | 'ainconfig'
    | 'ollamaRequestFormat'
    | 'ollamaCloudModel'
    | 'ollamaModel'
    | 'ollamaThinkingMode'
    | 'ollamaApiKey'
    | 'ollamaURL'
    | 'ollamaModelSource'
    | 'cohereAPIKey'
    | 'hordeConfig'
    | 'unifiedModels'
    | 'unifiedModelSlots'
    | 'apiKeyPool'
> & ParameterSettings & AdditionalParamSettings

// 원본: reference/src/ts/storage/database.svelte.ts 의 getCurrentCharacter(), getCurrentChat()
export interface CurrentSelection {
    getCurrentCharacter(): character | groupChat
    getCurrentChat(): Chat
}

// 원본: reference/src/ts/plugins/plugins.svelte.ts:432-444
export type PluginV2ProviderArgument = {
    prompt_chat: OpenAIChat[]
    frequency_penalty: number
    min_p: number
    presence_penalty: number
    repetition_penalty: number
    top_k: number
    top_p: number
    temperature: number
    mode: string
    max_tokens: number
}

// 플러그인 공급자가 돌려주는 값. 원본: pluginV2.providers 의 함수 반환, pluginProcess 의 반환
export type PluginProviderResult = { success: boolean, content: string | ReadableStream<string> } | undefined | null | false

// 원본: reference/src/ts/plugins/plugins.svelte.ts:455-466 (pluginV2) 와 950-962 (pluginProcess)
export interface RequestPlugins {
    // 원본: pluginV2.replacerbeforeRequest (비어 있으면 아무것도 하지 않는다)
    replacersBeforeRequest(): Iterable<(content: OpenAIChat[], type: string) => OpenAIChat[] | Promise<OpenAIChat[]>>
    // 원본: pluginV2.replacerafterRequest
    replacersAfterRequest(): Iterable<(content: string, type: string) => string | Promise<string>>
    // 원본: pluginV2.providers.get(name)
    getProvider(name: string): ((arg: PluginV2ProviderArgument, abortSignal?: AbortSignal) => Promise<PluginProviderResult>) | undefined
    // 원본: pluginProcess (플러그인 2.0 은 제거되어 원본에서도 항상 실패를 돌려준다)
    pluginProcess(arg: {
        prompt_chat: OpenAIChat[],
        temperature: number,
        max_tokens: number,
        presence_penalty: number
        frequency_penalty: number
        bias: [string, number][]
    }): Promise<PluginProviderResult>
}

// 원본: reference/src/ts/process/stringlize.ts, models/nai.ts, templates/chatTemplate.ts, prompt.ts 의 함수와 값.
// engine 의 하위 폴더끼리는 서로 가져다 쓰지 않으므로, 연결하는 쪽이 설정·사용자 이름·현재 캐릭터를 묶어 넘긴다.
export interface RequestPromptTools {
    // 원본: getStopStrings(suggesting)
    getStopStrings(suggesting?: boolean): string[]
    // 원본: unstringlizeChat(text, formated, char)
    unstringlizeChat(text: string, formated: OpenAIChat[], char?: string): string
    // 원본: stringlizeAINChat(formated, char, continued)
    stringlizeAINChat(formated: OpenAIChat[], char: string, continued: boolean): string
    // 원본: unstringlizeAIN(data, formated, char)
    unstringlizeAIN(data: string, formated: OpenAIChat[], char?: string): ['char' | 'user', string][]
    // 원본: stringlizeNAIChat(formated, char, continued)
    stringlizeNAIChat(formated: OpenAIChat[], char: string, continued: boolean): string
    // 원본: applyChatTemplate(messages)
    applyChatTemplate(messages: OpenAIChat[]): string
    // 원본: OobaParams (reference/src/ts/process/prompt.ts:255)
    oobaParams: readonly string[]
    // 원본: NovelAIBadWordIds (reference/src/ts/process/models/nai.ts)
    novelAIBadWordIds: readonly (readonly number[])[]
}

// 원본이 브라우저의 WebSocket 을 직접 쓰던 자리(requestOobaLegacy)에 필요한 모양
export interface WebSocketLike {
    onopen: (() => void) | null
    onerror: (() => void) | null
    onclose: ((event: { code: number }) => void) | null
    onmessage: ((event: { data: string }) => void) | null
    send(data: string): void
    close(): void
}

// 원본이 ollama/dist/browser.mjs 의 Ollama 를 직접 만들던 자리(requestOllama)에 필요한 모양
export interface OllamaClientOptions {
    host: string
    headers?: Record<string, string>
    // 원본: 클라우드일 때만 ollamaCloudFetch 를 넣고, 아니면 넣지 않는다
    fetch?: (input: string | URL | Request, init?: RequestInit) => Promise<Response>
}

export interface OllamaChatClient {
    // stream 이 참이면 비동기로 순회되는 조각들을, 아니면 응답 한 덩어리를 돌려준다
    chat(body: any): Promise<any>
}

// 원본이 브라우저의 fetch, WebSocket, Ollama 클래스를 직접 쓰던 자리. Node 구현은 src/adapters 가 맡는다.
export interface RequestExternalClients {
    // 원본: 브라우저 fetch (requestHorde)
    fetch(input: string, init?: RequestInit): Promise<Response>
    // 원본: new WebSocket(url) (requestOobaLegacy)
    openWebSocket(url: string): WebSocketLike
    // 원본: new Ollama({...}) (requestOllama)
    createOllamaClient(options: OllamaClientOptions): OllamaChatClient
}

// 원본: reference/src/lang 의 errors.unknownModel, errors.httpError
export interface RequestMessages {
    unknownModel: string
    httpError: string
}

// 요청 처리 전체가 받는 것
export interface RequestDeps {
    // 호출할 때마다 현재 설정을 돌려준다(원본의 getDatabase())
    getSettings(): RequestSettings
    selection: CurrentSelection
    http: HttpClient
    external: RequestExternalClients
    providers: RequestProviders
    plugins: RequestPlugins
    prompt: RequestPromptTools
    // 원본: getModelInfo
    getModelInfo(id?: string | null): LLMModel
    // 원본: getTools (MCP 도구 목록)
    getTools(): Promise<MCPTool[]>
    // 원본: runTrigger
    runTrigger: TriggerRunner
    // 원본: tokenizeNum
    tokenizeNum: TokenEncoder
    // 원본: risuChatParser
    risuChatParser: RisuChatParser
    // 원본: risuEscape, risuUnescape
    risuEscape(text: string): string
    risuUnescape(text: string): string
    // 원본: sleep
    sleep(ms: number): Promise<void>
    messages: RequestMessages
    // 원본: console.warn / console.error. 없으면 남기지 않는다.
    logger?: Logger
}
