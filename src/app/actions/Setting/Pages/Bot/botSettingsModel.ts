// 봇 설정 쪽(원본 reference/src/lib/Setting/Pages/BotSettings.svelte)의 이름, 지역 상태, 쓸 수 있는 칸 목록, 원본의 $effect, 바깥에서 받아 오는 목록.
//
// 원본의 $effect 와 어디로 갔는지
//   53-58행   nanogptUseSubscriptionEndpoint 가 바뀌면 nanogptRequestModel·Name 을 비운다(첫 실행은 건너뜀)      → runBotSettingsEffects (값을 쓰는 동작이 쓰기 전후를 견주어 부른다)
//   62-67행   nanogptRequestModel 이나 구독 방식이 바뀌면 nanogptProvider 를 비운다(첫 실행은 건너뜀)             → 같은 곳
//   71-81행   nanogptKey 가 비면 구독 방식·상태·모델·공급자를 비운다(첫 실행은 건너뜀)                          → 같은 곳
//   101-105행 $effect.pre: aiModel 이 textgen_webui 이거나 subModel 이 mancer 이면 useStreaming 을 스트림 주소가 wss:// 로 시작하는지로 정한다(첫 실행도 한다) → 같은 곳
//   128-133행 thinkingType 을 resolveClaudeThinkingType 으로 맞춘다(첫 실행도 한다)                               → 같은 곳
//   120-126행 nanogptInputMode(지역 상태)가 바뀌면 nanogptRequestModel·Name 을 비운다                           → BotSettingsActions 의 setNanogptInputMode
// '첫 실행'은 이 쪽이 열릴 때이다. 열릴 때는 openBotSettings(BotSettingsActions.ts)가 첫 실행을 하고 attachBotSettingsEffects 가 설정 창에서 이 쪽이 열릴 때 그것을 부른다.
//
// 원본이 그리면서 스스로 보내던 바깥 요청({#await ...})과 어디로 갔는지
//   getOllamaModels(ollamaURL, 'cloud', ollamaApiKey)                      → 지역 상태 ollamaCloud (키: 주소와 API 키)
//   Promise.all([getNanoGPTModels(), getNanoGPTSubscriptionModels(key)])   → 지역 상태 nanogpt (키: nanogptKey)
//   getOpenRouterModels()                                                   → 지역 상태 openrouter
//   getOpenRouterProviders() (OpenrouterSettings.svelte)                    → 지역 상태 openrouterProviders
// 이 쪽이 열릴 때와 값을 쓴 뒤에 loadBotSettingsRemote(BotSettingsActions.ts)가 필요한 것만 받는다(같은 키로 받았거나 받는 중이면 다시 받지 않는다).
// 받는 중이거나 지금 키로 받은 것이 없으면 view 는 원본의 {#await} 대기 모습(loading ModelGrid 등)을 그린다.
import type { Database } from '../../../../../domain/database'
import { LLMFormat } from '../../../../../domain/llm'
import { resolveClaudeThinkingType } from '../../../../../engine/llm/catalog/types'
import type { LLMModel } from '../../../../../engine/llm/catalog/types'
import type { ModelGridItem } from '../../../../../engine/llm/catalog/remote/modelGrid'
import { tokenizerList } from '../../../../../engine/tokenizer/tokenizerList'
import type { LocalStateAccess } from '../../../../session/localState'
import type { SessionStore } from '../../../../session/store'
import type { FieldRule } from './fieldAction'

// 원본: reference/src/lib/Setting/Pages/BotSettings.svelte
export const BOT_SETTINGS = 'lib/Setting/Pages/BotSettings.svelte'

// 원본: reference/src/lib/Setting/Pages/BotSettings.svelte
export const BOT_SETTINGS_ACTION = {
    setSubmenu: `${BOT_SETTINGS}#setSubmenu`,
    setField: `${BOT_SETTINGS}#setField`,
    setNanogptInputMode: `${BOT_SETTINGS}#setNanogptInputMode`,
    selectOllamaCloudModel: `${BOT_SETTINGS}#selectOllamaCloudModel`,
    selectNanogptModel: `${BOT_SETTINGS}#selectNanogptModel`,
    toggleStopStrings: `${BOT_SETTINGS}#toggleStopStrings`,
    addStopString: `${BOT_SETTINGS}#addStopString`,
    removeStopString: `${BOT_SETTINGS}#removeStopString`,
    addBias: `${BOT_SETTINGS}#addBias`,
    removeBias: `${BOT_SETTINGS}#removeBias`,
    downloadBias: `${BOT_SETTINGS}#downloadBias`,
    uploadBias: `${BOT_SETTINGS}#uploadBias`,
    addAdditionalParam: `${BOT_SETTINGS}#addAdditionalParam`,
    removeAdditionalParam: `${BOT_SETTINGS}#removeAdditionalParam`,
    enablePromptTemplate: `${BOT_SETTINGS}#enablePromptTemplate`,
    toggleCustomFlag: `${BOT_SETTINGS}#toggleCustomFlag`,
    toggleSearchTool: `${BOT_SETTINGS}#toggleSearchTool`,
    uploadIcon: `${BOT_SETTINGS}#uploadIcon`,
    openPresetList: `${BOT_SETTINGS}#openPresetList`,
    open: `${BOT_SETTINGS}#open`,
} as const

// 이 쪽이 NanoGPT 칸 위젯(NanoGPTDashboard, NanoGPTProviderPicker)에 주는 instance. view 와 동작이 같아야 한다.
// 원본: reference/src/lib/Setting/Pages/BotSettings.svelte:349, 381-385
export const BOT_NANOGPT_INSTANCE = 'BotSettings'

// 원본 BotSettings.svelte:752-775 가 누르는 사용자 지정 깃발 단추의 번호(LLMFlags 의 값). 11(poolSupported), 25 이상은 단추가 없다.
export const CUSTOM_FLAG_BUTTONS: readonly { name: string, flag: number }[] = [
    { name: 'hasImageInput', flag: 0 },
    { name: 'hasImageOutput', flag: 1 },
    { name: 'hasAudioInput', flag: 2 },
    { name: 'hasAudioOutput', flag: 3 },
    { name: 'hasPrefill', flag: 4 },
    { name: 'hasCache', flag: 5 },
    { name: 'hasFullSystemPrompt', flag: 6 },
    { name: 'hasFirstSystemPrompt', flag: 7 },
    { name: 'hasStreaming', flag: 8 },
    { name: 'requiresAlternateRole', flag: 9 },
    { name: 'mustStartWithUserInput', flag: 10 },
    { name: 'hasVideoInput', flag: 12 },
    { name: 'OAICompletionTokens', flag: 13 },
    { name: 'DeveloperRole', flag: 14 },
    { name: 'geminiThinking', flag: 15 },
    { name: 'geminiBlockOff', flag: 16 },
    { name: 'deepSeekPrefix', flag: 17 },
    { name: 'deepSeekThinkingInput', flag: 18 },
    { name: 'deepSeekThinkingOutput', flag: 19 },
    { name: 'noCivilIntegrity', flag: 20 },
    { name: 'claudeThinking', flag: 21 },
    { name: 'claudeAdaptiveThinking', flag: 22 },
    { name: 'claudeXHighEffort', flag: 23 },
    { name: 'deepSeekThinkingToggle', flag: 24 },
]

// 원본 BotSettings.svelte:46-49
export const OPENROUTER_PINNED_ITEMS = [
    { id: 'risu/free', displayName: 'Free Auto', providerName: 'Risu' },
    { id: 'openrouter/auto', displayName: 'OpenRouter Auto', providerName: 'OpenRouter' },
] as const

export type NanogptInputMode = 'list' | 'manual'

// 바깥에서 받아 온 목록 하나. key 는 받을 때의 입력(이 키가 지금 값으로 만든 키와 같아야 쓴다).
export interface RemoteSlot<T> {
    key: string
    status: 'loading' | 'done'
    data: T
}

// 바깥 목록 하나를 받는다. 같은 키로 받았거나 받는 중이면 다시 받지 않는다.
// 원본에는 없다({#await} 가 받던 목록을 지역 상태에 두는 틀). AGENTS.md 화면을 만드는 방식
export async function loadRemoteSlot<T>(store: SessionStore<RemoteSlot<T> | null>, key: string, empty: T, fetch: () => Promise<T>): Promise<void> {
    if (store.get()?.key === key) {
        return
    }
    store.set({ key, status: 'loading', data: empty })
    let data: T
    try {
        data = await fetch()
    } catch {
        data = empty
    }
    // 그 사이 키가 바뀌었으면(새 받기가 시작됐으면) 버린다.
    if (store.get()?.key === key) {
        store.set({ key, status: 'done', data })
    }
}

export interface NanogptLists {
    regular: ModelGridItem[]
    sub: ModelGridItem[]
}

// 원본의 $state submenu, nanogptInputMode 와 바깥 목록
export function botSettingsLocalState(local: LocalStateAccess, db: Database) {
    return {
        // 원본 114행
        submenu: local.store<number>(BOT_SETTINGS, 'submenu', () => (db.useLegacyGUI ? -1 : 0)),
        // 원본 117행
        nanogptInputMode: local.store<NanogptInputMode>(BOT_SETTINGS, 'nanogptInputMode', () => (db.nanogptRequestModel && !db.nanogptRequestModelName ? 'manual' : 'list')),
        openrouter: local.store<RemoteSlot<ModelGridItem[]> | null>(BOT_SETTINGS, 'openrouter', () => null),
        nanogpt: local.store<RemoteSlot<NanogptLists> | null>(BOT_SETTINGS, 'nanogpt', () => null),
        ollamaCloud: local.store<RemoteSlot<ModelGridItem[]> | null>(BOT_SETTINGS, 'ollamaCloud', () => null),
    }
}

// 원본 135-136행
export function usesOllamaLocal(db: Database): boolean {
    return db.aiModel === 'ollama-hosted' || db.subModel === 'ollama-hosted'
}
// 원본: reference/src/lib/Setting/Pages/BotSettings.svelte:136
export function usesOllamaCloud(db: Database): boolean {
    return db.aiModel === 'ollama-cloud' || db.subModel === 'ollama-cloud'
}

// 원본: reference/src/lib/Setting/Pages/BotSettings.svelte:345
export function isNanogptSelected(db: Database): boolean {
    return db.aiModel === 'nanogpt' || db.subModel === 'nanogpt'
}
// 원본: reference/src/lib/Setting/Pages/BotSettings.svelte:390
export function isOpenrouterSelected(db: Database): boolean {
    return db.aiModel === 'openrouter' || db.subModel === 'openrouter'
}

// 바깥 목록의 키. 원본 {#await} 식이 읽는 값이다.
// 원본: reference/src/lib/Setting/Pages/BotSettings.svelte:395 (getOpenRouterModels() 는 키 없이 한 번)
export const OPENROUTER_LIST_KEY = 'openrouter'
// 원본: reference/src/lib/Setting/Pages/BotSettings.svelte:370 (getNanoGPTSubscriptionModels(DBState.db.nanogptKey))
export function nanogptListKey(db: Database): string {
    return db.nanogptKey
}
// 원본: reference/src/lib/Setting/Pages/BotSettings.svelte:275 (getOllamaModels(ollamaURL, cloud, ollamaApiKey))
export function ollamaCloudListKey(db: Database): string {
    return JSON.stringify([db.ollamaURL, db.ollamaApiKey])
}

// ---- 값을 쓸 수 있는 칸 목록(fieldAction.ts) ----

const VERTEX_HOOK = ['clearVertexToken'] as const

const OLLAMA_FORMATS: number[] = [LLMFormat.Ollama, LLMFormat.OpenAICompatible, LLMFormat.OpenAIResponseAPI, LLMFormat.Anthropic]
const CUSTOM_API_FORMATS: number[] = [
    LLMFormat.OpenAICompatible, LLMFormat.OpenAIResponseAPI, LLMFormat.Anthropic, LLMFormat.Mistral, LLMFormat.GoogleCloud, LLMFormat.Cohere,
]

const t = (path: string, hooks?: readonly string[]): FieldRule => ({ path, kind: 'text', hooks })
const n = (path: string): FieldRule => ({ path, kind: 'number' })
const b = (path: string): FieldRule => ({ path, kind: 'boolean' })

// 원본의 bind:value / bind:check 가 묶던 DB 칸 가운데 BotSettings.svelte 안에 있는 것 전부.
export function botSettingsFieldRules(getKeyIdentifiers: (db: Database) => (string | undefined)[]): FieldRule[] {
    return [
        // 모델 고르기(ModelList bind. 원본 167, 170행)
        t('aiModel'), t('subModel'),
        // 키·주소 칸(원본 174-224, 253, 258, 347, 392, 411행 등)
        t('google.accessToken'),
        t('google.projectId', VERTEX_HOOK), t('vertexClientEmail', VERTEX_HOOK), t('vertexPrivateKey', VERTEX_HOOK),
        { path: 'vertexRegion', kind: 'enum', options: ['global', 'us-central1', 'us-west1'], hooks: VERTEX_HOOK },
        t('novellistAPI'), t('mancerHeader'), t('claudeAPIKey'), t('mistralKey'), t('novelai.token'),
        t('forceReplaceUrl'), t('proxyKey'), t('customProxyRequestModel'),
        { path: 'customAPIFormat', kind: 'intEnum', options: CUSTOM_API_FORMATS },
        t('cohereAPIKey'),
        t('ollamaURL'),
        { path: 'ollamaInputMode', kind: 'enum', options: ['list', 'manual'] },
        t('ollamaCloudModel', ['clearOllamaCloudModelName']),
        t('ollamaApiKey'),
        { path: 'ollamaRequestFormat', kind: 'intEnum', options: OLLAMA_FORMATS },
        b('useStreaming'),
        t('ollamaModel', ['ollamaLocalModel']),
        { path: 'ollamaThinkingMode', kind: 'enum', options: ['auto', 'off', 'on', 'low', 'medium', 'high'] },
        t('nanogptKey'), b('nanogptUseSubscriptionEndpoint'),
        t('nanogptRequestModel', ['clearNanogptModelName']),
        t('nanogptProvider'),
        t('openrouterKey'), t('openrouterRequestModel'),
        { path: 'customTokenizer', kind: 'enum', options: tokenizerList.map((entry) => entry[0]) },
        t('openAIKey'),
        // 원본 416, 421행: 지금 고른 모델(주 모델이나 보조 모델)의 keyIdentifier 칸만 쓴다.
        { path: 'OaiCompAPIKeys.*', kind: 'text', allow: (db, path) => getKeyIdentifiers(db).includes(String(path[1])) },
        b('streamGeminiThoughts'), b('reverseProxyOobaMode'), b('NAIadventure'), b('NAIappendName'),
        t('currentPluginProvider'), t('koboldURL'), t('echoMessage'), n('echoDelay'),
        t('hordeConfig.apiKey'), t('textgenWebUIBlockingURL'), t('textgenWebUIStreamURL'),
        // 매개변수 쪽(원본 499-562행)
        n('ooba.repetition_penalty'), n('ooba.length_penalty'), n('ooba.top_k'), n('ooba.top_p'), n('ooba.typical_p'), n('ooba.top_a'), n('ooba.no_repeat_ngram_size'),
        b('ooba.do_sample'), b('ooba.add_bos_token'), b('ooba.ban_eos_token'), b('ooba.skip_special_tokens'), b('ooba.formating.useName'),
        t('localStopStrings.#'),
        t('NAIsettings.starter'), t('NAIsettings.seperator'),
        n('NAIsettings.topP'), n('NAIsettings.topK'), n('NAIsettings.topA'), n('NAIsettings.tailFreeSampling'), n('NAIsettings.typicalp'),
        n('NAIsettings.repetitionPenalty'), n('NAIsettings.repetitionPenaltyRange'), n('NAIsettings.repetitionPenaltySlope'),
        n('NAIsettings.frequencyPenalty'), n('NAIsettings.presencePenalty'), n('NAIsettings.mirostat_lr'), n('NAIsettings.mirostat_tau'), n('NAIsettings.cfg_scale'),
        n('ainconfig.top_p'), n('ainconfig.rep_pen'), n('ainconfig.rep_pen_range'), n('ainconfig.rep_pen_slope'), n('ainconfig.top_k'), n('ainconfig.top_a'), n('ainconfig.typical_p'),
        // 그 밖의 쪽(원본 652, 655, 703, 706, 748, 781, 839, 842, 845, 850행)
        t('bias.#.0'), n('bias.#.1'),
        t('additionalParams.#.0'), t('additionalParams.#.1'),
        b('enableCustomFlags'), t('moduleIntergration'),
        t('mainPrompt'), t('jailbreak'), t('globalNote'), b('promptPreprocess'),
        { path: 'formatingOrder', kind: 'stringArray' },
    ]
}

// 원본 oninput 이 하던 일. DB 에서 바뀐 최상위 필드 이름을 돌려준다.
export const BOT_SETTINGS_HOOKS: Readonly<Record<string, (db: Database) => string[]>> = {
    // 원본 107-111행 (clearVertexToken)
    clearVertexToken(db) {
        db.vertexAccessToken = ''
        db.vertexAccessTokenExpires = 0
        return ['vertexAccessToken', 'vertexAccessTokenExpires']
    },
    // 원본 273행
    clearOllamaCloudModelName(db) {
        db.ollamaCloudModelName = ''
        return ['ollamaCloudModelName']
    },
    // 원본 318행
    ollamaLocalModel(db) {
        db.ollamaModelSource = 'local'
        db.ollamaModelName = ''
        return ['ollamaModelSource', 'ollamaModelName']
    },
    // 원본 368행
    clearNanogptModelName(db) {
        db.nanogptRequestModelName = ''
        return ['nanogptRequestModelName']
    },
}

// ---- 원본의 $effect ----

export interface EffectInputs {
    nanoSub: boolean
    nanoModel: string
    nanoKey: string
    aiModel: string
    subModel: string
    streamUrl: string
}

// 원본: reference/src/lib/Setting/Pages/BotSettings.svelte:53-133 ($effect 가 읽는 값)
export function snapshotEffectInputs(db: Database): EffectInputs {
    return {
        nanoSub: db.nanogptUseSubscriptionEndpoint,
        nanoModel: db.nanogptRequestModel,
        nanoKey: db.nanogptKey,
        aiModel: db.aiModel,
        subModel: db.subModel,
        streamUrl: db.textgenWebUIStreamURL,
    }
}

// 원본의 $effect 를 돌린다. before 가 null 이면 이 쪽이 열릴 때의 첫 실행이다(nanogpt 세 효과는 첫 실행을 건너뛴다). 바뀐 최상위 필드 이름을 돌려준다.
export function runBotSettingsEffects(db: Database, before: EffectInputs | null, getModelInfo: (id?: string | null) => LLMModel): string[] {
    const changed = new Set<string>()
    const put = <K extends keyof Database>(field: K, value: Database[K]) => {
        if (db[field] !== value) {
            db[field] = value
            changed.add(field)
        }
    }
    if (before) {
        // 71-81행
        if (before.nanoKey !== db.nanogptKey && !db.nanogptKey) {
            put('nanogptUseSubscriptionEndpoint', false)
            put('nanogptSubscriptionState', '')
            put('nanogptRequestModel', '')
            put('nanogptRequestModelName', '')
            put('nanogptProvider', '')
        }
        // 53-58행
        if (before.nanoSub !== db.nanogptUseSubscriptionEndpoint) {
            put('nanogptRequestModel', '')
            put('nanogptRequestModelName', '')
        }
        // 62-67행
        if (before.nanoModel !== db.nanogptRequestModel || before.nanoSub !== db.nanogptUseSubscriptionEndpoint) {
            put('nanogptProvider', '')
        }
    }
    // 101-105행
    if (!before || before.aiModel !== db.aiModel || before.subModel !== db.subModel || before.streamUrl !== db.textgenWebUIStreamURL) {
        if (db.aiModel === 'textgen_webui' || db.subModel === 'mancer') {
            put('useStreaming', db.textgenWebUIStreamURL.startsWith('wss://'))
        }
    }
    // 128-133행
    put('thinkingType', resolveClaudeThinkingType(getModelInfo(db.aiModel).flags, db.thinkingType))
    return [...changed]
}
