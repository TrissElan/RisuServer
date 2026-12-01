// NanoGPT 에서 모델 목록, 잔액, 구독 사용량, 모델별 공급자를 받아 온다.
// 원본은 브라우저 fetch 를 직접 불렀다. 여기서는 HttpClient.fetchNative 로 같은 요청(같은 방식·주소·헤더)을 보낸다.
import type { HttpClient } from '../../../../ports/http'
import {
    NANOGPT_PERSONALIZED_MODELS_ENDPOINT,
    NANOGPT_MODELS_ENDPOINT,
    NANOGPT_BALANCE_ENDPOINT,
    NANOGPT_SUBSCRIPTION_ENDPOINT,
    NANOGPT_SUBSCRIPTION_MODELS_ENDPOINT,
    NANOGPT_MODEL_PROVIDERS_ENDPOINT,
} from '../providers/nanogpt'
import type { ModelGridItem } from './modelGrid'

// 원본: reference/src/ts/model/nanogpt.ts:12-29
export type NanoGPTModelInfo = {
    id: string
    name: string
    owned_by: string
    context_length: number
    max_output_tokens: number
    description: string
    capabilities: {
        vision?: boolean
        reasoning?: boolean
        tool_calling?: boolean
        [key: string]: boolean | undefined
    }
    /** Input (prompt) price per 1M tokens in USD */
    promptPrice1M: number | undefined
    /** Output (completion) price per 1M tokens in USD */
    completionPrice1M: number | undefined
}

// 원본: reference/src/ts/model/nanogpt.ts:31-35
export type NanoGPTBalance = {
    usd_balance: string
    nano_balance: string
    nanoDepositAddress: string
}

// 원본: reference/src/ts/model/nanogpt.ts:37-42
type UsageBucket = {
    used: number
    remaining: number
    percentUsed: number
    resetAt: number
}

// 원본: reference/src/ts/model/nanogpt.ts:44-58
export type NanoGPTSubscriptionUsage = {
    active: boolean
    state: 'active' | 'grace' | 'inactive'
    graceUntil: string | null
    cancelAtPeriodEnd: boolean
    limits: {
        weeklyInputTokens: number | null
        dailyInputTokens: number | null
        dailyImages: number | null
    }
    weeklyInputTokens: UsageBucket | null
    dailyInputTokens: UsageBucket | null
    dailyImages: UsageBucket | null
    period: { currentPeriodEnd: string }
}

// 원본: reference/src/ts/model/nanogpt.ts:85-93
type NanoGPTPriceComparison = {
    platformVsOfficial: {
        inputDiscountPct: number
        outputDiscountPct: number
        inputDirection: 'less' | 'more'
        outputDirection: 'less' | 'more'
    }
    hasUserDiscount: boolean
}

// 원본: reference/src/ts/model/nanogpt.ts:95-106
export type NanoGPTModelProvider = {
    provider: string
    pricing: {
        inputPer1kTokens: number
        outputPer1kTokens: number
        cacheReadInputPer1kTokens?: number
    }
    available: boolean
    supportsPromptCaching?: boolean
    quantization?: string
    comparison?: NanoGPTPriceComparison
}

// 원본: reference/src/ts/model/nanogpt.ts:108-123
export type NanoGPTModelProviders = {
    canonicalId: string
    displayName: string
    supportsProviderSelection: boolean
    defaultPrice: { inputPer1kTokens: number; outputPer1kTokens: number }
    providers: NanoGPTModelProvider[]
    autoTps?: number
    autoTtftMs?: number
    autoComparison?: NanoGPTPriceComparison
    officialBaseline?: {
        provider: string
        label: string
        officialModelId: string
        pricing: { inputPer1kTokens: number; outputPer1kTokens: number }
    }
}

// 원본이 getDatabase() 로 읽던 값. 호출할 때마다 읽는다.
export interface NanoGPTSettings {
    nanogptKey: string
}

export interface NanoGPTRemote {
    getNanoGPTBalance(key: string): Promise<NanoGPTBalance | null>
    getNanoGPTSubscription(key: string): Promise<NanoGPTSubscriptionUsage | null>
    getNanoGPTModelProviders(key: string, modelId: string): Promise<NanoGPTModelProviders | null>
    getNanoGPTSubscriptionModels(key: string): Promise<NanoGPTModelInfo[]>
    getNanoGPTModels(): Promise<NanoGPTModelInfo[]>
}

// 원본: reference/src/ts/model/nanogpt.ts:194-220
export function toModelGridItem(m: NanoGPTModelInfo): ModelGridItem {
    const fmt = (p: number | undefined): string | null => {
        if (p === undefined) return null
        if (p === 0) return 'Free'
        return `$${p.toFixed(2)}`
    }

    const prices: { label: string; value: string }[] = []
    const pairs: [string, number | undefined][] = [
        ['In',  m.promptPrice1M],
        ['Out', m.completionPrice1M],
    ]
    for (const [label, p] of pairs) {
        const v = fmt(p)
        if (v !== null) prices.push({ label, value: v })
    }

    return {
        id: m.id,
        displayName: m.name,
        providerName: m.owned_by,
        description: m.description,
        context_length: m.context_length,
        sortPrice: m.promptPrice1M ?? Infinity,
        prices,
    }
}

// 원본: reference/src/ts/model/nanogpt.ts:222-225
function parsePrice(raw: any): number | undefined {
    const n = Number(raw)
    return raw != null && raw !== '' && !isNaN(n) ? n : undefined
}

// 모델 한 칸의 해석. 원본 nanogpt.ts:146-156, 178-188 에서 같은 모양으로 두 번 쓰인다.
function toModelInfo(m: any): NanoGPTModelInfo {
    return {
        id: m.id,
        name: m.name || m.id,
        owned_by: m.owned_by ?? '',
        context_length: m.context_length ?? 0,
        max_output_tokens: m.max_output_tokens ?? 0,
        description: m.description ?? '',
        capabilities: m.capabilities ?? {},
        promptPrice1M: parsePrice(m.pricing?.prompt),
        completionPrice1M: parsePrice(m.pricing?.completion),
    }
}

// 원본: reference/src/ts/model/nanogpt.ts:60-192
export function createNanoGPTRemote(deps: { http: HttpClient, settings: NanoGPTSettings }): NanoGPTRemote {
    const { http, settings } = deps

    // 원본: reference/src/ts/model/nanogpt.ts:60-71
    async function getNanoGPTBalance(key: string): Promise<NanoGPTBalance | null> {
        try {
            const res = await http.fetchNative(NANOGPT_BALANCE_ENDPOINT, {
                method: 'POST',
                headers: { 'x-api-key': key, 'Content-Type': 'application/json' },
                // 원본은 본문 없는 POST. fetchNative 는 POST 에 본문이 없으면 던지므로 빈 글을 준다(보내는 내용은 같다).
                body: '',
                // 원본은 브라우저 fetch 라 요청 기록에 남지 않는다
                logFetch: false,
            })
            if (!res.ok) return null
            return await res.json()
        } catch {
            return null
        }
    }

    // 원본: reference/src/ts/model/nanogpt.ts:73-83
    async function getNanoGPTSubscription(key: string): Promise<NanoGPTSubscriptionUsage | null> {
        try {
            const res = await http.fetchNative(NANOGPT_SUBSCRIPTION_ENDPOINT, {
                method: 'GET',
                headers: { 'Authorization': 'Bearer ' + key },
                // 원본은 브라우저 fetch 라 요청 기록에 남지 않는다
                logFetch: false,
            })
            if (!res.ok) return null
            return await res.json()
        } catch {
            return null
        }
    }

    // 원본: reference/src/ts/model/nanogpt.ts:125-135
    async function getNanoGPTModelProviders(key: string, modelId: string): Promise<NanoGPTModelProviders | null> {
        try {
            const res = await http.fetchNative(`${NANOGPT_MODEL_PROVIDERS_ENDPOINT}/${encodeURIComponent(modelId)}/providers`, {
                method: 'GET',
                headers: { 'Authorization': 'Bearer ' + key },
                // 원본은 브라우저 fetch 라 요청 기록에 남지 않는다
                logFetch: false,
            })
            if (!res.ok) return null
            return await res.json()
        } catch {
            return null
        }
    }

    // 원본: reference/src/ts/model/nanogpt.ts:137-160
    async function getNanoGPTSubscriptionModels(key: string): Promise<NanoGPTModelInfo[]> {
        if (!key) return []
        try {
            const res = await http.fetchNative(NANOGPT_SUBSCRIPTION_MODELS_ENDPOINT + '?detailed=true', {
                method: 'GET',
                headers: { 'Authorization': 'Bearer ' + key },
                // 원본은 브라우저 fetch 라 요청 기록에 남지 않는다
                logFetch: false,
            })
            if (!res.ok) return []
            const json = await res.json()
            const models: any[] = json?.data ?? []
            return models.map(toModelInfo)
        } catch {
            return []
        }
    }

    // 원본: reference/src/ts/model/nanogpt.ts:162-192
    async function getNanoGPTModels(): Promise<NanoGPTModelInfo[]> {
        try {
            const key = settings.nanogptKey

            const endpoint = (key ? NANOGPT_PERSONALIZED_MODELS_ENDPOINT : NANOGPT_MODELS_ENDPOINT) + '?detailed=true'
            const headers: Record<string, string> = { "Content-Type": "application/json" }
            if (key) {
                headers["Authorization"] = "Bearer " + key
            }

            // 원본은 브라우저 fetch 라 요청 기록에 남지 않는다
            const res = await http.fetchNative(endpoint, { method: 'GET', headers, logFetch: false })
            const json = await res.json()

            const models: any[] = json?.data ?? []

            return models.map(toModelInfo)
        } catch (e) {
            return []
        }
    }

    return {
        getNanoGPTBalance,
        getNanoGPTSubscription,
        getNanoGPTModelProviders,
        getNanoGPTSubscriptionModels,
        getNanoGPTModels,
    }
}
