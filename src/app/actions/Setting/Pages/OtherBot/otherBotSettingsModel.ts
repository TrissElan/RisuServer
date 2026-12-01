// 그 밖의 봇 설정 쪽(원본 reference/src/lib/Setting/Pages/OtherBotSettings.svelte)의 이름, 지역 상태, 쓸 수 있는 칸 목록, 원본의 $effect.
//
// 원본의 $effect 와 어디로 갔는지
//   43-58행   similarMemoryRatio 가 바뀌면 1 이하로 줄이고, 합이 1 을 넘으면 recentMemoryRatio 를 1 - 값으로 맞춘다     → runHypaV3Effects (similar)
//   60-75행   recentMemoryRatio 가 바뀌면 1 이하로 줄이고, 합이 1 을 넘으면 similarMemoryRatio 를 1 - 값으로 맞춘다     → runHypaV3Effects (recent)
//   227-237행 wavespeedLoras(지역 상태)가 바뀌면 빈 주소를 빼고 DBState.db.wavespeedImage.loras 에 옮긴다               → syncWavespeedLoras
// 두 HypaV3 효과는 읽는 값(고른 프리셋의 settings, 자기 값)이 바뀔 때만 다시 돈다. 서버판은 값을 쓰기 전과 뒤를 견주어 같은 때에 같은 효과를 돌린다.
// 첫 실행은 이 쪽이 열릴 때(openOtherBotSettings)이다.
//
// 원본이 그리면서 보내던 바깥 요청과 어디로 갔는지
//   getMaxMemoryRatio() ({#await}. 77-93행, 1214행) → 지역 상태 maxMemoryRatio. 이 쪽이 열릴 때와 기억 방식을 HypaV3 로 바꿀 때 받는다(같은 입력이면 같은 값이다).
//   fetchWavespeedModels() (121-183행)             → 동작 fetchWavespeedModels (원본도 단추를 눌렀을 때만 부른다)
//
// 원본과 다르게 가는 것(AGENTS.md 원본과 다르게 가는 것)
//   기억 방식은 HypaV3 만 남는다(제외하는 기능 > HypaV3를 뺀 기억 방식). setHypaType 은 'none' 과 'hypaV3' 만 받는다.
//   임베딩 모델을 고르는 선택은 없고 사용자 지정 칸(hypaCustomSettings)만 있다(바꾸는 기능 > 임베딩 모델). hypaModel 은 쓰지 않는다.
//   요약 모델은 'subModel' 만 있다(제외하는 기능 > 브라우저 안에서 모델을 실행하는 기능: web-llm).
import type { Database } from '../../../../../domain/database'
import type { HypaV3Settings } from '../../../../../domain/memory'
import type { LocalStateAccess } from '../../../../session/localState'
import type { FieldRule } from '../Bot/fieldAction'

// 원본: reference/src/lib/Setting/Pages/OtherBotSettings.svelte
export const OTHER_BOT_SETTINGS = 'lib/Setting/Pages/OtherBotSettings.svelte'

// 원본: reference/src/lib/Setting/Pages/OtherBotSettings.svelte
export const OTHER_BOT_SETTINGS_ACTION = {
    open: `${OTHER_BOT_SETTINGS}#open`,
    setSubmenu: `${OTHER_BOT_SETTINGS}#setSubmenu`,
    setField: `${OTHER_BOT_SETTINGS}#setField`,
    importComfyWorkflow: `${OTHER_BOT_SETTINGS}#importComfyWorkflow`,
    uploadVibe: `${OTHER_BOT_SETTINGS}#uploadVibe`,
    deleteVibe: `${OTHER_BOT_SETTINGS}#deleteVibe`,
    setVibeModel: `${OTHER_BOT_SETTINGS}#setVibeModel`,
    setVibeInfoExtracted: `${OTHER_BOT_SETTINGS}#setVibeInfoExtracted`,
    uploadNaiCharacterImage: `${OTHER_BOT_SETTINGS}#uploadNaiCharacterImage`,
    deleteNaiCharacterImage: `${OTHER_BOT_SETTINGS}#deleteNaiCharacterImage`,
    uploadNaiImage: `${OTHER_BOT_SETTINGS}#uploadNaiImage`,
    deleteNaiImage: `${OTHER_BOT_SETTINGS}#deleteNaiImage`,
    fetchWavespeedModels: `${OTHER_BOT_SETTINGS}#fetchWavespeedModels`,
    setWavespeedSearchQuery: `${OTHER_BOT_SETTINGS}#setWavespeedSearchQuery`,
    setWavespeedModel: `${OTHER_BOT_SETTINGS}#setWavespeedModel`,
    setWavespeedLoraPath: `${OTHER_BOT_SETTINGS}#setWavespeedLoraPath`,
    setWavespeedLoraScale: `${OTHER_BOT_SETTINGS}#setWavespeedLoraScale`,
    uploadWavespeedReference: `${OTHER_BOT_SETTINGS}#uploadWavespeedReference`,
    deleteWavespeedReference: `${OTHER_BOT_SETTINGS}#deleteWavespeedReference`,
    setHypaType: `${OTHER_BOT_SETTINGS}#setHypaType`,
    setHypaPresetId: `${OTHER_BOT_SETTINGS}#setHypaPresetId`,
    addHypaPreset: `${OTHER_BOT_SETTINGS}#addHypaPreset`,
    renameHypaPreset: `${OTHER_BOT_SETTINGS}#renameHypaPreset`,
    removeHypaPreset: `${OTHER_BOT_SETTINGS}#removeHypaPreset`,
    exportHypaPreset: `${OTHER_BOT_SETTINGS}#exportHypaPreset`,
    importHypaPreset: `${OTHER_BOT_SETTINGS}#importHypaPreset`,
} as const

// 이 쪽이 설정 창에서 여는 쪽 번호(원본 Settings.svelte 의 $SettingsMenuIndex. src/view/Setting/settingsPages.ts 의 번호표와 같다)
export const OTHER_BOT_SETTINGS_MENU_INDEX = 2

// 원본: reference/src/lib/Setting/Pages/OtherBotSettings.svelte:97-103
export interface WavespeedModel {
    model_id: string
    name: string
    base_price: number
    supportsImageInput: boolean
    supportsLoras: boolean
}

// 원본: reference/src/lib/Setting/Pages/OtherBotSettings.svelte:104-107
export interface LoraItem {
    path: string
    scale: number
}

// getMaxMemoryRatio 의 결과. 원본 {#await ...}{:then}{:catch} 의 두 갈래. 아직 받지 못했으면 null 이다(원본은 받는 동안 아무것도 그리지 않는다).
export type MaxMemoryRatioState = { status: 'done', value: number } | { status: 'error' }

// 원본: reference/src/lib/Setting/Pages/OtherBotSettings.svelte:25, 108-115, 1214 의 $state 와 {#await} 결과
export function otherBotSettingsLocalState(local: LocalStateAccess, db: Database) {
    return {
        // 원본 25행
        submenu: local.store<number>(OTHER_BOT_SETTINGS, 'submenu', () => (db.useLegacyGUI ? -1 : 0)),
        // 원본 108-115행
        wavespeedModels: local.store<WavespeedModel[]>(OTHER_BOT_SETTINGS, 'wavespeedModels', () => []),
        isWavespeedLoading: local.store<boolean>(OTHER_BOT_SETTINGS, 'isWavespeedLoading', () => false),
        wavespeedSearchQuery: local.store<string>(OTHER_BOT_SETTINGS, 'wavespeedSearchQuery', () => ''),
        wavespeedLoras: local.store<LoraItem[]>(OTHER_BOT_SETTINGS, 'wavespeedLoras', () => [
            { path: '', scale: 1.0 },
            { path: '', scale: 1.0 },
            { path: '', scale: 1.0 },
        ]),
        maxMemoryRatio: local.store<MaxMemoryRatioState | null>(OTHER_BOT_SETTINGS, 'maxMemoryRatio', () => null),
    }
}

// 원본: reference/src/lib/Setting/Pages/OtherBotSettings.svelte:1001-1005 중 HypaV3 를 뺀 기억 방식(AGENTS.md 제외하는 기능 > HypaV3를 뺀 기억 방식)을 버린 값.
// 원본은 hypaV3 이 참이어도 hanuraiEnable, hypav2 가 참이면 그 갈래를 먼저 그렸다(1048, 1055행). 그 갈래들을 그리지 않으므로 값은 'hypaV3' 이거나 'none' 이다.
export function hypaTypeOf(db: Database): 'none' | 'hypaV3' {
    return db.hypaV3 && !db.hanuraiEnable && !db.hypav2 ? 'hypaV3' : 'none'
}

// 원본: reference/src/lib/Setting/Pages/OtherBotSettings.svelte:1001-1005 (기억 방식 select 의 값. 원본 순서 그대로)
// select 가 받는 값이다. 칸을 그리는 조건은 hypaTypeOf 이다. 'hypaV2', 'supaMemory', 'hanuraiMemory' 는 제외하는 기능이라 선택지가 없다.
export function hypaSelectValueOf(db: Database): 'hypaV3' | 'hypaV2' | 'supaMemory' | 'hanuraiMemory' | 'none' {
    return db.hypaV3 ? 'hypaV3' : db.hypav2 ? 'hypaV2' : db.supaModelType !== 'none' ? 'supaMemory' : db.hanuraiEnable ? 'hanuraiMemory' : 'none'
}

// 원본: reference/src/lib/Setting/Pages/OtherBotSettings.svelte:1194 (고른 프리셋의 settings. 없으면 undefined)
export function currentHypaSettings(db: Database): HypaV3Settings | undefined {
    return db.hypaV3Presets?.[db.hypaV3PresetId]?.settings
}

// ---- 값을 쓸 수 있는 칸 목록(Bot/fieldAction.ts) ----

const t = (path: string): FieldRule => ({ path, kind: 'text' })
const n = (path: string): FieldRule => ({ path, kind: 'number' })
const b = (path: string): FieldRule => ({ path, kind: 'boolean' })
const e = (path: string, options: readonly string[]): FieldRule => ({ path, kind: 'enum', options })

// 원본 271-287행
export const SD_PROVIDERS = ['', 'webui', 'novelai', 'dalle', 'stability', 'fal', 'comfyui', 'Imagen', 'openai-compat', 'wavespeed', 'comfy'] as const
// 원본 330-340행
export const NAI_IMG_MODELS = [
    'nai-diffusion-5-full', 'nai-diffusion-5-full-medium', 'nai-diffusion-5-curated', 'nai-diffusion-4-5-full', 'nai-diffusion-4-5-curated',
    'nai-diffusion-4-full', 'nai-diffusion-4-curated-preview', 'nai-diffusion-3', 'nai-diffusion-furry-3',
] as const
// 원본 352-369행(두 목록의 합)
export const NAI_SAMPLERS = ['k_euler_ancestral', 'k_dpmpp_2s_ancestral', 'k_dpmpp_2m_sde', 'k_euler', 'k_dpmpp_2m', 'k_dpmpp_sde', 'k_dpmpp_2s', 'ddim_v3'] as const
// 원본 373-378행
export const NAI_NOISE_SCHEDULES = ['native', 'karras', 'exponential', 'polyexponential'] as const
// 원본 388-394행
export const NAI_REFERENCE_MODES = ['', 'vibe', 'character'] as const
// 원본 474-498행
export const NAI_VIBE_MODELS = ['v4full', 'v4curated', 'v4-5full', 'v4-5curated'] as const
// 원본 680-702행
export const STABILITY_STYLES = [
    '', '3d-model', 'analog-film', 'anime', 'cinematic', 'comic-book', 'digital-art', 'enhance', 'fantasy-art', 'isometric', 'line-art',
    'low-poly', 'modeling-compound', 'neon-punk', 'origami', 'photographic', 'pixel-art', 'tile-texture',
] as const
// 원본 751-756행
export const FAL_MODELS = ['fal-ai/flux/dev', 'fal-ai/flux-lora', 'fal-ai/flux-pro', 'fal-ai/flux/schnell'] as const
// 원본 774-803행
export const IMAGEN_MODELS = ['imagen-4.0-generate-001', 'imagen-4.0-ultra-generate-001', 'imagen-4.0-fast-generate-001', 'imagen-3.0-generate-002'] as const
export const IMAGEN_ASPECT_RATIOS = ['1:1', '3:4', '4:3', '9:16', '16:9'] as const
export const IMAGEN_PERSON_GENERATION = ['allow_all', 'allow_adult', 'dont_allow'] as const
// 원본 817-831행
export const OPENAI_COMPAT_SIZES = ['1024x1024', '1536x1024', '1024x1536', '512x512', '256x256'] as const
export const OPENAI_COMPAT_QUALITIES = ['auto', 'low', 'medium', 'high'] as const
// 원본 895-899행
export const WAVESPEED_REFERENCE_MODES = ['', 'image', 'character'] as const

// 원본: reference/src/lib/Setting/Pages/OtherBotSettings.svelte:271-1333 (bind:value, bind:check)
// 원본의 bind:value / bind:check 가 묶던 DB 칸 가운데 OtherBotSettings.svelte 안에 있는 것 전부.
// 선택 값이 DB 에 따로 쓰이는 칸(wavespeedImage.model, NAIImgConfig.vibe_model_selection, NAIImgConfig.InfoExtracted, hypaV3PresetId, 기억 방식)은 전용 동작이 쓴다.
export function otherBotSettingsFieldRules(): FieldRule[] {
    // 고른 프리셋의 settings 칸만 쓸 수 있다(원본 1195행 {@const settings = ...[hypaV3PresetId].settings}).
    const hypa = (key: keyof HypaV3Settings, kind: FieldRule['kind'], options?: readonly string[]): FieldRule => ({
        path: `hypaV3Presets.#.settings.${key}`,
        kind,
        options,
        allow: (db, path) => path[1] === db.hypaV3PresetId && currentHypaSettings(db) !== undefined,
    })
    return [
        // 그림 생성: 공급자 고르기(원본 271행)와 WebUI(296-320행)
        e('sdProvider', SD_PROVIDERS),
        t('webUiUrl'), n('sdSteps'), n('sdCFG'),
        n('sdConfig.width'), n('sdConfig.height'), t('sdConfig.sampler_name'), b('sdConfig.enable_hr'),
        n('sdConfig.denoising_strength'), n('sdConfig.hr_scale'), t('sdConfig.hr_upscaler'),
        // NovelAI(325-650행)
        t('NAIImgUrl'), t('NAIApiKey'), e('NAIImgModel', NAI_IMG_MODELS),
        n('NAIImgConfig.width'), n('NAIImgConfig.height'), e('NAIImgConfig.sampler', NAI_SAMPLERS), e('NAIImgConfig.noise_schedule', NAI_NOISE_SCHEDULES),
        n('NAIImgConfig.steps'), n('NAIImgConfig.scale'), n('NAIImgConfig.cfg_rescale'),
        e('NAIImgConfig.reference_mode', NAI_REFERENCE_MODES),
        n('NAIImgConfig.reference_strength_multiple.#'),
        b('NAIImgConfig.style_aware'), b('NAIImgConfig.sm'), b('NAIImgConfig.sm_dyn'), b('NAIImgConfig.variety_plus'), b('NAIImgConfig.decrisp'), b('NAIImgConfig.legacy_uc'),
        b('NAII2I'), n('NAIImgConfig.strength'), n('NAIImgConfig.noise'),
        // Dall-E(657-664행)
        t('openAIKey'), e('dallEQuality', ['standard', 'hd']),
        // Stability(669-702행)
        t('stabilityKey'), e('stabilityModel', ['ultra', 'core', 'sd3-large', 'sd3-medium']), e('stabllityStyle', STABILITY_STYLES),
        // ComfyUI(706-738행)
        t('comfyUiUrl'), t('comfyConfig.workflow'), n('comfyConfig.timeout'),
        t('comfyConfig.posNodeID'), t('comfyConfig.posInputName'), t('comfyConfig.negNodeID'), t('comfyConfig.negInputName'),
        // Fal(742-766행)
        t('falToken'), e('falModel', FAL_MODELS), t('falLora'), n('falLoraScale'),
        // Imagen(770-803행)
        t('google.accessToken'), e('ImagenModel', IMAGEN_MODELS), e('ImagenImageSize', ['1K', '2K']), e('ImagenAspectRatio', IMAGEN_ASPECT_RATIOS), e('ImagenPersonGeneration', IMAGEN_PERSON_GENERATION),
        // OpenAI 호환(808-831행)
        t('openaiCompatImage.url'), t('openaiCompatImage.key'), t('openaiCompatImage.model'),
        e('openaiCompatImage.size', OPENAI_COMPAT_SIZES), e('openaiCompatImage.quality', OPENAI_COMPAT_QUALITIES),
        // WaveSpeed(836, 895행)
        t('wavespeedImage.key'), e('wavespeedImage.reference_mode', WAVESPEED_REFERENCE_MODES),
        // TTS(963-981행)
        b('ttsAutoSpeech'), t('elevenLabKey'), t('voicevoxUrl'), t('huggingfaceKey'), t('fishSpeechKey'),
        // 감정 그림(990행)
        e('emotionProcesser', ['submodel', 'embedding']),
        // 긴 기억: HypaV3 설정(1197-1271행)
        hypa('summarizationModel', 'enum', ['subModel']), hypa('summarizationPrompt', 'text'), hypa('reSummarizationPrompt', 'text'),
        hypa('memoryTokensRatio', 'number'), hypa('extraSummarizationRatio', 'number'), hypa('maxChatsPerSummary', 'number'), hypa('queryChatCount', 'number'),
        hypa('summaryChunkSeparator', 'text'), hypa('recentMemoryRatio', 'number'), hypa('similarMemoryRatio', 'number'),
        hypa('preserveOrphanedMemory', 'boolean'), hypa('processRegexScript', 'boolean'), hypa('doNotSummarizeUserMessage', 'boolean'),
        hypa('useExperimentalImpl', 'boolean'), hypa('alwaysToggleOn', 'boolean'),
        hypa('summarizationRequestsPerMinute', 'number'), hypa('summarizationMaxConcurrent', 'number'),
        hypa('embeddingRequestsPerMinute', 'number'), hypa('embeddingMaxConcurrent', 'number'),
        hypa('enableSimilarityCorrection', 'boolean'),
        // 임베딩 사용자 지정(1329-1333행)
        t('hypaCustomSettings.url'), t('hypaCustomSettings.key'), t('hypaCustomSettings.model'),
    ]
}

// ---- 원본의 $effect ----

export interface HypaV3EffectInputs {
    settings: HypaV3Settings | undefined
    similar: number | undefined
    recent: number | undefined
}

// 원본: reference/src/lib/Setting/Pages/OtherBotSettings.svelte:43-75 ($effect 가 읽는 값)
export function snapshotHypaV3EffectInputs(db: Database): HypaV3EffectInputs {
    const settings = currentHypaSettings(db)
    return { settings, similar: settings?.similarMemoryRatio, recent: settings?.recentMemoryRatio }
}

// 원본 43-58행
function similarEffect(settings: HypaV3Settings | undefined): void {
    const currentValue = settings?.similarMemoryRatio
    if (!currentValue) {
        return
    }
    const newValue = Math.min(currentValue, 1)
    settings!.similarMemoryRatio = newValue
    if (newValue + settings!.recentMemoryRatio > 1) {
        settings!.recentMemoryRatio = 1 - newValue
    }
}

// 원본 60-75행
function recentEffect(settings: HypaV3Settings | undefined): void {
    const currentValue = settings?.recentMemoryRatio
    if (!currentValue) {
        return
    }
    const newValue = Math.min(currentValue, 1)
    settings!.recentMemoryRatio = newValue
    if (newValue + settings!.similarMemoryRatio > 1) {
        settings!.similarMemoryRatio = 1 - newValue
    }
}

// 원본: reference/src/lib/Setting/Pages/OtherBotSettings.svelte:43-75
// 원본의 HypaV3 $effect 둘을 돌린다. before 가 null 이면 이 쪽이 열릴 때의 첫 실행이다(둘 다 돈다).
// 값이 바뀐 효과만 돈다: 고른 프리셋(settings 객체)이 바뀌었으면 둘 다, similarMemoryRatio 가 바뀌었으면 첫째, recentMemoryRatio 가 바뀌었으면 둘째.
// 효과가 서로의 값을 고치면 그 값을 읽는 효과가 다시 돈다(svelte 와 같다). 효과는 만든 순서대로 돈다.
// 값이 바뀌었으면 true.
export function runHypaV3Effects(db: Database, before: HypaV3EffectInputs | null): boolean {
    const settings = currentHypaSettings(db)
    const start = { similar: settings?.similarMemoryRatio, recent: settings?.recentMemoryRatio }
    const unseen: unknown = Symbol('unseen')
    let seenSimilar: unknown = before && before.settings === settings ? before.similar : unseen
    let seenRecent: unknown = before && before.settings === settings ? before.recent : unseen
    // 효과가 서로의 값을 고치는 연쇄는 값이 1 에서 멈추므로 끝난다. 그래도 상한을 둔다.
    for (let i = 0; i < 20; i++) {
        let ran = false
        if (settings?.similarMemoryRatio !== seenSimilar) {
            similarEffect(settings)
            // 효과가 자기 값을 고쳐도 자기를 다시 부르지 않는다(고친 값으로 다시 돌려도 결과가 같다).
            seenSimilar = settings?.similarMemoryRatio
            ran = true
        }
        if (settings?.recentMemoryRatio !== seenRecent) {
            recentEffect(settings)
            seenRecent = settings?.recentMemoryRatio
            ran = true
        }
        if (!ran) {
            break
        }
    }
    return start.similar !== settings?.similarMemoryRatio || start.recent !== settings?.recentMemoryRatio
}

// 원본: reference/src/lib/Setting/Pages/OtherBotSettings.svelte:227-237 (wavespeedLoras 를 DB 로 옮긴다(빈 주소는 뺀다).
export function syncWavespeedLoras(db: Database, loras: readonly LoraItem[]): boolean {
    if (!db.wavespeedImage) {
        return false
    }
    db.wavespeedImage.loras = loras
        .filter((item) => item.path && item.path.trim() !== '')
        .map((item) => ({ path: item.path, scale: item.scale }))
    return true
}
