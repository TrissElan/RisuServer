// 전역 통합 모델 관리(Text / 이미지 생성 / TTS / 임베딩)의 데이터 모델과 URL 자동 결합 규칙.
// 근거: AGENTS.md (통합 모델 프리셋 기본 방식) 및 reference-pocketrisu/src/ts/preset/types.ts
import { LLMFlags } from './llm'

export type UnifiedModelKind = 'text' | 'image' | 'tts' | 'embedding'

export type UnifiedTextFormat = 'openai-chat' | 'openai-responses' | 'anthropic' | 'gemini'
export type UnifiedImageFormat = 'novelai'
export type UnifiedTtsFormat = 'openai-speech' | 'elevenlabs' | 'voicevox' | 'fishspeech'
export type UnifiedEmbeddingFormat = 'openai-embeddings'

export type UnifiedModelFormat =
    | UnifiedTextFormat
    | UnifiedImageFormat
    | UnifiedTtsFormat
    | UnifiedEmbeddingFormat

export interface ApiKeyPoolEntry {
    id: string
    name: string
    key: string
}

export type UnifiedReasoningEffort = 'none' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh' | 'max'
export type UnifiedThinkingMode = 'off' | 'budget' | 'adaptive' | 'level'
export type UnifiedSystemPromptMode = 'full' | 'first' | 'mergeTop' | 'toUser'

export interface UnifiedModel {
    id: string
    name: string
    kind: UnifiedModelKind
    format: UnifiedModelFormat
    baseUrl: string
    // 참이면 포맷별 뒷경로를 붙이지 않고 baseUrl 을 그대로 요청 주소로 쓴다.
    useFullUrl?: boolean
    // 공용 API 키 풀(db.apiKeyPool)의 항목 id. 지정되면 apiKey 보다 우선한다.
    apiKeyRef?: string
    apiKey: string
    model: string
    // Text 전용 옵션(비어 있으면 전역 프리셋 값을 따른다)
    maxContext?: number
    maxResponse?: number
    temperature?: number
    useStreaming?: boolean
    // 참이면 요청은 스트리밍으로 보내 타임아웃·출력 제한을 우회하되, 완성된 뒤 한 번에 출력한다.
    decoupledStreaming?: boolean
    // 포맷별 추론 강도 설정(비어 있으면 요청에 추론 필드를 보내지 않는다)
    thinkingMode?: UnifiedThinkingMode
    reasoningEffort?: UnifiedReasoningEffort
    thinkingBudget?: number
    // System 프롬프트 처리 방식(비어 있으면 포맷 기본값: OpenAI=full, Anthropic/Gemini=first)
    systemPromptMode?: UnifiedSystemPromptMode
    // 모델별 동작 플래그(LLMFlags). 미지정이면 포맷별 기본 플래그를 쓴다.
    flags?: LLMFlags[]
    // 고급 설정: 한 줄에 key=value / key=json::{...} / header::Name=value / key={{none}}
    additionalParams?: string
    // Image 전용 옵션 (NovelAI V5/V4.5 기본값은 삽화 모듈 기준)
    imageSize?: string
    imageQuality?: string
    naiSizePreset?: 'square' | 'portrait' | 'landscape' | 'custom'
    naiWidth?: number
    naiHeight?: number
    naiForceSize?: boolean
    naiSampler?: string
    naiSteps?: number
    naiScale?: number
    naiRescale?: number
    naiMedium?: boolean
    naiMediumNegativeWeight?: number
    naiAllowPaid?: boolean
    naiSaveQuality?: 'orig_png' | number
    // TTS 전용 옵션
    ttsVoice?: string
}

export interface UnifiedModelSlots {
    textMain?: string
    textSub?: string
    image?: string
    tts?: string
    embedding?: string
}

export interface ChatUnifiedModelBinding {
    main?: string
    sub?: string
}

export interface UnifiedFormatSpec {
    format: UnifiedModelFormat
    kind: UnifiedModelKind
    label: string
    defaultBaseUrl: string
    suffix: string
    modelPlaceholder: string
}

export const UNIFIED_FORMAT_SPECS: readonly UnifiedFormatSpec[] = [
    // Text
    {
        format: 'openai-chat',
        kind: 'text',
        label: 'OpenAI Chat Completions',
        defaultBaseUrl: 'https://api.openai.com/v1',
        suffix: '/chat/completions',
        modelPlaceholder: 'gpt-4o, deepseek-chat 등',
    },
    {
        format: 'openai-responses',
        kind: 'text',
        label: 'OpenAI Responses API',
        defaultBaseUrl: 'https://api.openai.com/v1',
        suffix: '/responses',
        modelPlaceholder: 'gpt-5, o3 등',
    },
    {
        format: 'anthropic',
        kind: 'text',
        label: 'Anthropic Messages',
        defaultBaseUrl: 'https://api.anthropic.com/v1',
        suffix: '/messages',
        modelPlaceholder: 'claude-sonnet-4-5 등',
    },
    {
        format: 'gemini',
        kind: 'text',
        label: 'Google Gemini Native',
        defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
        suffix: '/models/{model}:generateContent',
        modelPlaceholder: 'gemini-2.5-pro, gemini-2.5-flash 등',
    },
    // Image (NovelAI 전용)
    {
        format: 'novelai',
        kind: 'image',
        label: 'NovelAI Image',
        defaultBaseUrl: 'https://image.novelai.net',
        suffix: '/ai/generate-image',
        modelPlaceholder: 'nai-diffusion-5-full',
    },
    // TTS
    {
        format: 'openai-speech',
        kind: 'tts',
        label: 'OpenAI Speech 호환',
        defaultBaseUrl: 'https://api.openai.com/v1',
        suffix: '/audio/speech',
        modelPlaceholder: 'tts-1, gpt-4o-mini-tts 등',
    },
    {
        format: 'elevenlabs',
        kind: 'tts',
        label: 'ElevenLabs',
        defaultBaseUrl: 'https://api.elevenlabs.io/v1',
        suffix: '/text-to-speech/{voice}',
        modelPlaceholder: 'eleven_multilingual_v2 등',
    },
    {
        format: 'voicevox',
        kind: 'tts',
        label: 'VOICEVOX',
        defaultBaseUrl: 'http://127.0.0.1:50021',
        suffix: '/audio_query',
        modelPlaceholder: '(스피커 ID는 음성 칸에 입력)',
    },
    {
        format: 'fishspeech',
        kind: 'tts',
        label: 'Fish Audio (Fish Speech)',
        defaultBaseUrl: 'https://api.fish.audio/v1',
        suffix: '/tts',
        modelPlaceholder: 'speech-1.5 등',
    },
    // Embedding
    {
        format: 'openai-embeddings',
        kind: 'embedding',
        label: 'OpenAI Embeddings 호환',
        defaultBaseUrl: 'https://api.openai.com/v1',
        suffix: '/embeddings',
        modelPlaceholder: 'text-embedding-3-small, bge-m3 등',
    },
]

const SPEC_MAP = new Map<UnifiedModelFormat, UnifiedFormatSpec>(
    UNIFIED_FORMAT_SPECS.map((s) => [s.format, s]),
)

export function formatsForKind(kind: UnifiedModelKind): UnifiedFormatSpec[] {
    return UNIFIED_FORMAT_SPECS.filter((s) => s.kind === kind)
}

export function getUnifiedFormatSpec(format: UnifiedModelFormat): UnifiedFormatSpec {
    return SPEC_MAP.get(format) ?? UNIFIED_FORMAT_SPECS[0]
}

export function defaultFormatForKind(kind: UnifiedModelKind): UnifiedModelFormat {
    return formatsForKind(kind)[0]?.format ?? 'openai-chat'
}

export function isValidFormatForKind(kind: UnifiedModelKind, format: string): format is UnifiedModelFormat {
    const spec = SPEC_MAP.get(format as UnifiedModelFormat)
    return spec !== undefined && spec.kind === kind
}

function stripTrailingSlashes(url: string): string {
    return url.replace(/\/+$/, '')
}

function appendSuffixOnce(base: string, suffix: string): string {
    const clean = stripTrailingSlashes(base)
    if (clean === '') {
        return ''
    }
    const lowerClean = clean.toLowerCase()
    const lowerSuffix = suffix.toLowerCase()
    if (lowerClean.endsWith(lowerSuffix)) {
        return clean
    }
    return `${clean}${suffix}`
}

export interface ResolveUrlOptions {
    streaming?: boolean
    voice?: string
}

// 최종 요청 URL 을 만든다. useFullUrl 이 참이면 입력한 주소를 가공 없이 그대로 돌려준다.
export function resolveUnifiedModelUrl(model: Pick<UnifiedModel, 'format' | 'baseUrl' | 'useFullUrl' | 'model' | 'ttsVoice'>, options: ResolveUrlOptions = {}): string {
    const spec = getUnifiedFormatSpec(model.format)
    const raw = (model.baseUrl ?? '').trim()
    if (model.useFullUrl) {
        return raw || spec.defaultBaseUrl
    }
    const base = raw || spec.defaultBaseUrl
    switch (model.format) {
        case 'openai-chat':
            return appendSuffixOnce(base, '/chat/completions')
        case 'openai-responses':
            return appendSuffixOnce(base, '/responses')
        case 'anthropic':
            return appendSuffixOnce(base, '/messages')
        case 'gemini': {
            const clean = stripTrailingSlashes(base)
            const endpoint = options.streaming ? 'streamGenerateContent' : 'generateContent'
            if (clean.includes(':generateContent') || clean.includes(':streamGenerateContent')) {
                return clean
            }
            const modelId = (model.model ?? '').trim() || '{model}'
            return `${clean}/models/${modelId}:${endpoint}`
        }
        case 'novelai':
            return appendSuffixOnce(base, '/ai/generate-image')
        case 'openai-speech':
            return appendSuffixOnce(base, '/audio/speech')
        case 'elevenlabs': {
            const clean = stripTrailingSlashes(base)
            if (clean.toLowerCase().includes('/text-to-speech/')) {
                return clean
            }
            const voice = (options.voice ?? model.ttsVoice ?? '').trim() || '{voice}'
            return `${clean}/text-to-speech/${voice}`
        }
        case 'voicevox':
            return stripTrailingSlashes(base)
        case 'fishspeech':
            return appendSuffixOnce(base, '/tts')
        case 'openai-embeddings':
            return appendSuffixOnce(base, '/embeddings')
    }
}

export interface UnifiedModelFlagDef {
    flag: LLMFlags
    code: string
    label: string
    desc: string
}

export const UNIFIED_MODEL_FLAG_DEFS: readonly UnifiedModelFlagDef[] = [
    {
        flag: LLMFlags.mustStartWithUserInput,
        code: 'mustStartWithUserInput',
        label: 'User 시작 강제',
        desc: '첫 메시지가 user가 아니면 빈 user 메시지를 앞에 추가 (Gemma/Qwen 등)',
    },
    {
        flag: LLMFlags.requiresAlternateRole,
        code: 'requiresAlternateRole',
        label: '역할 교대 강제',
        desc: '연속된 같은 role 메시지를 하나로 병합 (Gemma/Mistral/Claude 등)',
    },
    {
        flag: LLMFlags.DeveloperRole,
        code: 'DeveloperRole',
        label: 'Developer Role',
        desc: 'system role을 developer로 변환 (OpenAI o1/o3/gpt-5 계열)',
    },
    {
        flag: LLMFlags.OAICompletionTokens,
        code: 'OAICompletionTokens',
        label: 'max_completion_tokens',
        desc: 'max_tokens 대신 max_completion_tokens 전송 (OpenAI 최신 모델)',
    },
    {
        flag: LLMFlags.geminiBlockOff,
        code: 'geminiBlockOff',
        label: 'Gemini OFF 필터',
        desc: 'Gemini 안전 필터를 OFF로 전송 (Gemini Native · OpenRouter 등 OpenAI 호환 모두 적용)',
    },
]

export function flagsForTextFormat(_format: UnifiedModelFormat): UnifiedModelFlagDef[] {
    return [...UNIFIED_MODEL_FLAG_DEFS]
}

export function defaultSystemPromptModeForFormat(format: UnifiedModelFormat): UnifiedSystemPromptMode {
    if (format === 'anthropic' || format === 'gemini') {
        return 'first'
    }
    return 'full'
}

export function resolveUnifiedSystemPromptMode(
    model: Pick<UnifiedModel, 'format' | 'flags' | 'systemPromptMode'>,
): UnifiedSystemPromptMode {
    if (model.systemPromptMode) {
        return model.systemPromptMode
    }
    if (Array.isArray(model.flags)) {
        if (model.flags.includes(LLMFlags.hasFullSystemPrompt)) {
            return 'full'
        }
        if (model.flags.includes(LLMFlags.hasFirstSystemPrompt)) {
            return 'first'
        }
        return 'toUser'
    }
    return defaultSystemPromptModeForFormat(model.format)
}

export function defaultFlagsForTextFormat(format: UnifiedModelFormat): LLMFlags[] {
    if (format === 'anthropic' || format === 'gemini') {
        return [LLMFlags.hasFirstSystemPrompt, LLMFlags.hasStreaming]
    }
    return [LLMFlags.hasFullSystemPrompt, LLMFlags.hasStreaming]
}

const DISABLED_MEDIA_FLAGS: readonly LLMFlags[] = [
    LLMFlags.hasImageInput,
    LLMFlags.hasAudioInput,
    LLMFlags.hasVideoInput,
]

export function resolveUnifiedModelFlags(
    model: Pick<UnifiedModel, 'format' | 'flags' | 'systemPromptMode'>,
): LLMFlags[] {
    const base = Array.isArray(model.flags)
        ? model.flags.filter((f) => !DISABLED_MEDIA_FLAGS.includes(f))
        : defaultFlagsForTextFormat(model.format)
    const mode = resolveUnifiedSystemPromptMode(model)
    const cleaned: LLMFlags[] = base.filter(
        (f) => f !== LLMFlags.hasFullSystemPrompt && f !== LLMFlags.hasFirstSystemPrompt,
    )
    if (mode === 'full') {
        cleaned.push(LLMFlags.hasFullSystemPrompt)
    } else if (mode === 'first') {
        cleaned.push(LLMFlags.hasFirstSystemPrompt)
    }
    return cleaned
}

// NovelAI 이미지 모델 선택지 및 삽화 모듈 기본값
export const NAI_MODEL_OPTIONS: readonly { value: string, label: string }[] = [
    { value: 'nai-diffusion-5-full', label: 'NAI Diffusion V5 Full' },
    { value: 'nai-diffusion-5-curated', label: 'NAI Diffusion V5 Curated' },
    { value: 'nai-diffusion-4-5-full', label: 'NAI Diffusion V4.5 Full' },
    { value: 'nai-diffusion-4-5-curated', label: 'NAI Diffusion V4.5 Curated' },
]

export const NAI_SAMPLER_OPTIONS: readonly { value: string, label: string }[] = [
    { value: 'k_euler_ancestral', label: 'Euler Ancestral' },
    { value: 'k_euler', label: 'Euler' },
    { value: 'k_dpmpp_2s_ancestral', label: 'DPM++ 2S Ancestral' },
    { value: 'k_dpmpp_2m_sde', label: 'DPM++ 2M SDE' },
    { value: 'k_dpmpp_2m', label: 'DPM++ 2M' },
    { value: 'k_dpmpp_sde', label: 'DPM++ SDE' },
    { value: 'ddim_v3', label: 'DDIM (V4.5 전용)' },
]

export const NAI_DEFAULTS = Object.freeze({
    model: 'nai-diffusion-5-full',
    naiSizePreset: 'square' as const,
    naiWidth: 1024,
    naiHeight: 1024,
    naiForceSize: false,
    naiSampler: 'k_euler_ancestral',
    naiSteps: 18,
    naiScale: 5,
    naiRescale: 0,
    naiMedium: false,
    naiMediumNegativeWeight: 1,
    naiAllowPaid: false,
    naiSaveQuality: 85 as 'orig_png' | number,
})

export function createEmptyUnifiedModel(id: string, kind: UnifiedModelKind, format?: UnifiedModelFormat): UnifiedModel {
    const chosenFormat = format && isValidFormatForKind(kind, format) ? format : defaultFormatForKind(kind)
    const spec = getUnifiedFormatSpec(chosenFormat)
    return {
        id,
        name: `새 ${kind === 'text' ? 'Text' : kind === 'image' ? 'NovelAI 이미지' : kind === 'tts' ? 'TTS' : '임베딩'} 모델`,
        kind,
        format: chosenFormat,
        baseUrl: spec.defaultBaseUrl,
        useFullUrl: false,
        apiKey: '',
        model: kind === 'image' ? NAI_DEFAULTS.model : '',
        ...(kind === 'text'
            ? {
                useStreaming: true,
                systemPromptMode: defaultSystemPromptModeForFormat(chosenFormat),
                flags: defaultFlagsForTextFormat(chosenFormat),
            }
            : {}),
        ...(kind === 'image'
            ? {
                naiSizePreset: NAI_DEFAULTS.naiSizePreset,
                naiWidth: NAI_DEFAULTS.naiWidth,
                naiHeight: NAI_DEFAULTS.naiHeight,
                naiForceSize: NAI_DEFAULTS.naiForceSize,
                naiSampler: NAI_DEFAULTS.naiSampler,
                naiSteps: NAI_DEFAULTS.naiSteps,
                naiScale: NAI_DEFAULTS.naiScale,
                naiRescale: NAI_DEFAULTS.naiRescale,
                naiMedium: NAI_DEFAULTS.naiMedium,
                naiMediumNegativeWeight: NAI_DEFAULTS.naiMediumNegativeWeight,
                naiAllowPaid: NAI_DEFAULTS.naiAllowPaid,
                naiSaveQuality: NAI_DEFAULTS.naiSaveQuality,
            }
            : {}),
    }
}

export interface UnifiedModelDatabaseView {
    unifiedModels?: UnifiedModel[]
    unifiedModelSlots?: UnifiedModelSlots
    apiKeyPool?: ApiKeyPoolEntry[]
}

export interface UnifiedModelChatView {
    unifiedModelBinding?: ChatUnifiedModelBinding
}

// 모델에 연결된 공용 API 키(apiKeyRef)를 우선 찾고, 없으면 모델 개별 apiKey 를 돌려준다.
export function resolveUnifiedModelApiKey(
    db: Pick<UnifiedModelDatabaseView, 'apiKeyPool'> | null | undefined,
    model: Pick<UnifiedModel, 'apiKeyRef' | 'apiKey'> | null | undefined,
): string {
    if (!model) {
        return ''
    }
    if (model.apiKeyRef) {
        const entry = db?.apiKeyPool?.find((k) => k.id === model.apiKeyRef)
        if (entry) {
            return entry.key
        }
    }
    return model.apiKey ?? ''
}

// 브라우저 화면 표시용 마스킹(평문 노출 방지).
export function maskApiKey(key: string): string {
    const trimmed = key.trim()
    if (trimmed === '') {
        return '미설정'
    }
    if (trimmed.length < 8) {
        return '••••'
    }
    return `••••${trimmed.slice(-4)}`
}

export function findUnifiedModel(db: UnifiedModelDatabaseView | null | undefined, id: string | undefined, kind?: UnifiedModelKind): UnifiedModel | undefined {
    if (!db?.unifiedModels || !id) {
        return undefined
    }
    const found = db.unifiedModels.find((m) => m.id === id)
    if (!found) {
        return undefined
    }
    if (kind && found.kind !== kind) {
        return undefined
    }
    return found
}

// 채팅별 바인딩 → 전역 기본 슬롯 순서로 Text 통합 모델을 찾는다. 없으면 undefined(기존 레거시 경로 유지).
export function resolveUnifiedTextModel(
    db: UnifiedModelDatabaseView | null | undefined,
    chat: UnifiedModelChatView | null | undefined,
    mode: string,
): UnifiedModel | undefined {
    const isMain = mode === 'model'
    const chatId = isMain ? chat?.unifiedModelBinding?.main : chat?.unifiedModelBinding?.sub
    if (chatId) {
        const bound = findUnifiedModel(db, chatId, 'text')
        if (bound) {
            return bound
        }
    }
    const slotId = isMain ? db?.unifiedModelSlots?.textMain : db?.unifiedModelSlots?.textSub
    return findUnifiedModel(db, slotId, 'text')
}

export function resolveUnifiedSlotModel(
    db: UnifiedModelDatabaseView | null | undefined,
    slot: 'image' | 'tts' | 'embedding',
): UnifiedModel | undefined {
    return findUnifiedModel(db, db?.unifiedModelSlots?.[slot], slot)
}

// 고급 설정(추가 요청 파라미터) 문자열을 [key, value] 목록으로 파싱한다.
// 빈 줄과 # / // 주석 줄은 무시하며, 첫 '=' 앞뒤 공백은 정리한다.
export function parseUnifiedAdditionalParams(raw?: string): [string, string][] {
    if (!raw || raw.trim() === '') {
        return []
    }
    const result: [string, string][] = []
    for (const rawLine of raw.split(/\r?\n/)) {
        const line = rawLine.trim()
        if (line === '' || line.startsWith('#') || line.startsWith('//')) {
            continue
        }
        const eq = line.indexOf('=')
        if (eq <= 0) {
            continue
        }
        const key = line.slice(0, eq).trim()
        const value = line.slice(eq + 1).trim()
        if (key !== '' && value !== '') {
            result.push([key, value])
        }
    }
    return result
}
