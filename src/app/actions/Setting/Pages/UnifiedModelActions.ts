// 설정 > 통합 모델 관리(Text / 이미지 생성 / TTS / 임베딩) 동작.
// 근거: AGENTS.md (통합 모델 프리셋 기본 방식) 및 reference-pocketrisu/src/lib/Setting/Pages/Model/ModelPresetSettings.svelte
import type { Database } from '../../../../domain/database'
import type { LLMFlags } from '../../../../domain/llm'
import {
    UNIFIED_MODEL_FLAG_DEFS,
    createEmptyUnifiedModel,
    defaultFlagsForTextFormat,
    defaultSystemPromptModeForFormat,
    getUnifiedFormatSpec,
    isValidFormatForKind,
    resolveUnifiedModelFlags,
    resolveUnifiedSystemPromptMode,
} from '../../../../domain/unifiedModel'
import type {
    ApiKeyPoolEntry,
    UnifiedModel,
    UnifiedModelKind,
    UnifiedModelSlots,
    UnifiedReasoningEffort,
    UnifiedSystemPromptMode,
    UnifiedThinkingMode,
} from '../../../../domain/unifiedModel'
import type { IdGenerator } from '../../../../ports/id'
import { safeStructuredClone } from '../../../../shared/clone'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import type { LocalStateAccess } from '../../../session/localState'
import type { Session } from '../../../session/session'
import { isRecord, parseBoolean, parseNone, parseText } from '../../core/args'

export const UNIFIED_MODEL_SETTINGS = 'lib/Setting/Pages/UnifiedModelSettings.svelte'

export const UNIFIED_MODEL_ACTION = {
    selectKind: `${UNIFIED_MODEL_SETTINGS}#selectKind`,
    addModel: `${UNIFIED_MODEL_SETTINGS}#addModel`,
    editModel: `${UNIFIED_MODEL_SETTINGS}#editModel`,
    closeEdit: `${UNIFIED_MODEL_SETTINGS}#closeEdit`,
    duplicateModel: `${UNIFIED_MODEL_SETTINGS}#duplicateModel`,
    removeModel: `${UNIFIED_MODEL_SETTINGS}#removeModel`,
    setSlot: `${UNIFIED_MODEL_SETTINGS}#setSlot`,
    setField: `${UNIFIED_MODEL_SETTINGS}#setField`,
    toggleFlag: `${UNIFIED_MODEL_SETTINGS}#toggleFlag`,
    clearApiKey: `${UNIFIED_MODEL_SETTINGS}#clearApiKey`,
    addPoolKey: `${UNIFIED_MODEL_SETTINGS}#addPoolKey`,
    setPoolKeyName: `${UNIFIED_MODEL_SETTINGS}#setPoolKeyName`,
    setPoolKeyValue: `${UNIFIED_MODEL_SETTINGS}#setPoolKeyValue`,
    removePoolKey: `${UNIFIED_MODEL_SETTINGS}#removePoolKey`,
    testModel: `${UNIFIED_MODEL_SETTINGS}#testModel`,
    toggleLegacySettings: `${UNIFIED_MODEL_SETTINGS}#toggleLegacySettings`,
} as const

export type UnifiedModelTab = UnifiedModelKind | 'keys'

const VALID_TABS: readonly UnifiedModelTab[] = ['text', 'image', 'tts', 'embedding', 'keys']
const VALID_SLOTS: readonly (keyof UnifiedModelSlots)[] = ['textMain', 'textSub', 'image', 'tts', 'embedding']
const VALID_FIELDS = [
    'name', 'format', 'baseUrl', 'useFullUrl', 'apiKeyRef', 'apiKey', 'model',
    'maxContext', 'maxResponse', 'temperature', 'useStreaming', 'decoupledStreaming',
    'thinkingMode', 'reasoningEffort', 'thinkingBudget', 'systemPromptMode',
    'imageSize', 'imageQuality',
    'naiSizePreset', 'naiWidth', 'naiHeight', 'naiForceSize', 'naiSampler',
    'naiSteps', 'naiScale', 'naiRescale', 'naiMedium', 'naiMediumNegativeWeight',
    'naiAllowPaid', 'naiSaveQuality',
    'ttsVoice', 'additionalParams',
] as const
const VALID_NAI_SIZE_PRESETS = ['square', 'portrait', 'landscape', 'custom'] as const
const VALID_NAI_SAMPLERS = [
    'k_euler_ancestral', 'k_euler', 'k_dpmpp_2s_ancestral', 'k_dpmpp_2m_sde',
    'k_dpmpp_2m', 'k_dpmpp_sde', 'ddim_v3',
] as const
const VALID_THINKING_MODES: readonly UnifiedThinkingMode[] = ['off', 'budget', 'adaptive', 'level']
const VALID_REASONING_EFFORTS: readonly UnifiedReasoningEffort[] = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']
const VALID_SYSTEM_PROMPT_MODES: readonly UnifiedSystemPromptMode[] = ['full', 'first', 'mergeTop', 'toUser']
type EditableField = (typeof VALID_FIELDS)[number]

export interface UnifiedModelTestResult {
    id: string
    ok: boolean
    message: string
}

export function unifiedModelLocalState(local: LocalStateAccess) {
    return {
        activeKind: local.store<UnifiedModelTab>(UNIFIED_MODEL_SETTINGS, 'activeKind', () => 'text'),
        editingId: local.store<string | null>(UNIFIED_MODEL_SETTINGS, 'editingId', () => null),
        testingId: local.store<string | null>(UNIFIED_MODEL_SETTINGS, 'testingId', () => null),
        testResult: local.store<UnifiedModelTestResult | null>(UNIFIED_MODEL_SETTINGS, 'testResult', () => null),
    }
}

export interface UnifiedModelActionDeps {
    getDatabase: () => Database | undefined
    ids: Pick<IdGenerator, 'uuid'>
    testUnifiedModel?: (session: Session, model: UnifiedModel) => Promise<{ ok: boolean, message: string }>
}

function ensureModels(db: Database): UnifiedModel[] {
    db.unifiedModels ??= []
    return db.unifiedModels
}

function ensureSlots(db: Database): UnifiedModelSlots {
    db.unifiedModelSlots ??= {}
    return db.unifiedModelSlots
}

function ensureApiKeyPool(db: Database): ApiKeyPoolEntry[] {
    db.apiKeyPool ??= []
    return db.apiKeyPool
}

function parseKindArgs(raw: unknown): { kind: UnifiedModelTab } {
    if (!isRecord(raw) || typeof raw.kind !== 'string' || !VALID_TABS.includes(raw.kind as UnifiedModelTab)) {
        throw new ActionInputError('모델 분류가 올바르지 않다')
    }
    return { kind: raw.kind as UnifiedModelTab }
}

function parseIdArgs(raw: unknown): { id: string } {
    if (!isRecord(raw) || typeof raw.id !== 'string' || raw.id.trim() === '') {
        throw new ActionInputError('모델 ID가 올바르지 않다')
    }
    return { id: raw.id }
}

function parseSlotArgs(raw: unknown): { slot: keyof UnifiedModelSlots } {
    if (!isRecord(raw) || typeof raw.slot !== 'string' || !VALID_SLOTS.includes(raw.slot as keyof UnifiedModelSlots)) {
        throw new ActionInputError('슬롯 이름이 올바르지 않다')
    }
    return { slot: raw.slot as keyof UnifiedModelSlots }
}

function parseFieldArgs(raw: unknown): { id: string, field: EditableField } {
    if (
        !isRecord(raw)
        || typeof raw.id !== 'string'
        || raw.id.trim() === ''
        || typeof raw.field !== 'string'
        || !(VALID_FIELDS as readonly string[]).includes(raw.field)
    ) {
        throw new ActionInputError('필드 인자가 올바르지 않다')
    }
    return { id: raw.id, field: raw.field as EditableField }
}

function parseOptionalNumber(raw: unknown): number | undefined {
    if (raw === '' || raw === null || raw === undefined) {
        return undefined
    }
    const n = typeof raw === 'number' ? raw : Number(String(raw).trim())
    if (!Number.isFinite(n)) {
        return undefined
    }
    return n
}

export function registerUnifiedModelActions(registry: ActionRegistry, deps: UnifiedModelActionDeps): void {
    registry.register<{ kind: UnifiedModelTab }, null>({
        name: UNIFIED_MODEL_ACTION.selectKind,
        parseArgs: parseKindArgs,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session, args }) {
            const st = unifiedModelLocalState(session.local)
            st.activeKind.set(args.kind)
            st.editingId.set(null)
            st.testResult.set(null)
        },
    })

    registry.register<null, null>({
        name: UNIFIED_MODEL_ACTION.addModel,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session }) {
            const db = deps.getDatabase()
            if (!db) {
                return
            }
            const st = unifiedModelLocalState(session.local)
            const tab = st.activeKind.get()
            const kind: UnifiedModelKind = tab === 'keys' ? 'text' : tab
            if (tab === 'keys') {
                st.activeKind.set('text')
            }
            const list = ensureModels(db)
            const model = createEmptyUnifiedModel(deps.ids.uuid(), kind)
            list.push(model)
            // 해당 분류의 전역 기본 슬롯이 비어 있으면 첫 모델을 자동 연결한다.
            const slots = ensureSlots(db)
            if (kind === 'text' && !slots.textMain) {
                slots.textMain = model.id
            } else if (kind === 'image' && !slots.image) {
                slots.image = model.id
            } else if (kind === 'tts' && !slots.tts) {
                slots.tts = model.id
            } else if (kind === 'embedding' && !slots.embedding) {
                slots.embedding = model.id
            }
            st.editingId.set(model.id)
            st.testResult.set(null)
        },
    })

    registry.register<{ id: string }, null>({
        name: UNIFIED_MODEL_ACTION.editModel,
        parseArgs: parseIdArgs,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session, args }) {
            const st = unifiedModelLocalState(session.local)
            st.editingId.set(args.id)
            st.testResult.set(null)
        },
    })

    registry.register<null, null>({
        name: UNIFIED_MODEL_ACTION.closeEdit,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session }) {
            const st = unifiedModelLocalState(session.local)
            st.editingId.set(null)
            st.testResult.set(null)
        },
    })

    registry.register<{ id: string }, null>({
        name: UNIFIED_MODEL_ACTION.duplicateModel,
        parseArgs: parseIdArgs,
        parseInput: parseNone,
        run({ session, args }) {
            const db = deps.getDatabase()
            if (!db) {
                return
            }
            const list = ensureModels(db)
            const src = list.find((m) => m.id === args.id)
            if (!src) {
                return
            }
            const copy = safeStructuredClone(src)
            copy.id = deps.ids.uuid()
            copy.name = `${src.name} (복사)`
            list.push(copy)
            unifiedModelLocalState(session.local).editingId.set(copy.id)
        },
    })

    registry.register<{ id: string }, null>({
        name: UNIFIED_MODEL_ACTION.removeModel,
        parseArgs: parseIdArgs,
        parseInput: parseNone,
        async run({ session, args }) {
            const db = deps.getDatabase()
            if (!db) {
                return
            }
            const list = ensureModels(db)
            const idx = list.findIndex((m) => m.id === args.id)
            if (idx < 0) {
                return
            }
            const target = list[idx]
            const ok = await session.dialog.alertConfirm(`모델 "${target.name}"을(를) 삭제하시겠습니까?`)
            if (!ok) {
                return
            }
            list.splice(idx, 1)
            const slots = ensureSlots(db)
            for (const slot of VALID_SLOTS) {
                if (slots[slot] === args.id) {
                    slots[slot] = ''
                }
            }
            const st = unifiedModelLocalState(session.local)
            if (st.editingId.get() === args.id) {
                st.editingId.set(null)
            }
        },
    })

    registry.register<{ slot: keyof UnifiedModelSlots }, string>({
        name: UNIFIED_MODEL_ACTION.setSlot,
        parseArgs: parseSlotArgs,
        parseInput: parseText,
        run({ args, input }) {
            const db = deps.getDatabase()
            if (!db) {
                return
            }
            const slots = ensureSlots(db)
            slots[args.slot] = input
        },
    })

    registry.register<{ id: string, field: EditableField }, unknown>({
        name: UNIFIED_MODEL_ACTION.setField,
        parseArgs: parseFieldArgs,
        parseInput: (raw) => raw,
        run({ args, input }) {
            const db = deps.getDatabase()
            if (!db) {
                return
            }
            const model = ensureModels(db).find((m) => m.id === args.id)
            if (!model) {
                return
            }
            switch (args.field) {
                case 'name':
                    model.name = parseText(input)
                    break
                case 'format': {
                    const nextFormat = parseText(input)
                    if (!isValidFormatForKind(model.kind, nextFormat)) {
                        throw new ActionInputError('해당 분류에서 쓸 수 없는 포맷이다')
                    }
                    const prevFormat = model.format
                    const prevSpec = getUnifiedFormatSpec(prevFormat)
                    const nextSpec = getUnifiedFormatSpec(nextFormat)
                    model.format = nextFormat
                    if (!model.useFullUrl && (!model.baseUrl.trim() || model.baseUrl.trim() === prevSpec.defaultBaseUrl)) {
                        model.baseUrl = nextSpec.defaultBaseUrl
                    }
                    const bothOpenAI = (prevFormat === 'openai-chat' || prevFormat === 'openai-responses')
                        && (nextFormat === 'openai-chat' || nextFormat === 'openai-responses')
                    if (!bothOpenAI) {
                        model.thinkingMode = undefined
                        model.reasoningEffort = undefined
                        model.thinkingBudget = undefined
                    }
                    if (model.kind === 'text') {
                        const prevDefaultMode = defaultSystemPromptModeForFormat(prevFormat)
                        const curMode = resolveUnifiedSystemPromptMode({ format: prevFormat, flags: model.flags, systemPromptMode: model.systemPromptMode })
                        if (curMode === prevDefaultMode) {
                            model.systemPromptMode = defaultSystemPromptModeForFormat(nextFormat)
                        }
                        const prevDefault = defaultFlagsForTextFormat(prevFormat).slice().sort((a, b) => a - b)
                        const curFlags = resolveUnifiedModelFlags({ format: prevFormat, flags: model.flags, systemPromptMode: model.systemPromptMode }).slice().sort((a, b) => a - b)
                        const isDefault = prevDefault.length === curFlags.length && prevDefault.every((v, i) => v === curFlags[i])
                        if (isDefault) {
                            model.flags = defaultFlagsForTextFormat(nextFormat)
                        }
                    }
                    break
                }
                case 'baseUrl':
                    model.baseUrl = parseText(input)
                    break
                case 'useFullUrl':
                    model.useFullUrl = parseBoolean(input)
                    break
                case 'apiKeyRef':
                    model.apiKeyRef = parseText(input)
                    break
                case 'apiKey': {
                    const nextKey = parseText(input).trim()
                    if (nextKey !== '') {
                        model.apiKey = nextKey
                    }
                    break
                }
                case 'model': {
                    const nextModel = parseText(input)
                    model.model = nextModel
                    if (model.kind === 'image') {
                        if (nextModel !== 'nai-diffusion-5-full') {
                            model.naiMedium = false
                        }
                        if (nextModel.startsWith('nai-diffusion-5-') && model.naiSampler === 'ddim_v3') {
                            model.naiSampler = 'k_euler_ancestral'
                        }
                    }
                    break
                }
                case 'maxContext':
                    model.maxContext = parseOptionalNumber(input)
                    break
                case 'maxResponse':
                    model.maxResponse = parseOptionalNumber(input)
                    break
                case 'temperature':
                    model.temperature = parseOptionalNumber(input)
                    break
                case 'useStreaming':
                    model.useStreaming = parseBoolean(input)
                    break
                case 'decoupledStreaming': {
                    const next = parseBoolean(input)
                    model.decoupledStreaming = next
                    if (next) {
                        model.useStreaming = true
                    }
                    break
                }
                case 'thinkingMode': {
                    const rawMode = parseText(input).trim()
                    if (rawMode === '') {
                        model.thinkingMode = undefined
                    } else if ((VALID_THINKING_MODES as readonly string[]).includes(rawMode)) {
                        model.thinkingMode = rawMode as UnifiedThinkingMode
                    } else {
                        throw new ActionInputError('추론 방식이 올바르지 않다')
                    }
                    break
                }
                case 'reasoningEffort': {
                    const rawEffort = parseText(input).trim()
                    if (rawEffort === '') {
                        model.reasoningEffort = undefined
                    } else if ((VALID_REASONING_EFFORTS as readonly string[]).includes(rawEffort)) {
                        model.reasoningEffort = rawEffort as UnifiedReasoningEffort
                    } else {
                        throw new ActionInputError('추론 강도가 올바르지 않다')
                    }
                    break
                }
                case 'thinkingBudget': {
                    const n = parseOptionalNumber(input)
                    model.thinkingBudget = n !== undefined && n >= 0 ? Math.floor(n) : undefined
                    break
                }
                case 'systemPromptMode': {
                    const rawMode = parseText(input).trim()
                    if ((VALID_SYSTEM_PROMPT_MODES as readonly string[]).includes(rawMode)) {
                        model.systemPromptMode = rawMode as UnifiedSystemPromptMode
                        model.flags = resolveUnifiedModelFlags(model)
                    } else {
                        throw new ActionInputError('System 프롬프트 처리 방식이 올바르지 않다')
                    }
                    break
                }
                case 'imageSize':
                    model.imageSize = parseText(input)
                    break
                case 'imageQuality':
                    model.imageQuality = parseText(input)
                    break
                case 'naiSizePreset': {
                    const preset = parseText(input).trim()
                    if (!(VALID_NAI_SIZE_PRESETS as readonly string[]).includes(preset)) {
                        throw new ActionInputError('크기 프리셋이 올바르지 않다')
                    }
                    model.naiSizePreset = preset as UnifiedModel['naiSizePreset']
                    if (preset === 'square') {
                        model.naiWidth = 1024
                        model.naiHeight = 1024
                    } else if (preset === 'portrait') {
                        model.naiWidth = 832
                        model.naiHeight = 1216
                    } else if (preset === 'landscape') {
                        model.naiWidth = 1216
                        model.naiHeight = 832
                    }
                    break
                }
                case 'naiWidth': {
                    const n = parseOptionalNumber(input)
                    if (n !== undefined) {
                        model.naiWidth = Math.max(64, Math.min(4096, Math.round(n / 64) * 64))
                    }
                    break
                }
                case 'naiHeight': {
                    const n = parseOptionalNumber(input)
                    if (n !== undefined) {
                        model.naiHeight = Math.max(64, Math.min(4096, Math.round(n / 64) * 64))
                    }
                    break
                }
                case 'naiForceSize':
                    model.naiForceSize = parseBoolean(input)
                    break
                case 'naiSampler': {
                    const s = parseText(input).trim()
                    if ((VALID_NAI_SAMPLERS as readonly string[]).includes(s)) {
                        model.naiSampler = s
                    }
                    break
                }
                case 'naiSteps': {
                    const n = parseOptionalNumber(input)
                    if (n !== undefined) {
                        model.naiSteps = Math.max(1, Math.min(50, Math.round(n)))
                    }
                    break
                }
                case 'naiScale': {
                    const n = parseOptionalNumber(input)
                    if (n !== undefined) {
                        model.naiScale = Math.max(0.1, Math.min(20, n))
                    }
                    break
                }
                case 'naiRescale': {
                    const n = parseOptionalNumber(input)
                    if (n !== undefined) {
                        model.naiRescale = Math.max(0, Math.min(1, n))
                    }
                    break
                }
                case 'naiMedium':
                    model.naiMedium = parseBoolean(input)
                    break
                case 'naiMediumNegativeWeight': {
                    const n = parseOptionalNumber(input)
                    if (n !== undefined) {
                        model.naiMediumNegativeWeight = Math.max(0.1, Math.min(5, n))
                    }
                    break
                }
                case 'naiAllowPaid':
                    model.naiAllowPaid = parseBoolean(input)
                    break
                case 'naiSaveQuality': {
                    const raw = parseText(input).trim()
                    if (raw === 'orig_png') {
                        model.naiSaveQuality = 'orig_png'
                    } else {
                        const n = Number(raw)
                        if (Number.isFinite(n)) {
                            model.naiSaveQuality = Math.max(5, Math.min(100, Math.round(n)))
                        }
                    }
                    break
                }
                case 'ttsVoice':
                    model.ttsVoice = parseText(input)
                    break
                case 'additionalParams':
                    model.additionalParams = parseText(input)
                    break
            }
        },
    })

    registry.register<{ id: string, flag: LLMFlags }, null>({
        name: UNIFIED_MODEL_ACTION.toggleFlag,
        parseArgs(raw) {
            const base = parseIdArgs(raw)
            const flag = (raw as Record<string, unknown>).flag
            if (typeof flag !== 'number' || !UNIFIED_MODEL_FLAG_DEFS.some((d) => d.flag === flag)) {
                throw new ActionInputError('올바르지 않은 모델 플래그다')
            }
            return { ...base, flag: flag as LLMFlags }
        },
        parseInput: parseNone,
        run({ args }) {
            const db = deps.getDatabase()
            const model = db?.unifiedModels?.find((m) => m.id === args.id)
            if (!model) {
                return
            }
            const current = resolveUnifiedModelFlags(model)
            if (current.includes(args.flag)) {
                model.flags = current.filter((f) => f !== args.flag)
            } else {
                model.flags = [...current, args.flag]
            }
        },
    })

    registry.register<{ id: string }, null>({
        name: UNIFIED_MODEL_ACTION.clearApiKey,
        parseArgs: parseIdArgs,
        parseInput: parseNone,
        run({ args }) {
            const db = deps.getDatabase()
            const model = db?.unifiedModels?.find((m) => m.id === args.id)
            if (!model) {
                return
            }
            model.apiKey = ''
        },
    })

    registry.register<null, null>({
        name: UNIFIED_MODEL_ACTION.addPoolKey,
        parseArgs: parseNone,
        parseInput: parseNone,
        run() {
            const db = deps.getDatabase()
            if (!db) {
                return
            }
            const pool = ensureApiKeyPool(db)
            pool.push({
                id: deps.ids.uuid(),
                name: `API 키 ${pool.length + 1}`,
                key: '',
            })
        },
    })

    registry.register<{ id: string }, string>({
        name: UNIFIED_MODEL_ACTION.setPoolKeyName,
        parseArgs: parseIdArgs,
        parseInput: parseText,
        run({ args, input }) {
            const db = deps.getDatabase()
            const entry = db?.apiKeyPool?.find((k) => k.id === args.id)
            if (!entry) {
                return
            }
            entry.name = input
        },
    })

    registry.register<{ id: string }, string>({
        name: UNIFIED_MODEL_ACTION.setPoolKeyValue,
        parseArgs: parseIdArgs,
        parseInput: parseText,
        run({ args, input }) {
            const db = deps.getDatabase()
            const entry = db?.apiKeyPool?.find((k) => k.id === args.id)
            if (!entry) {
                return
            }
            const trimmed = input.trim()
            if (trimmed !== '') {
                entry.key = trimmed
            }
        },
    })

    registry.register<{ id: string }, null>({
        name: UNIFIED_MODEL_ACTION.removePoolKey,
        parseArgs: parseIdArgs,
        parseInput: parseNone,
        async run({ session, args }) {
            const db = deps.getDatabase()
            if (!db) {
                return
            }
            const pool = ensureApiKeyPool(db)
            const idx = pool.findIndex((k) => k.id === args.id)
            if (idx < 0) {
                return
            }
            const entry = pool[idx]
            const refCount = (db.unifiedModels ?? []).filter((m) => m.apiKeyRef === args.id).length
            const msg = refCount > 0
                ? `API 키 "${entry.name}"을(를) 삭제하시겠습니까? (현재 ${refCount}개 모델에 연결되어 있으며 연결이 해제됩니다)`
                : `API 키 "${entry.name}"을(를) 삭제하시겠습니까?`
            const ok = await session.dialog.alertConfirm(msg)
            if (!ok) {
                return
            }
            pool.splice(idx, 1)
            for (const m of db.unifiedModels ?? []) {
                if (m.apiKeyRef === args.id) {
                    m.apiKeyRef = ''
                }
            }
        },
    })

    registry.register<{ id: string }, null>({
        name: UNIFIED_MODEL_ACTION.testModel,
        parseArgs: parseIdArgs,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session, args }) {
            const db = deps.getDatabase()
            const model = db?.unifiedModels?.find((m) => m.id === args.id)
            if (!model) {
                return
            }
            const st = unifiedModelLocalState(session.local)
            if (st.testingId.get() !== null) {
                return
            }
            st.testingId.set(model.id)
            st.testResult.set(null)
            try {
                if (!deps.testUnifiedModel) {
                    st.testResult.set({ id: model.id, ok: false, message: '테스트 기능이 연결되지 않았습니다.' })
                    return
                }
                const res = await deps.testUnifiedModel(session, model)
                st.testResult.set({ id: model.id, ok: res.ok, message: res.message })
            } catch (error) {
                st.testResult.set({
                    id: model.id,
                    ok: false,
                    message: error instanceof Error ? error.message : String(error),
                })
            } finally {
                st.testingId.set(null)
            }
        },
    })

    registry.register<null, boolean>({
        name: UNIFIED_MODEL_ACTION.toggleLegacySettings,
        parseArgs: parseNone,
        parseInput: parseBoolean,
        run({ input }) {
            const db = deps.getDatabase()
            if (!db) {
                return
            }
            db.showLegacyModelSettings = input
        },
    })
}
