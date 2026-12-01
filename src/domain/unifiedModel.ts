// 전역 통합 모델 관리(Text / 이미지 생성 / TTS / 임베딩)의 데이터 모델과 URL 자동 결합 규칙.
// 근거: AGENTS.md (통합 모델 프리셋 기본 방식) 및 reference-pocketrisu/src/ts/preset/types.ts

export type UnifiedModelKind = 'text' | 'image' | 'tts' | 'embedding'

export type UnifiedTextFormat = 'openai-chat' | 'openai-responses' | 'anthropic' | 'gemini'
export type UnifiedImageFormat = 'openai-images' | 'comfyui' | 'webui' | 'novelai'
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
    additionalParams?: string
    // Image 전용 옵션
    imageSize?: string
    imageQuality?: string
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
    // Image
    {
        format: 'openai-images',
        kind: 'image',
        label: 'OpenAI Images 호환',
        defaultBaseUrl: 'https://api.openai.com/v1',
        suffix: '/images/generations',
        modelPlaceholder: 'gpt-image-1, dall-e-3 등',
    },
    {
        format: 'comfyui',
        kind: 'image',
        label: 'ComfyUI',
        defaultBaseUrl: 'http://127.0.0.1:8188',
        suffix: '/prompt',
        modelPlaceholder: '(워크플로우는 이미지 설정 사용)',
    },
    {
        format: 'webui',
        kind: 'image',
        label: 'Stable Diffusion WebUI (A1111/Forge)',
        defaultBaseUrl: 'http://127.0.0.1:7860',
        suffix: '/sdapi/v1/txt2img',
        modelPlaceholder: '(체크포인트는 WebUI 설정 사용)',
    },
    {
        format: 'novelai',
        kind: 'image',
        label: 'NovelAI Image',
        defaultBaseUrl: 'https://image.novelai.net',
        suffix: '/ai/generate-image',
        modelPlaceholder: 'nai-diffusion-4-full 등',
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
        case 'openai-images':
            return appendSuffixOnce(base, '/images/generations')
        case 'comfyui':
            return appendSuffixOnce(base, '/prompt')
        case 'webui':
            return appendSuffixOnce(base, '/sdapi/v1/txt2img')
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

export function createEmptyUnifiedModel(id: string, kind: UnifiedModelKind, format?: UnifiedModelFormat): UnifiedModel {
    const chosenFormat = format && isValidFormatForKind(kind, format) ? format : defaultFormatForKind(kind)
    const spec = getUnifiedFormatSpec(chosenFormat)
    return {
        id,
        name: `새 ${kind === 'text' ? 'Text' : kind === 'image' ? '이미지' : kind === 'tts' ? 'TTS' : '임베딩'} 모델`,
        kind,
        format: chosenFormat,
        baseUrl: spec.defaultBaseUrl,
        useFullUrl: false,
        apiKey: '',
        model: '',
        ...(kind === 'text' ? { useStreaming: true } : {}),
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
