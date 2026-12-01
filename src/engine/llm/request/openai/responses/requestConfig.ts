// Responses API 요청의 주소, 머리, 모델 이름, 본문을 만든다.
import { simplifySchema } from '../../../../../shared/schema'
import { NANOGPT_RESPONSES_ENDPOINT, NANOGPT_SUBSCRIPTION_RESPONSES_ENDPOINT } from '../../../catalog/providers/nanogpt'
import { applyParameters, isReasoningCapabilityParameter } from '../../../params/shared'
import type { OpenAIArg, OpenAIRequestDeps } from '../types'
import { buildResponseInputItems } from './inputItems'

// 원본: reference/src/ts/process/request/openAI/responses.ts:165-227
export function getResponsesRequestURL(deps: Pick<OpenAIRequestDeps, 'getSettings'>, arg: OpenAIArg): { requestURL: string, risuIdentify: boolean } {
    const db = deps.getSettings()
    const aiModel = arg.aiModel
    let requestURL = aiModel === 'nanogpt'
        ? (db.nanogptUseSubscriptionEndpoint ? NANOGPT_SUBSCRIPTION_RESPONSES_ENDPOINT : NANOGPT_RESPONSES_ENDPOINT)
        : (arg.customURL ?? "https://api.openai.com/v1/responses")
    if (arg.modelInfo?.endpoint) {
        requestURL = arg.modelInfo.endpoint
    }

    let risuIdentify = false
    if (requestURL.startsWith("risu::")) {
        risuIdentify = true
        requestURL = requestURL.replace("risu::", '')
    }

    if (aiModel === 'reverse_proxy' && db.autofillRequestUrl) {
        try {
            const url = new URL(requestURL)
            const pathSegments = url.pathname.split('/').filter(Boolean)
            const lastSegment = pathSegments[pathSegments.length - 1] ?? ''

            if (url.searchParams.has('api-version') && url.pathname.includes('/responses')) {
                // Azure-style Responses API URL already includes the endpoint
            }
            else if (lastSegment === 'responses') {
                // keep as-is
            }
            else if (lastSegment === 'v1') {
                url.pathname = url.pathname.replace(/\/?$/, '/responses')
            }
            else {
                url.pathname = url.pathname.replace(/\/?$/, '/v1/responses')
            }

            requestURL = url.toString()
        }
        catch {
            const [baseURL, query] = requestURL.split('?', 2)
            let nextURL = baseURL
            const pathSegments = nextURL.split('/').filter(Boolean)
            const lastSegment = pathSegments[pathSegments.length - 1] ?? ''
            const hasApiVersion = query?.includes('api-version=')

            if (hasApiVersion && nextURL.includes('/responses')) {
                // Azure-style Responses API URL already includes the endpoint
            }
            else if (lastSegment === 'responses') {
                // keep as-is
            }
            else if (lastSegment === 'v1') {
                nextURL += nextURL.endsWith('/') ? 'responses' : '/responses'
            }
            else {
                nextURL += nextURL.endsWith('/') ? 'v1/responses' : '/v1/responses'
            }

            requestURL = query ? `${nextURL}?${query}` : nextURL
        }
    }

    return { requestURL, risuIdentify }
}

// 원본: reference/src/ts/process/request/openAI/responses.ts:229-248
export function buildResponsesHeaders(deps: Pick<OpenAIRequestDeps, 'getSettings'>, arg: OpenAIArg, risuIdentify: boolean): Record<string, string> {
    const db = deps.getSettings()
    const aiModel = arg.aiModel
    const headers: Record<string, string> = {
        "Authorization": "Bearer " + (arg.key ?? (aiModel === 'nanogpt' ? db.nanogptKey : aiModel === 'reverse_proxy' ? db.proxyKey : db.openAIKey)),
        "Content-Type": "application/json"
    }

    if (arg.modelInfo?.keyIdentifier) {
        headers["Authorization"] = "Bearer " + db.OaiCompAPIKeys[arg.modelInfo.keyIdentifier]
    }
    if (risuIdentify) {
        headers["X-Proxy-Risu"] = 'RisuAI'
    }
    if (aiModel === 'nanogpt' && db.nanogptProvider && !db.nanogptUseSubscriptionEndpoint) {
        headers["X-Provider"] = db.nanogptProvider
    }

    return headers
}

// 원본: reference/src/ts/process/request/openAI/responses.ts:250-256
function getResponsesRequestModel(deps: Pick<OpenAIRequestDeps, 'getSettings'>, arg: OpenAIArg): string {
    const db = deps.getSettings()
    if (arg.aiModel === 'nanogpt') {
        return db.nanogptRequestModel || arg.modelInfo.internalID || arg.aiModel
    }
    return arg.modelInfo.internalID || arg.aiModel || 'gpt-4.1'
}

// 원본: reference/src/ts/process/request/openAI/responses.ts:320-372
export async function buildResponsesBody(deps: OpenAIRequestDeps, arg: OpenAIArg): Promise<Record<string, any>> {
    const db = deps.getSettings()
    const tools: any[] = []

    if (arg.tools && arg.tools.length > 0) {
        tools.push(...arg.tools.map((tool) => ({
            type: 'function',
            name: tool.name,
            description: tool.description,
            parameters: simplifySchema(tool.inputSchema),
        })))
    }
    if (db.modelTools.includes('search')) {
        tools.push({ type: 'web_search_preview' })
    }

    const responseParameters = arg.modelInfo.parameters.filter((p) =>
        ['temperature', 'top_p', 'reasoning_effort', 'verbosity'].includes(p) || isReasoningCapabilityParameter(p)
    )

    const body = applyParameters(db, {
        model: getResponsesRequestModel(deps, arg),
        input: await buildResponseInputItems(deps, arg),
        max_output_tokens: arg.maxTokens,
        tools: tools,
        store: false
    }, responseParameters, {
        reasoning_effort: 'reasoning.effort',
        verbosity: 'text.verbosity'
    }, arg.mode, {
        modelId: arg.modelInfo.id
    })

    if (body.tools.length === 0) {
        delete body.tools
    }
    if (arg.modelInfo.parameters.includes('reasoning_effort' as any)) {
        body.reasoning ??= {}
        body.reasoning.summary ??= 'auto'
    }
    if (arg.unifiedReasoning?.reasoningEffort) {
        body.reasoning ??= {}
        body.reasoning.effort = arg.unifiedReasoning.reasoningEffort
        if (arg.unifiedReasoning.reasoningEffort !== 'none') {
            body.reasoning.summary ??= 'auto'
        }
    }
    if (arg.aiModel === 'ollama-cloud') {
        delete body.store
    }
    if (db.jsonSchemaEnabled || arg.schema) {
        body.text ??= {}
        body.text.format = {
            type: 'json_schema',
            ...deps.getOpenAIJSONSchema(arg.schema)
        }
    }

    return body
}
