// OpenAI 호환 채팅 요청(OpenAI, OpenRouter, NanoGPT, 역프록시·사용자 지정 주소)의 주소·머리·본문을 만들어 보낸다.
import { LLMFlags, LLMFormat } from '../../../../domain/llm'
import { LLMProvider } from '../../catalog/types'
import { simplifySchema } from '../../../../shared/schema'
import { applyAdditionalParameters, applyParameters, getAdditionalParameters } from '../../params/shared'
import type { OpenAIChatExtra, RequestDataArgumentExtended, requestDataResponse } from '../types'
import { convertToOpenAIChats } from './chatConversion'
import { getLocalNetworkRequestOptions } from './localNetworkOptions'
import { requestMistral } from './mistral'
import { getTranStream } from './stream'
import { textifyReadableStream } from '../../../../shared/textifyReadableStream'
import { wrapToolStream } from './toolStream'
import type { OpenAIArg, OpenAIRequestDeps } from './types'

// 원본: reference/src/ts/process/request/openAI/requests.ts:22-28
function isOfficialOpenAIURL(url: string): boolean {
    try {
        return new URL(url).hostname === 'api.openai.com'
    } catch {
        return false
    }
}

// 원본: reference/src/ts/process/request/openAI/requests.ts:30-33
function shouldUseOpenAIFlexProcessing(aiModel: string, url: string, provider: LLMProvider): boolean {
    const isCustomEndpoint = aiModel === 'reverse_proxy' || aiModel.startsWith('xcustom:::')
    return provider === LLMProvider.OpenAI || (isCustomEndpoint && isOfficialOpenAIURL(url))
}

// 원본: reference/src/ts/process/request/openAI/requests.ts:352-383 (body 의 model 값을 고르는 식)
function getBodyModelName(
    aiModel: string,
    requestModel: string,
    nanogptRequestModel: string,
    openrouterRequestModel: string,
    internalID: string | undefined,
): string {
    return aiModel === 'nanogpt' ? nanogptRequestModel :
        aiModel === 'openrouter' ? openrouterRequestModel :
        requestModel === 'gpt35' ? 'gpt-3.5-turbo'
        : requestModel === 'gpt35_0613' ? 'gpt-3.5-turbo-0613'
        : requestModel === 'gpt35_16k' ? 'gpt-3.5-turbo-16k'
        : requestModel === 'gpt35_16k_0613' ? 'gpt-3.5-turbo-16k-0613'
        : requestModel === 'gpt4' ? 'gpt-4'
        : requestModel === 'gpt45' ? 'gpt-4.5-preview'
        : requestModel === 'gpt4_32k' ? 'gpt-4-32k'
        : requestModel === "gpt4_0613" ? 'gpt-4-0613'
        : requestModel === "gpt4_32k_0613" ? 'gpt-4-32k-0613'
        : requestModel === "gpt4_1106" ? 'gpt-4-1106-preview'
        : requestModel === 'gpt4_0125' ? 'gpt-4-0125-preview'
        : requestModel === "gptvi4_1106" ? 'gpt-4-vision-preview'
        : requestModel === "gpt35_0125" ? 'gpt-3.5-turbo-0125'
        : requestModel === "gpt35_1106" ? 'gpt-3.5-turbo-1106'
        : requestModel === 'gpt35_0301' ? 'gpt-3.5-turbo-0301'
        : requestModel === 'gpt4_0314' ? 'gpt-4-0314'
        : requestModel === 'gpt4_turbo_20240409' ? 'gpt-4-turbo-2024-04-09'
        : requestModel === 'gpt4_turbo' ? 'gpt-4-turbo'
        : requestModel === 'gpt4o' ? 'gpt-4o'
        : requestModel === 'gpt4o-2024-05-13' ? 'gpt-4o-2024-05-13'
        : requestModel === 'gpt4om' ? 'gpt-4o-mini'
        : requestModel === 'gpt4om-2024-07-18' ? 'gpt-4o-mini-2024-07-18'
        : requestModel === 'gpt4o-2024-08-06' ? 'gpt-4o-2024-08-06'
        : requestModel === 'gpt4o-2024-11-20' ? 'gpt-4o-2024-11-20'
        : requestModel === 'gpt4o-chatgpt' ? 'chatgpt-4o-latest'
        : requestModel === 'gpt4o1-preview' ? 'o1-preview'
        : requestModel === 'gpt4o1-mini' ? 'o1-mini'
        : internalID ? internalID
        : (!requestModel) ? 'gpt-3.5-turbo'
        : requestModel
}

// 원본: reference/src/ts/process/request/openAI/requests.ts:35-665
export function createRequestOpenAI(
    deps: OpenAIRequestDeps,
    requestHTTPOpenAI: (
        replacerURL: string,
        body: any,
        headers: Record<string, string>,
        arg: RequestDataArgumentExtended,
        networkOptions?: ReturnType<typeof getLocalNetworkRequestOptions>,
    ) => Promise<requestDataResponse>,
) {
    return async function requestOpenAI(rawArg: RequestDataArgumentExtended): Promise<requestDataResponse> {
        const arg = rawArg as OpenAIArg
        const formated = arg.formated
        const db = deps.getSettings()
        const aiModel = arg.aiModel as string

        let formatedChat: OpenAIChatExtra[] = await convertToOpenAIChats(deps, db, arg, aiModel)

        for (let i = 0; i < (arg.biasString as [string, number][]).length; i++) {
            const bia = (arg.biasString as [string, number][])[i]
            if (bia[0].startsWith('[[') && bia[0].endsWith(']]')) {
                const num = parseInt(bia[0].replace('[[', '').replace(']]', ''))
                arg.bias[num] = bia[1]
                continue
            }

            if (bia[1] === -101) {
                arg.bias = await deps.strongBan(bia[0], arg.bias)
                continue
            }
            const tokens = await deps.tokenizeNum(bia[0])

            for (const token of tokens) {
                arg.bias[token] = bia[1]

            }
        }

        let requestModel = (aiModel === 'reverse_proxy' || aiModel === 'openrouter') ? db.proxyRequestModel : aiModel
        let openrouterRequestModel = db.openrouterRequestModel
        if (aiModel === 'reverse_proxy') {
            requestModel = db.customProxyRequestModel
        }
        if (aiModel === 'nanogpt') {
            requestModel = db.nanogptRequestModel
        }

        if (aiModel === 'openrouter' && db.openrouterRequestModel === 'risu/free') {
            openrouterRequestModel = await deps.getFreeOpenRouterModels()
        }

        if (arg.modelInfo.flags.includes(LLMFlags.DeveloperRole)) {
            formatedChat = formatedChat.map((v) => {
                if (v.role === 'system') {
                    v.role = 'developer'
                }
                return v
            })
        }

        deps.logger?.debug(formatedChat)
        if (arg.modelInfo.format === LLMFormat.Mistral) {
            return requestMistral(deps, db, arg, formatedChat, aiModel)
        }

        db.cipherChat = false
        let body: {
            [key: string]: any
        } = ({
            model: getBodyModelName(aiModel, requestModel, db.nanogptRequestModel, openrouterRequestModel, arg.modelInfo.internalID),
            messages: formatedChat,
            max_tokens: arg.maxTokens,
            logit_bias: arg.bias,
            stream: false,

        })

        if (Object.keys(body.logit_bias).length === 0) {
            delete body.logit_bias
        }

        if (arg.modelInfo.flags.includes(LLMFlags.OAICompletionTokens)) {
            body.max_completion_tokens = body.max_tokens
            delete body.max_tokens
        }

        if (db.generationSeed > 0) {
            body.seed = db.generationSeed
        }

        if ((db.jsonSchemaEnabled || arg.schema) && !arg.modelInfo.flags.includes(LLMFlags.noStructuredOutput)) {
            body.response_format = {
                "type": "json_schema",
                "json_schema": deps.getOpenAIJSONSchema(arg.schema)
            }
        }

        if (db.OAIPrediction) {
            body.prediction = {
                type: "content",
                content: db.OAIPrediction
            }
        }

        if (aiModel === 'openrouter') {
            if (db.openrouterFallback) {
                body.route = "fallback"
            }
            body.transforms = db.openrouterMiddleOut ? ['middle-out'] : []

            if (db.openrouterProvider) {
                const provider: typeof db.openrouterProvider = {} as typeof db.openrouterProvider;
                if (db.openrouterProvider.order?.length) {
                    provider.order = db.openrouterProvider.order;
                }
                if (db.openrouterProvider.only?.length) {
                    provider.only = db.openrouterProvider.only;
                }
                if (db.openrouterProvider.ignore?.length) {
                    provider.ignore = db.openrouterProvider.ignore;
                }
                if (Object.keys(provider).length) {
                    body.provider = provider;
                }
            }

            if (db.useInstructPrompt) {
                delete body.messages
                const prompt = deps.applyChatTemplate(formated)
                body.prompt = prompt
            }
        }

        body = applyParameters(
            db,
            body,
            arg.modelInfo.parameters,
            {},
            arg.mode,
            {
                modelId: arg.modelInfo.id
            }
        )

        if (arg.unifiedReasoning?.reasoningEffort) {
            body.reasoning_effort = arg.unifiedReasoning.reasoningEffort
        }

        if (arg.modelInfo.flags.includes(LLMFlags.geminiBlockOff)) {
            body.safety_settings = [
                { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'OFF' },
                { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'OFF' },
                { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'OFF' },
                { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'OFF' },
                { category: 'HARM_CATEGORY_CIVIC_INTEGRITY', threshold: 'OFF' },
            ]
        }

        if (arg.modelInfo.flags.includes(LLMFlags.deepSeekThinkingToggle)) {
            if (db.deepseekThinkingType === 'enabled') {
                body.thinking = {
                    type: 'enabled',
                    reasoning_effort: db.deepseekReasoningEffort ?? 'high'
                }
                delete body.temperature
                delete body.top_p
                delete body.frequency_penalty
                delete body.presence_penalty
            }
            else {
                body.thinking = { type: 'disabled' }
            }
        }

        if (arg.tools && arg.tools.length > 0) {
            body.tools = arg.tools.map(tool => {
                return {
                    type: 'function',
                    function: {
                        name: tool.name,
                        description: tool.description,
                        parameters: simplifySchema(tool.inputSchema),
                    }
                }
            })
        }

        if (aiModel === 'reverse_proxy' && db.reverseProxyOobaMode) {
            const OobaBodyTemplate = db.reverseProxyOobaArgs as Record<string, any>

            const keys = Object.keys(OobaBodyTemplate)
            for (const key of keys) {
                if (OobaBodyTemplate[key] !== undefined && OobaBodyTemplate[key] !== null) {
                    body[key] = OobaBodyTemplate[key]
                }
            }

        }

        if (deps.supportsInlayImage()) {
            // inlay models doesn't support logit_bias
            // OpenAI's gpt based llm model supports both logit_bias and inlay image
            if (!(
                aiModel.startsWith('gpt') ||
                (aiModel == 'reverse_proxy' && (
                    db.proxyRequestModel?.startsWith('gpt') ||
                    (db.proxyRequestModel === 'custom' && db.customProxyRequestModel.startsWith('gpt'))
                )))) {
                delete body.logit_bias
            }
        }

        let replacerURL = aiModel === 'nanogpt' ? (db.nanogptUseSubscriptionEndpoint ? 'https://nano-gpt.com/api/subscription/v1/chat/completions' : 'https://nano-gpt.com/api/v1/chat/completions') :
            aiModel === 'openrouter' ? "https://openrouter.ai/api/v1/chat/completions" :
            (arg.customURL) ?? ('https://api.openai.com/v1/chat/completions')

        if (arg.modelInfo?.endpoint) {
            replacerURL = arg.modelInfo.endpoint
        }

        let risuIdentify = false
        if (replacerURL.startsWith("risu::")) {
            risuIdentify = true
            replacerURL = replacerURL.replace("risu::", '')
        }

        if (aiModel === 'reverse_proxy' && db.autofillRequestUrl) {
            if (replacerURL.endsWith('v1')) {
                replacerURL += '/chat/completions'
            }
            else if (replacerURL.endsWith('v1/')) {
                replacerURL += 'chat/completions'
            }
            else if (!(replacerURL.endsWith('completions') || replacerURL.endsWith('completions/'))) {
                if (replacerURL.endsWith('/')) {
                    replacerURL += 'v1/chat/completions'
                }
                else {
                    replacerURL += '/v1/chat/completions'
                }
            }
        }

        if (db.openAIFlexProcessing && shouldUseOpenAIFlexProcessing(aiModel, replacerURL, arg.modelInfo.provider)) {
            body.service_tier = 'flex'
        }

        const headers: Record<string, string> = {
            "Authorization": "Bearer " + (arg.key ?? (aiModel === 'nanogpt' ? db.nanogptKey : aiModel === 'reverse_proxy' ? db.proxyKey : (aiModel === 'openrouter' ? db.openrouterKey : db.openAIKey))),
            "Content-Type": "application/json"
        }

        if (arg.modelInfo?.keyIdentifier) {
            headers["Authorization"] = "Bearer " + db.OaiCompAPIKeys[arg.modelInfo.keyIdentifier]
        }
        if (aiModel === 'openrouter') {
            headers["X-Title"] = 'RisuAI'
            headers["HTTP-Referer"] = 'https://risuai.xyz'
        }
        if (aiModel === 'nanogpt' && db.nanogptProvider) {
            headers["X-Provider"] = db.nanogptProvider
        }
        if (risuIdentify) {
            headers["X-Proxy-Risu"] = 'RisuAI'
        }
        if (arg.multiGen) {
            // Check if tools are enabled - multiGen with tools is not supported
            if (arg.tools && arg.tools.length > 0) {
                return {
                    type: 'fail',
                    result: 'MultiGen mode cannot be used with tool calls. Please disable one of them.'
                }
            }
            body.n = db.genTime
        }

        const additionalParams = arg.unifiedAdditionalParams !== undefined
            ? arg.unifiedAdditionalParams
            : getAdditionalParameters(db, aiModel)
        body = applyAdditionalParameters(body, headers, additionalParams)

        // Some aux flows are intentionally non-streaming (e.g. memory/translate).
        // If custom Additional Parameters contains stream=true, force non-stream mode back.
        if (!arg.useStreaming) {
            body.stream = false
        }

        const localNetworkOptions = getLocalNetworkRequestOptions(replacerURL, db, false)
        const streamingLocalNetworkOptions = getLocalNetworkRequestOptions(replacerURL, db, true)

        if (arg.useStreaming) {
            body.stream = true
            // 원본은 여기서 주소를 풀어 보고(잘못된 주소면 예외), 로컬 주소로 스트리밍하면 브라우저·OS 정책을 이유로 거절했다.
            // 거절은 `!isTauri && !isNodeServer` 일 때만이고, 서버판은 isNodeServer 가 참이라 거절하지 않는다.
            new URL(replacerURL)

            if (arg.previewBody) {
                return {
                    type: 'success',
                    result: JSON.stringify({
                        url: replacerURL,
                        body: body,
                        headers: headers
                    })
                }
            }
            const da = await deps.http.fetchNative(replacerURL, {
                body: JSON.stringify(body),
                method: "POST",
                headers: headers,
                signal: arg.abortSignal,
                chatId: arg.chatId,
                interceptor: 'openai_streaming',
                networkRoute: streamingLocalNetworkOptions.networkRoute,
                requestTimeoutMs: streamingLocalNetworkOptions.requestTimeoutMs
            })

            if (da.status !== 200) {
                return {
                    type: "fail",
                    result: await textifyReadableStream(da.body as ReadableStream<Uint8Array>)
                }
            }

            if (!(da.headers.get('Content-Type') as string).includes('text/event-stream')) {
                return {
                    type: "fail",
                    result: await textifyReadableStream(da.body as ReadableStream<Uint8Array>)
                }
            }

            deps.fetchLog.addFetchLog({
                body: body,
                response: "Streaming",
                success: true,
                url: replacerURL,
                status: da.status,
            })

            const transtream = getTranStream(deps, arg)

            ;(da.body as ReadableStream<Uint8Array>).pipeTo(transtream.writable).catch((e) => deps.logger?.error(e))

            return {
                type: 'streaming',
                result: wrapToolStream(deps, transtream.readable, body, headers, replacerURL, arg, streamingLocalNetworkOptions)
            }
        }

        if (arg.previewBody) {
            return {
                type: 'success',
                result: JSON.stringify({
                    url: replacerURL,
                    body: body,
                    headers: headers
                })
            }
        }

        return requestHTTPOpenAI(replacerURL, body, headers, arg, localNetworkOptions)

    }
}
