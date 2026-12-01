import { LLMFormat, LLMTokenizer } from '../../../../domain/llm'
import {
    parseUnifiedAdditionalParams,
    resolveUnifiedModelApiKey,
    resolveUnifiedModelFlags,
    resolveUnifiedModelUrl,
    resolveUnifiedSystemPromptMode,
    resolveUnifiedTextModel,
} from '../../../../domain/unifiedModel'
import type { UnifiedModel } from '../../../../domain/unifiedModel'
import { safeStructuredClone } from '../../../../shared/clone'
import { LLMProvider } from '../../catalog/types'
import type { LLMModel } from '../../catalog/types'
import type { RequestDeps } from '../deps'
import type { ModelModeExtended, RequestDataArgumentExtended, StreamResponseChunk, requestDataArgument, requestDataResponse } from '../types'
import { requestCohere } from './cohere'
import { requestEcho } from './echo'
import { requestHorde } from './horde'
import { requestKobold } from './kobold'
import { requestNovelAI } from './novelAI'
import { requestNovelList } from './novelList'
import { requestOoba, requestOobaLegacy } from './ooba'
import { requestOllama } from './ollama'
import { requestPlugin } from './plugin'
import { reformater } from './reformater'
import { requestWebLLM } from './webLLM'

export type ChatDataMainFn = (arg:requestDataArgument, model:ModelModeExtended, abortSignal?:AbortSignal|null) => Promise<requestDataResponse>

function buildUnifiedModelInfo(um: UnifiedModel): LLMModel {
    const flags = resolveUnifiedModelFlags(um)
    switch (um.format) {
        case 'openai-responses':
            return {
                id: `unified:::${um.id}`,
                name: um.name,
                internalID: um.model,
                format: LLMFormat.OpenAIResponseAPI,
                tokenizer: LLMTokenizer.tiktokenCl100kBase,
                provider: LLMProvider.AsIs,
                flags,
                parameters: ['temperature', 'top_p'],
            }
        case 'anthropic':
            return {
                id: `unified:::${um.id}`,
                name: um.name,
                internalID: um.model,
                format: LLMFormat.Anthropic,
                tokenizer: LLMTokenizer.Claude,
                provider: LLMProvider.AsIs,
                flags,
                parameters: ['temperature', 'top_p', 'top_k'],
            }
        case 'gemini':
            return {
                id: `unified:::${um.id}`,
                name: um.name,
                internalID: um.model,
                format: LLMFormat.GoogleCloud,
                tokenizer: LLMTokenizer.GoogleCloud,
                provider: LLMProvider.AsIs,
                flags,
                parameters: ['temperature', 'top_p', 'top_k'],
            }
        default:
            return {
                id: `unified:::${um.id}`,
                name: um.name,
                internalID: um.model,
                format: LLMFormat.OpenAICompatible,
                tokenizer: LLMTokenizer.tiktokenCl100kBase,
                provider: LLMProvider.AsIs,
                flags,
                parameters: ['temperature', 'top_p', 'frequency_penalty', 'presence_penalty'],
            }
    }
}

async function collectDecoupledStream(
    stream: ReadableStream<StreamResponseChunk>,
    abortSignal?: AbortSignal | null,
): Promise<string> {
    const reader = stream.getReader()
    const onAbort = () => {
        reader.cancel().catch(() => {})
    }
    abortSignal?.addEventListener('abort', onAbort, { once: true })
    let lastText = ''
    try {
        while (true) {
            if (abortSignal?.aborted) {
                break
            }
            const { value, done } = await reader.read()
            if (value) {
                const firstKey = Object.keys(value)[0]
                if (firstKey !== undefined && typeof value[firstKey] === 'string') {
                    lastText = value[firstKey]
                }
            }
            if (done) {
                break
            }
        }
    } finally {
        abortSignal?.removeEventListener('abort', onAbort)
        try {
            reader.releaseLock()
        } catch {
            // 이미 해제된 경우 무시
        }
    }
    return lastText
}

// 원본: reference/src/ts/process/request/request.ts:435-534
export function createRequestChatDataMain(deps: RequestDeps): ChatDataMainFn {
    return async function requestChatDataMain(arg:requestDataArgument, model:ModelModeExtended, abortSignal:AbortSignal|null=null):Promise<requestDataResponse> {
        const db = deps.getSettings()
        const targ:RequestDataArgumentExtended = arg
        const currentChat = deps.selection.getCurrentChat()
        const unifiedModel = arg.staticModel ? undefined : resolveUnifiedTextModel(db, currentChat, model)

        if (unifiedModel) {
            targ.aiModel = `unified:::${unifiedModel.id}`
            targ.modelInfo = buildUnifiedModelInfo(unifiedModel)
        } else {
            targ.aiModel = arg.staticModel ? arg.staticModel : (model === 'model' ? db.aiModel : db.subModel)
            targ.modelInfo = deps.getModelInfo(targ.aiModel)
            if(db.seperateModelsForAxModels && !arg.staticModel){
                const separateModels = db.seperateModels as Record<string, string>
                if(separateModels[model]){
                    targ.aiModel = separateModels[model]
                    targ.modelInfo = deps.getModelInfo(targ.aiModel)
                }
            }
        }

        if(arg.blockPlugins && targ.modelInfo.id.startsWith('pluginmodel:::')){
            return {
                type: 'fail',
                result: 'Plugin calls are blocked by the caller.'
            }
        }

        targ.formated = safeStructuredClone(arg.formated)
        targ.maxTokens = arg.maxTokens ?? (unifiedModel?.maxResponse !== undefined ? unifiedModel.maxResponse : db.maxResponse)
        targ.temperature = arg.temperature ?? (unifiedModel?.temperature !== undefined ? unifiedModel.temperature : (db.temperature / 100))
        targ.bias = arg.bias
        targ.currentChar = arg.currentChar
        const decoupledStreaming = unifiedModel?.decoupledStreaming === true && !arg.previewBody
        const streamEnabled = decoupledStreaming
            ? true
            : (unifiedModel?.useStreaming !== undefined ? unifiedModel.useStreaming : db.useStreaming)
        targ.useStreaming = arg.forceStreaming
            ? true
            : decoupledStreaming
                ? true
                : streamEnabled && arg.useStreaming
        targ.continue = arg.continue ?? false
        targ.biasString = arg.biasString ?? []
        targ.multiGen = ((db.genTime > 1 && targ.aiModel.startsWith('gpt') && (!arg.continue)) && (!arg.noMultiGen))
        targ.abortSignal = abortSignal ?? undefined
        targ.mode = model
        targ.extractJson = arg.extractJson ?? db.extractJson
        if (unifiedModel) {
            targ.useFullUrl = unifiedModel.useFullUrl === true
            targ.customURL = unifiedModel.format === 'gemini' && !unifiedModel.useFullUrl
                ? (unifiedModel.baseUrl.trim() || 'https://generativelanguage.googleapis.com/v1beta')
                : resolveUnifiedModelUrl(unifiedModel, { streaming: targ.useStreaming })
            targ.key = resolveUnifiedModelApiKey(db, unifiedModel)
            targ.unifiedReasoning = {
                thinkingMode: unifiedModel.thinkingMode,
                reasoningEffort: unifiedModel.reasoningEffort,
                thinkingBudget: unifiedModel.thinkingBudget,
            }
            targ.unifiedAdditionalParams = parseUnifiedAdditionalParams(unifiedModel.additionalParams)
        } else {
            if(targ.aiModel === 'reverse_proxy'){
                targ.modelInfo.internalID = db.customProxyRequestModel
                targ.modelInfo.format = db.customAPIFormat
                targ.customURL = db.forceReplaceUrl
                targ.key = db.proxyKey
            }
            if(targ.aiModel.startsWith('xcustom:::')){
                const found = db.customModels.find(m => m.id === targ.aiModel)
                targ.customURL = found?.url
                targ.key = found?.key
            }
        }

        const format = targ.modelInfo.format
        const mergeSystemPromptsToTop = unifiedModel
            ? resolveUnifiedSystemPromptMode(unifiedModel) === 'mergeTop'
            : false

        targ.formated = reformater(db, targ.formated, targ.modelInfo, { mergeSystemPromptsToTop })

        const dispatch = async (): Promise<requestDataResponse> => {
            switch(format){
                case LLMFormat.OpenAICompatible:
                case LLMFormat.Mistral:
                case LLMFormat.NanoGPT:
                    return deps.providers.requestOpenAI(targ)
                case LLMFormat.NanoGPTResponses:
                    return deps.providers.requestOpenAIResponseAPI(targ)
                case LLMFormat.NanoGPTMessages:
                    return deps.providers.requestClaude(targ)
                case LLMFormat.NanoGPTLegacy:
                    return deps.providers.requestOpenAILegacyInstruct(targ)
                case LLMFormat.OpenAILegacyInstruct:
                    return deps.providers.requestOpenAILegacyInstruct(targ)
                case LLMFormat.NovelAI:
                    return requestNovelAI(deps, targ)
                case LLMFormat.OobaLegacy:
                    return requestOobaLegacy(deps, targ)
                case LLMFormat.Plugin:
                    return requestPlugin(deps, targ)
                case LLMFormat.Ooba:
                    return requestOoba(deps, targ)
                case LLMFormat.VertexAIGemini:
                case LLMFormat.GoogleCloud:
                    return deps.providers.requestGoogleCloudVertex(targ)
                case LLMFormat.Kobold:
                    return requestKobold(deps, targ)
                case LLMFormat.NovelList:
                    return requestNovelList(deps, targ)
                case LLMFormat.Ollama:
                    return requestOllama(deps, targ)
                case LLMFormat.Cohere:
                    return requestCohere(deps, targ)
                case LLMFormat.Anthropic:
                case LLMFormat.AnthropicLegacy:
                case LLMFormat.AWSBedrockClaude:
                    return deps.providers.requestClaude(targ)
                case LLMFormat.Horde:
                    return requestHorde(deps, targ)
                case LLMFormat.WebLLM:
                    return requestWebLLM(targ)
                case LLMFormat.OpenAIResponseAPI:
                    return deps.providers.requestOpenAIResponseAPI(targ)
                case LLMFormat.Echo:
                    return requestEcho(deps, targ)
            }

            return {
                type: 'fail',
                result: (deps.messages.unknownModel)
            }
        }

        const res = await dispatch()
        const modelTag = res.model ?? (unifiedModel ? `unified:::${unifiedModel.id}` : undefined)
        if (decoupledStreaming && res.type === 'streaming') {
            const collected = await collectDecoupledStream(res.result, abortSignal)
            return {
                type: 'success',
                result: collected,
                ...(res.special ? { special: res.special } : {}),
                ...(modelTag ? { model: modelTag } : {}),
            }
        }
        if (unifiedModel && !res.model && res.type !== 'fail') {
            return { ...res, model: modelTag }
        }
        return res
    }
}
