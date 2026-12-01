// Gemini API 와 Vertex AI 의 요청 본문·주소·머리를 만들어 보낸다.
// 원본: reference/src/ts/process/request/google.ts:44-582 (requestGoogleCloudVertex)
import { LLMFlags, LLMFormat } from '../../../../domain/llm'
import { simplifySchema } from '../../../../shared/schema'
import { applyAdditionalParameters, applyParameters, getAdditionalParameters } from '../../params/shared'
import type { LLMParameter } from '../../params/shared'
import type { RequestDataArgumentExtended, requestDataResponse } from '../types'
import { convertToGeminiChats } from './chatConversion'
import { createRequestGoogle } from './requestGoogle'
import type { GoogleArg, GoogleRequestDeps } from './types'
import { generateVertexToken } from './vertexAuth'

// 원본: reference/src/ts/process/request/google.ts:44
export function createRequestGoogleCloudVertex(deps: GoogleRequestDeps) {
    const requestGoogle = createRequestGoogle(deps)

    // 원본: reference/src/ts/process/request/google.ts:44-582
    return async function requestGoogleCloudVertex(rawArg:RequestDataArgumentExtended):Promise<requestDataResponse> {
        const arg = rawArg as GoogleArg

        const db = deps.getDatabase()
        const maxTokens = arg.maxTokens

        const { reformatedChat, systemPrompt } = await convertToGeminiChats(arg, deps, db)

        const uncensoredCatagory = [
            {
                "category": "HARM_CATEGORY_SEXUALLY_EXPLICIT",
                "threshold": "BLOCK_NONE"
            },
            {
                "category": "HARM_CATEGORY_HATE_SPEECH",
                "threshold": "BLOCK_NONE"
            },
            {
                "category": "HARM_CATEGORY_HARASSMENT",
                "threshold": "BLOCK_NONE"
            },
            {
                "category": "HARM_CATEGORY_DANGEROUS_CONTENT",
                "threshold": "BLOCK_NONE"
            },
            {
                "category": "HARM_CATEGORY_CIVIC_INTEGRITY",
                "threshold": "BLOCK_NONE"
            }
        ]

        if(arg.modelInfo.flags.includes(LLMFlags.noCivilIntegrity)){
            uncensoredCatagory.splice(4, 1)
        }

        if(arg.modelInfo.flags.includes(LLMFlags.geminiBlockOff)){
            for(let i=0;i<uncensoredCatagory.length;i++){
                uncensoredCatagory[i].threshold = "OFF"
            }
        }

        let para:LLMParameter[] = ['temperature', 'top_p', 'top_k', 'presence_penalty', 'frequency_penalty']

        if(arg.modelInfo.flags.includes(LLMFlags.geminiThinking)){
            para.push('thinking_tokens')
            para.push('reasoning_effort')
        }

        para = para.filter((v) => {
            return arg.modelInfo.parameters.includes(v)
        })

        let body: any = {
            contents: reformatedChat,
            generation_config: applyParameters(db, {
                "maxOutputTokens": maxTokens
            }, para, {
                'top_p': "topP",
                'top_k': "topK",
                'presence_penalty': "presencePenalty",
                'frequency_penalty': "frequencyPenalty",
                'thinking_tokens': "thinkingBudget",
                'reasoning_effort': "thinkingConfig.thinkingLevel"
            }, arg.mode, {
                ignoreTopKIfZero: true,
                modelId: arg.modelInfo.id
            }),
            safetySettings: uncensoredCatagory,
            systemInstruction: {
                parts: [
                    {
                        "text": systemPrompt
                    }
                ]
            },
            tools: {
                functionDeclarations: arg?.tools?.map((tool, i) => {
                    return {
                        name: tool.name,
                        description: tool.description,
                        parameters: simplifySchema(tool.inputSchema)
                    }
                }) ?? []
            }
        }

        if (arg.unifiedReasoning) {
            const ur = arg.unifiedReasoning
            if (ur.thinkingMode === 'budget' && ur.thinkingBudget !== undefined && ur.thinkingBudget >= 0) {
                body.generation_config.thinkingConfig = ur.thinkingBudget > 0
                    ? { thinkingBudget: ur.thinkingBudget, includeThoughts: true }
                    : { thinkingBudget: 0 }
            }
            else if (ur.thinkingMode === 'level' && ur.reasoningEffort) {
                body.generation_config.thinkingConfig = {
                    thinkingLevel: ur.reasoningEffort,
                    includeThoughts: true,
                }
            }
        }
        else if(arg.modelInfo.flags.includes(LLMFlags.geminiThinking)){
            const generationConfig = body.generation_config

            // 2.5's flat thinkingBudget is wrapped into thinkingConfig here.
            // 3.x's thinkingConfig.thinkingLevel was already set by the rename above.
            if (generationConfig.thinkingBudget !== undefined) {
                generationConfig.thinkingConfig = {
                    "thinkingBudget": generationConfig.thinkingBudget,
                    "includeThoughts": true,
                }
                delete generationConfig.thinkingBudget
            } else if (generationConfig.thinkingConfig) {
                // Models without a `minimal` level (e.g. Gemini 3.1 Pro) — map it to `low`, as Google does.
                if (generationConfig.thinkingConfig.thinkingLevel === 'minimal'
                    && arg.modelInfo.flags.includes(LLMFlags.geminiThinkingNoMinimal)) {
                    generationConfig.thinkingConfig.thinkingLevel = 'low'
                }
                generationConfig.thinkingConfig.includeThoughts = true
            }
        }

        if(systemPrompt === ''){
            delete body.systemInstruction
        }

        if(arg.modelInfo.flags.includes(LLMFlags.hasAudioOutput)){
            body.generation_config.responseModalities = [
                'TEXT', 'AUDIO'
            ]
            arg.useStreaming = false
        }
        if(arg.imageResponse || arg.modelInfo.flags.includes(LLMFlags.hasImageOutput)){
            body.generation_config.responseModalities = [
                'TEXT', 'IMAGE'
            ]
            arg.useStreaming = false
        }

        let headers:{[key:string]:string} = {
            'Content-Type': 'application/json'
        }

        if(db.gptVisionQuality === 'high'){
            body.generation_config.mediaResolution = "MEDIA_RESOLUTION_MEDIUM"
        }

        const PROJECT_ID = db.google.projectId
        const REGION = db.vertexRegion

        const isVertexGlobalOnlyModel = (modelId: string) => {
            // Gemini 3 preview models and the 3.5/3.6/3.7/3.8 Flash family are not served from the regions
            // selectable in settings (us-central1, us-west1); route them through the global endpoint.
            return /^gemini-3-.*-preview$/.test(modelId) || /^gemini-3\.[5678]-flash/.test(modelId)
        }

        if(arg.modelInfo.format === LLMFormat.VertexAIGemini){
            if(db.vertexAccessTokenExpires < deps.clock.now()){
                if (!db.vertexClientEmail || !db.vertexPrivateKey) {
                    deps.userDialog.alertError("Vertex AI authentication information is missing or incomplete. Please check your settings.");
                    return { type: 'fail', result: "Vertex AI authentication information is missing or incomplete. Please check your settings." };
                }
                headers['Authorization'] = "Bearer " + await generateVertexToken(deps, db.vertexClientEmail, db.vertexPrivateKey)
            }
            else{
                headers['Authorization'] = "Bearer " + db.vertexAccessToken
            }
        }


        if(db.jsonSchemaEnabled || arg.schema){
            body.generation_config.response_mime_type = "application/json"
            body.generation_config.response_schema = deps.getGeneralJSONSchema(arg.schema, ['$schema','additionalProperties'])
        }

        let url = ''
        let apiKey = arg.key || db.google.accessToken

        if(arg.customURL){
            if (arg.useFullUrl) {
                url = arg.customURL
                if (apiKey && !url.includes('key=') && !headers['x-goog-api-key']) {
                    headers['x-goog-api-key'] = apiKey
                }
            }
            else {
                let baseURL = arg.customURL
                if (!baseURL.endsWith('/')) {
                    baseURL += '/'
                }
                const endpoint = arg.useStreaming ? 'streamGenerateContent' : 'generateContent'
                const u = new URL(`models/${arg.modelInfo.internalID}:${endpoint}`, baseURL)
                u.searchParams.set('key', apiKey)
                if (arg.useStreaming) {
                    u.searchParams.set('alt', 'sse')
                }
                url = u.toString()
            }
        }
        else if(arg.modelInfo.format === LLMFormat.VertexAIGemini){
            const endpoint = arg.useStreaming ? 'streamGenerateContent?alt=sse' : 'generateContent'

            // Some models (e.g. Gemini 3 preview) are only available via the global endpoint.
            const effectiveRegion = isVertexGlobalOnlyModel(arg.modelInfo.internalID as string) ? 'global' : REGION

            url = effectiveRegion === 'global' ?
                `https://aiplatform.googleapis.com/v1/projects/${PROJECT_ID}/locations/${effectiveRegion}/publishers/google/models/${arg.modelInfo.internalID}:${endpoint}` :
                `https://${effectiveRegion}-aiplatform.googleapis.com/v1/projects/${PROJECT_ID}/locations/${effectiveRegion}/publishers/google/models/${arg.modelInfo.internalID}:${endpoint}`

            }
        else if(arg.modelInfo.format === LLMFormat.GoogleCloud && arg.useStreaming){
            url = `https://generativelanguage.googleapis.com/v1beta/models/${arg.modelInfo.internalID}:streamGenerateContent?key=${apiKey}&alt=sse`
        }
        else{
            url = `https://generativelanguage.googleapis.com/v1beta/models/${arg.modelInfo.internalID}:generateContent?key=${apiKey}`
        }
        // will return error if functionDeclarations is empty
        if(body.tools?.functionDeclarations?.length === 0){
            body.tools = undefined
        }

        const additionalParams = arg.unifiedAdditionalParams !== undefined
            ? arg.unifiedAdditionalParams
            : getAdditionalParameters(db, arg.aiModel)
        body = applyAdditionalParameters(body, headers, additionalParams)

        if(arg.previewBody){
            return {
                type: 'success',
                result: JSON.stringify({
                    url: url,
                    body: body,
                    headers: headers
                })
            }
        }

        return requestGoogle(url, body, headers, arg)
    }
}
