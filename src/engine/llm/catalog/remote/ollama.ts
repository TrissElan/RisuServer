// Ollama(로컬 또는 클라우드)에서 모델 목록을 받아 온다.
import type { HttpClient } from '../../../../ports/http'
import type { ModelGridItem } from './modelGrid'

// 원본: reference/src/ts/model/ollama.ts:4-4
export type OllamaModelSource = 'local' | 'cloud'

// 원본: reference/src/ts/model/ollama.ts:6-21
export type OllamaTagModel = {
    name?: string
    model?: string
    remote_model?: string
    remote_host?: string
    modified_at?: string | Date
    size?: number
    digest?: string
    details?: {
        format?: string
        family?: string
        families?: string[] | null
        parameter_size?: string
        quantization_level?: string
    }
}

// 원본: reference/src/ts/model/ollama.ts:47-68
export function toModelGridItem(model: OllamaTagModel, source: OllamaModelSource): ModelGridItem {
    const id = model.model || model.name || ''
    const details = model.details
    const descriptionParts = [
        model.remote_model ? `Remote: ${model.remote_model}` : null,
        model.remote_host ? `Host: ${model.remote_host}` : null,
        details?.parameter_size,
        details?.quantization_level,
        details?.format,
        details?.family,
    ].filter(Boolean)

    return {
        id,
        displayName: model.name || id,
        providerName: source === 'cloud' ? 'Cloud' : 'Local',
        description: descriptionParts.join(' / '),
        context_length: 0,
        sortPrice: source === 'cloud' ? 1 : 0,
        prices: [],
    }
}

export interface OllamaRemote {
    getOllamaModels(host: string, source: OllamaModelSource, apiKey?: string): Promise<ModelGridItem[]>
}

// 원본: reference/src/ts/model/ollama.ts:23-45
export function createOllamaRemote(deps: { http: HttpClient }): OllamaRemote {
    const { http } = deps

    async function getOllamaModels(host: string, source: OllamaModelSource, apiKey = ''): Promise<ModelGridItem[]> {
        try {
            const baseUrl = source === 'cloud' ? 'https://ollama.com' : host.replace(/\/$/, '')
            const headers: Record<string, string> = {}

            if (source === 'cloud' && apiKey) {
                headers.Authorization = `Bearer ${apiKey}`
            }

            const response = await http.globalFetch(`${baseUrl}/api/tags`, {
                method: 'GET',
                headers,
                interceptor: 'ollama_models',
            })

            if (!response.ok) return []
            const models: OllamaTagModel[] = response.data?.models ?? []

            return models.map((model) => toModelGridItem(model, source))
        } catch {
            return []
        }
    }

    return { getOllamaModels }
}
