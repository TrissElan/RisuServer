// 다른 engine 폴더(AI 요청, 채팅 보내기, 정규식, 토크나이저, 모델 목록, 번역)가 플러그인에서 받아 쓰는 것의 모양.
// 만드는 쪽은 src/engine/plugin/registry 이다. 이 파일은 src/domain 의 타입만 쓴다.
import type { OpenAIChat } from '../../domain/chat'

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

// 원본: reference/src/ts/plugins/plugins.svelte.ts:445-448
export type PluginV2ProviderOptions = {
    tokenizer?: string
    tokenizerFunc?: (content: string) => number[] | Promise<number[]>
}

// 플러그인 공급자가 돌려주는 값. 원본: pluginV2.providers 의 함수 반환(455-456행), pluginProcess 의 반환(958-961행)
export type PluginProviderResult = { success: boolean, content: string | ReadableStream<string> } | undefined | null | false

// 원본: reference/src/ts/plugins/plugins.svelte.ts:456 (pluginV2.providers 의 값)
export type PluginProviderFunction = (arg: PluginV2ProviderArgument, abortSignal?: AbortSignal) => Promise<PluginProviderResult>

// 원본: reference/src/ts/plugins/plugins.svelte.ts:450
export type EditFunction = (content: string) => string | null | undefined | Promise<string | null | undefined>

// 원본: reference/src/ts/plugins/plugins.svelte.ts:451
export type ReplacerBeforeRequestFunction = (content: OpenAIChat[], type: string) => OpenAIChat[] | Promise<OpenAIChat[]>

// 원본: reference/src/ts/plugins/plugins.svelte.ts:463
export type ReplacerAfterRequestFunction = (content: string, type: string) => string | Promise<string>

// 원본: reference/src/ts/plugins/plugins.svelte.ts:452
export type ChatOutputListenerArg = { char: any, chat: any, characterIndex: number, chatIndex: number, messageIndex: number }

// 원본: reference/src/ts/plugins/plugins.svelte.ts:453
export type ChatOutputListener = (arg: ChatOutputListenerArg) => void | Promise<void>

// 원본: reference/src/ts/process/scripts.ts 의 ScriptMode 중 pluginV2[mode] 로 읽히는 이름(plugins.svelte.ts:457-460 의 edit* 집합)
export type PluginScriptHandlerMode = 'editinput' | 'editoutput' | 'editprocess' | 'editdisplay'

// 원본: reference/src/ts/plugins/plugins.svelte.ts:950-957 (pluginProcess 의 인자). 원본 타입의 bias 는 객체로 적혀 있으나
// 부르는 쪽(reference/src/ts/process/request/request.ts:872-948)이 넘기는 biasString 은 [문자열, 숫자] 쌍의 배열이다.
// 플러그인 2.0 은 제거되어 이 인자는 쓰이지 않는다.
export type PluginProcessArg = {
    prompt_chat: OpenAIChat[]
    temperature: number
    max_tokens: number
    presence_penalty: number
    frequency_penalty: number
    bias: [string, number][]
}

// AI 요청이 플러그인에서 받는 것. 원본: pluginV2.replacerbeforeRequest / replacerafterRequest / providers, pluginProcess
export interface PluginRequestHooks {
    // 원본: reference/src/ts/process/request/request.ts:239-240 (비어 있으면 아무것도 하지 않는다)
    replacersBeforeRequest(): Iterable<ReplacerBeforeRequestFunction>
    // 원본: reference/src/ts/process/request/request.ts:285-286
    replacersAfterRequest(): Iterable<ReplacerAfterRequestFunction>
    // 원본: reference/src/ts/process/request/request.ts:872 (pluginV2.providers.get(model))
    getProvider(name: string): PluginProviderFunction | undefined
    // 원본: reference/src/ts/plugins/plugins.svelte.ts:950-962 (플러그인 2.0 은 제거되어 항상 실패를 돌려준다)
    pluginProcess(arg: PluginProcessArg): Promise<{ success: boolean, content: string }>
}

// 정규식 처리가 플러그인에서 받는 것. 원본: reference/src/ts/process/scripts.ts:124-131 (pluginV2[mode])
export interface PluginScriptHooks {
    getScriptHandlers(mode: PluginScriptHandlerMode): Iterable<EditFunction>
}

// 토크나이저가 플러그인에서 받는 것. 원본: reference/src/ts/tokenizer.ts:83, 164 (pluginV2.providerOptions.get)
export interface PluginTokenizerHooks {
    getPluginProviderOptions(name: string): PluginV2ProviderOptions | undefined
}

// 모델 목록이 플러그인에서 받는 것. 원본: reference/src/ts/model/modellist.ts:852, 887 (customV3ProviderMetaStore)
// 모델 한 개의 모양은 src/engine/llm 의 LLMModel 이다. 이 폴더는 llm 을 가져다 쓸 수 없어 만드는 쪽이 모양을 정한다.
export interface PluginModelHooks<TModel extends { id: string }> {
    getPluginModels(): TModel[]
}

// 채팅 보내기가 플러그인에서 받는 것. 원본: reference/src/ts/process/index.svelte.ts:57-77 (pluginV2.chatOutput)
export interface PluginChatHooks {
    chatOutputListeners(): Iterable<ChatOutputListener>
}

// 번역이 플러그인에서 받는 것. 원본: reference/src/ts/plugins/plugins.svelte.ts:946-948 (항상 거짓을 돌려준다)
export interface PluginTranslateHooks {
    translatorPlugin(text: string, from: string, to: string): Promise<false>
}

// 위 모두를 하나로 묶은 것. 만드는 쪽은 src/engine/plugin/registry 의 createPluginHooks 이다.
export interface PluginHooks<TModel extends { id: string }> extends
    PluginRequestHooks, PluginScriptHooks, PluginTokenizerHooks, PluginModelHooks<TModel>, PluginChatHooks, PluginTranslateHooks {}
