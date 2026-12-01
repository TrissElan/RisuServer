// Anthropic API, 역프록시, AWS Bedrock 로 가는 Claude 요청의 주소·머리·본문을 만들어 보낸다.
// 원본: reference/src/ts/process/request/anthropic.ts:72-905 (requestClaude)
import { LLMFlags, LLMFormat } from '../../../../domain/llm'
import { simplifySchema } from '../../../../shared/schema'
import { localeLowerCase } from '../../../../shared/locale'
import { resolveClaudeThinkingType } from '../../catalog/types'
import { applyAdditionalParameters, applyParameters, getAdditionalParameters } from '../../params/shared'
import type { RequestDataArgumentExtended, requestDataResponse } from '../types'
import { requestClaudeBatch } from './batch'
import { requestClaudeBedrock } from './bedrock'
import { convertToClaudeChats, normalizeClaudeChats, restoreToolCalls } from './chatConversion'
import { createRequestClaudeHTTP } from './requestHttp'
import type { AnthropicArg, AnthropicRequestDeps, Claude3ExtendedChat } from './types'

// 원본: reference/src/ts/process/request/anthropic.ts:72
export function createRequestClaude(deps: AnthropicRequestDeps) {
    const requestClaudeHTTP = createRequestClaudeHTTP(deps)

    // 원본: reference/src/ts/process/request/anthropic.ts:72-905
    return async function requestClaude(rawArg:RequestDataArgumentExtended):Promise<requestDataResponse> {
        const arg = rawArg as AnthropicArg
        const formated = arg.formated
        const db = deps.getSettings()
        const aiModel = arg.aiModel
        const useStreaming = arg.useStreaming
        const ollamaCloudAnthropic = aiModel === 'ollama-cloud'
        let replacerURL = arg.customURL ?? ('https://api.anthropic.com/v1/messages')
        let apiKey = arg.key || ((aiModel === 'reverse_proxy') ? db.proxyKey : db.claudeAPIKey)
        const maxTokens = arg.maxTokens
        if(aiModel === 'reverse_proxy' && db.autofillRequestUrl){
            if(replacerURL.endsWith('v1')){
                replacerURL += '/messages'
            }
            else if(replacerURL.endsWith('v1/')){
                replacerURL += 'messages'
            }
            else if(!(replacerURL.endsWith('messages') || replacerURL.endsWith('messages/'))){
                if(replacerURL.endsWith('/')){
                    replacerURL += 'v1/messages'
                }
                else{
                    replacerURL += '/v1/messages'
                }
            }
        }

        const converted = convertToClaudeChats(formated, db.claude1HourCaching)
        const claudeChat = converted.claudeChat
        let systemPrompt = converted.systemPrompt
        const normalized = normalizeClaudeChats(claudeChat, systemPrompt)
        if(normalized === null){
            return {
                type: 'fail',
                result: 'No input'
            }
        }
        systemPrompt = normalized.systemPrompt

        //check for tool calls
        await restoreToolCalls(claudeChat, deps.tools.decodeToolCall)

        let finalChat:Claude3ExtendedChat[] = claudeChat

        if(aiModel === 'reverse_proxy'){
            // 원본: 첫 블록이 글이 아니면 map 이 undefined 를 돌려준다(JSON 으로는 null).
            finalChat = claudeChat.map((v) => {
                if(v.content.length > 0 && v.content[0].type === 'text'){
                    return {
                        role: v.role,
                        content: v.content[0].text
                    }
                }
            }) as Claude3ExtendedChat[]
        }

        let body = applyParameters(db, {
            model: arg.modelInfo.internalID,
            messages: finalChat,
            system: systemPrompt.trim(),
            max_tokens: maxTokens,
            stream: useStreaming ?? false,
        }, arg.modelInfo.parameters, {
            'thinking_tokens': 'thinking.budget_tokens'
        }, arg.mode, {
            modelId: arg.modelInfo.id
        })

        // Handle thinking mode: off, adaptive, or budget
        if (arg.unifiedReasoning) {
            const ur = arg.unifiedReasoning
            delete body.thinking
            if (ur.thinkingMode === 'off') {
                body.thinking = { type: 'disabled' }
            }
            else if (ur.thinkingMode === 'adaptive') {
                body.thinking = { type: 'adaptive', display: 'summarized' }
                body.output_config = { effort: ur.reasoningEffort || 'high' }
            }
            else if (ur.thinkingMode === 'budget' && ur.thinkingBudget && ur.thinkingBudget > 0) {
                body.thinking = {
                    type: 'enabled',
                    budget_tokens: ur.thinkingBudget,
                    display: 'summarized',
                }
            }
        }
        else {
            const thinkingType = resolveClaudeThinkingType(arg.modelInfo.flags, db.thinkingType)

            if(thinkingType === 'off'){
                if(arg.modelInfo.flags.includes(LLMFlags.claudeThinkingOnByDefault)){
                    body.thinking = { type: 'disabled' }
                }
                else {
                    delete body.thinking
                }
            }
            else if(thinkingType === 'adaptive' && arg.modelInfo.flags.includes(LLMFlags.claudeAdaptiveThinking)){
                // Adaptive thinking mode
                delete body.thinking
                body.thinking = { type: 'adaptive', display: 'summarized' }
                let effort = db.adaptiveThinkingEffort ?? 'high'
                if(effort === 'xhigh' && !arg.modelInfo.flags.includes(LLMFlags.claudeXHighEffort)){
                    effort = 'high'
                }
                body.output_config = { effort }
            }
            else if(body?.thinking?.budget_tokens === 0){
                delete body.thinking
            }
            else if(body?.thinking?.budget_tokens && body?.thinking?.budget_tokens > 0){
                body.thinking.type = 'enabled'
                body.thinking.display = 'summarized'
            }
            else if(body?.thinking?.budget_tokens === null){
                delete body.thinking
            }
        }

        if(systemPrompt === ''){
            delete body.system
        }

        const bedrock = arg.modelInfo.format === LLMFormat.AWSBedrockClaude
        const additionalParams = arg.unifiedAdditionalParams !== undefined
            ? arg.unifiedAdditionalParams
            : getAdditionalParameters(db, aiModel)
        const hasCustomAnthropicBeta = additionalParams.some(([key]) => {
            return key.startsWith('header::') && localeLowerCase(key.slice('header::'.length), deps.language()) === 'anthropic-beta'
        })

        if(bedrock && aiModel !== 'reverse_proxy'){
            return requestClaudeBedrock(deps, arg, body, apiKey, additionalParams)
        }


        let headers:{
            [key:string]:string
        } = {
            "Content-Type": "application/json",
            "x-api-key": apiKey,
            "anthropic-version": "2023-06-01",
            "accept": "application/json",
        }

        if(ollamaCloudAnthropic){
            headers["Authorization"] = "Bearer " + apiKey
            delete headers["x-api-key"]
        }

        if(db.usePlainFetch){
            headers['anthropic-dangerous-direct-browser-access'] = 'true'
        }

        if(arg.tools && arg.tools.length > 0){
            body.tools = arg.tools.map((v) => {
                return {
                    name: v.name,
                    description: v.description,
                    input_schema: simplifySchema(v.inputSchema)
                }
            })

        }

        if(additionalParams.length > 0){
            body = applyAdditionalParameters(body, headers, additionalParams)
        }

        let betas:string[] = []

        if(body.max_tokens > 8192){
            betas.push('output-128k-2025-02-19')
        }


        if(db.claude1HourCaching){
            betas.push('extended-cache-ttl-2025-04-11')
        }

        if(betas.length > 0 && !hasCustomAnthropicBeta){
            headers['anthropic-beta'] = betas.join(',')
        }

        if(arg.previewBody){
            return {
                type: 'success',
                result: JSON.stringify({
                    url: replacerURL,
                    body: body,
                    headers: headers
                })
            }
        }

        if(db.claudeBatching && !ollamaCloudAnthropic){
            return requestClaudeBatch(deps, arg, replacerURL, headers, body)
        }


        if(db.claudeRetrivalCaching){
            deps.registerClaudeObserver({
                url: replacerURL,
                body: body,
                headers: headers
            })
        }

        return requestClaudeHTTP(replacerURL, headers, body, arg)
    }
}
