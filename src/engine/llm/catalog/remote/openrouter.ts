// OpenRouter 에서 모델 목록·공급자 목록을 받아 온다.
// 원본은 브라우저 fetch 를 직접 불렀다. 여기서는 HttpClient.fetchNative 로 같은 요청(GET, 같은 주소·헤더)을 보낸다.
import type { HttpClient } from '../../../../ports/http'
import type { ModelGridItem } from './modelGrid'

// 원본: reference/src/ts/model/openrouter.ts:4-5
/** Per-1M-token price entry. undefined means the field is not available for this model. */
export type PriceEntry = number | undefined

// 원본: reference/src/ts/model/openrouter.ts:7-31
export type OpenRouterModelInfo = {
    id: string
    /** Original name with price appended, kept for backward compatibility */
    name: string
    /** Clean model name without price info */
    cleanName: string
    /** Provider display name extracted from model name (e.g. "OpenAI", "Anthropic") */
    provider: string
    /** Weighted average price used for sorting (prompt*3 + completion) / 4 */
    price: number
    /** Human-readable weighted-average price string, e.g. "$0.01500/1k" or "Free" */
    priceDisplay: string
    context_length: number
    description: string
    /** Input (prompt) price per 1M tokens in USD */
    promptPrice1M: PriceEntry
    /** Output (completion) price per 1M tokens in USD */
    completionPrice1M: PriceEntry
    /** Cache-read price per 1M tokens in USD (optional) */
    cacheReadPrice1M: PriceEntry
    /** Cache-write price per 1M tokens in USD (optional) */
    cacheWritePrice1M: PriceEntry
    /** Internal reasoning token price per 1M tokens in USD (optional) */
    internalReasoningPrice1M: PriceEntry
}

// 원본이 getDatabase() 로 읽던 값. 호출할 때마다 읽는다.
export interface OpenRouterSettings {
    openrouterKey: string
}

export interface OpenRouterRemoteDeps {
    http: HttpClient
    settings: OpenRouterSettings
    // 원본의 navigator.language. 연결하는 쪽이 ClientInfo.language 를 넘긴다. 부를 때마다 읽는다.
    getClientLanguage(): string
}

export interface OpenRouterRemote {
    getOpenRouterProviders(): Promise<{ name: string, slug: string }[]>
    getOpenRouterModels(): Promise<OpenRouterModelInfo[]>
    getFreeOpenRouterModels(): Promise<string>
}

// 원본: reference/src/ts/model/openrouter.ts:108-137
export function toModelGridItem(m: OpenRouterModelInfo): ModelGridItem {
    const fmt = (p: PriceEntry): string | null => {
        if (p === undefined) return null
        if (p === 0) return 'Free'
        return `$${p.toFixed(2)}`
    }

    const prices: { label: string; value: string }[] = []
    const pairs: [string, PriceEntry][] = [
        ['In',        m.promptPrice1M],
        ['Out',       m.completionPrice1M],
        ['Cache In',  m.cacheReadPrice1M],
        ['Cache Out', m.cacheWritePrice1M],
        ['Reasoning', m.internalReasoningPrice1M],
    ]
    for (const [label, p] of pairs) {
        const v = fmt(p)
        if (v !== null) prices.push({ label, value: v })
    }

    return {
        id: m.id,
        displayName: m.cleanName,
        providerName: m.provider,
        description: m.description,
        context_length: m.context_length,
        sortPrice: m.price,
        prices,
    }
}

// 원본: reference/src/ts/model/openrouter.ts:33-146
export function createOpenRouterRemote(deps: OpenRouterRemoteDeps): OpenRouterRemote {
    const { http, settings } = deps

    // 원본의 fetch(url, { headers }).then(res => res.json())
    async function getJson(url: string): Promise<any> {
        const headers = {
            "Authorization": "Bearer " + settings.openrouterKey,
            "Content-Type": "application/json"
        }
        // 원본은 브라우저 fetch 라 요청 기록에 남지 않는다
        const res = await http.fetchNative(url, { headers, method: 'GET', logFetch: false })
        return await res.json()
    }

    // 원본: reference/src/ts/model/openrouter.ts:33-49
    async function getOpenRouterProviders(): Promise<{ name: string, slug: string }[]> {
        try {
            const providers: { data: { name: string, slug: string }[] } = await getJson("https://openrouter.ai/api/v1/providers")

            // 원본의 localeCompare 는 사용자 브라우저의 기본 언어로 정렬한다. 언어 이름이 잘못돼도 원본처럼 목록을 돌려주려고 잘못된 언어는 기본으로 돌린다.
            let collator: Intl.Collator
            try {
                const lang = deps.getClientLanguage()
                collator = new Intl.Collator(lang ? lang : undefined)
            } catch {
                collator = new Intl.Collator()
            }
            return providers.data.map(({ name, slug }) => ( { name, slug })).sort((a, b) => collator.compare(a.name, b.name))
        } catch (error) {
            return []
        }
    }

    // 원본: reference/src/ts/model/openrouter.ts:51-106
    async function getOpenRouterModels(): Promise<OpenRouterModelInfo[]> {
        try {
            const aim = await getJson("https://openrouter.ai/api/v1/models")

            return aim.data.map((model: any) => {
                const price = ((Number(model.pricing.prompt) * 3) + Number(model.pricing.completion)) / 4
                const priceDisplay = price > 0 ? `$${(price * 1000).toFixed(5)}/1k` : 'Free'
                const legacyName = price > 0
                    ? `${model.name} - $${(price * 1000).toFixed(5)}/1k`
                    : `${model.name} - Free`

                const colonIdx = model.name.indexOf(':')
                const provider = colonIdx !== -1
                    ? model.name.slice(0, colonIdx).trim()
                    : model.id.split('/')[0]
                const cleanName = colonIdx !== -1
                    ? model.name.slice(colonIdx + 1).trim()
                    : model.name

                const toPrice1M = (raw: any): PriceEntry => {
                    const n = Number(raw)
                    return (raw !== undefined && raw !== null && raw !== '' && !isNaN(n)) ? n * 1_000_000 : undefined
                }

                return {
                    id: model.id,
                    name: legacyName,
                    cleanName,
                    provider,
                    price,
                    priceDisplay,
                    context_length: model.context_length,
                    description: model.description ?? '',
                    promptPrice1M: toPrice1M(model.pricing?.prompt),
                    completionPrice1M: toPrice1M(model.pricing?.completion),
                    cacheReadPrice1M: toPrice1M(model.pricing?.input_cache_read),
                    cacheWritePrice1M: toPrice1M(model.pricing?.input_cache_write),
                    internalReasoningPrice1M: toPrice1M(model.pricing?.internal_reasoning),
                }
            }).filter((model: OpenRouterModelInfo) => {
                return model.price >= 0
            }).sort((a: OpenRouterModelInfo, b: OpenRouterModelInfo) => {
                return a.price - b.price
            })
        } catch (error) {
            return []
        }
    }

    // 원본: reference/src/ts/model/openrouter.ts:139-146
    async function getFreeOpenRouterModels(): Promise<string> {
        const models = await getOpenRouterModels()
        return models.filter((model: any) => {
            return model.name.endsWith("Free")
        }).sort((a: any, b: any) => {
            return b.context_length - a.context_length
        })[0].id ?? ''
    }

    return { getOpenRouterProviders, getOpenRouterModels, getFreeOpenRouterModels }
}
