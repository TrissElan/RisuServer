// 설정 > 장기기억 (HypaV3) 화면의 동작.
// 근거: HypaV3 요약 비율·옵션 및 프롬프트 템플릿 구조 편집(ChatML 양방향 호환).
import type { Database } from '../../../../domain/database'
import {
    defaultHypaPromptBlocks,
    parseHypaPromptBlocks,
    serializeHypaPromptBlocks,
} from '../../../../domain/hypaPromptTemplate'
import type { HypaPromptBlock, HypaPromptRole } from '../../../../domain/hypaPromptTemplate'
import { createHypaV3Preset } from '../../../../domain/memory'
import type { HypaV3Preset, HypaV3Settings } from '../../../../domain/memory'
import { ActionInputError } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import type { LocalStateAccess } from '../../../session/localState'
import { isRecord, parseBoolean, parseNone, parseText } from '../../core/args'
import { runHypaV3Effects, snapshotHypaV3EffectInputs } from './OtherBot/otherBotSettingsModel'

export const LONG_TERM_MEMORY_SETTINGS = 'lib/Setting/Pages/LongTermMemorySettings.svelte'
export const LONG_TERM_MEMORY_MENU_INDEX = 18

export const LONG_TERM_MEMORY_ACTION = {
    setSubTab: `${LONG_TERM_MEMORY_SETTINGS}#setSubTab`,
    toggleHypaV3: `${LONG_TERM_MEMORY_SETTINGS}#toggleHypaV3`,
    setPresetId: `${LONG_TERM_MEMORY_SETTINGS}#setPresetId`,
    addPreset: `${LONG_TERM_MEMORY_SETTINGS}#addPreset`,
    renamePreset: `${LONG_TERM_MEMORY_SETTINGS}#renamePreset`,
    removePreset: `${LONG_TERM_MEMORY_SETTINGS}#removePreset`,
    setNumberField: `${LONG_TERM_MEMORY_SETTINGS}#setNumberField`,
    setTextField: `${LONG_TERM_MEMORY_SETTINGS}#setTextField`,
    setBoolField: `${LONG_TERM_MEMORY_SETTINGS}#setBoolField`,
    addPromptBlock: `${LONG_TERM_MEMORY_SETTINGS}#addPromptBlock`,
    removePromptBlock: `${LONG_TERM_MEMORY_SETTINGS}#removePromptBlock`,
    movePromptBlock: `${LONG_TERM_MEMORY_SETTINGS}#movePromptBlock`,
    setPromptBlockRole: `${LONG_TERM_MEMORY_SETTINGS}#setPromptBlockRole`,
    setPromptBlockContent: `${LONG_TERM_MEMORY_SETTINGS}#setPromptBlockContent`,
    togglePromptBlockOpen: `${LONG_TERM_MEMORY_SETTINGS}#togglePromptBlockOpen`,
    resetPromptBlocks: `${LONG_TERM_MEMORY_SETTINGS}#resetPromptBlocks`,
} as const

export type LongTermMemorySubTab = 'ratios' | 'prompts'
export type HypaPromptTarget = 'summary' | 'resummary'

const VALID_TABS: readonly LongTermMemorySubTab[] = ['ratios', 'prompts']
const VALID_TARGETS: readonly HypaPromptTarget[] = ['summary', 'resummary']
const VALID_ROLES: readonly HypaPromptRole[] = ['system', 'user', 'assistant']

const NUMBER_FIELDS = [
    'memoryTokensRatio',
    'extraSummarizationRatio',
    'maxChatsPerSummary',
    'queryChatCount',
    'recentMemoryRatio',
    'similarMemoryRatio',
    'summarizationRequestsPerMinute',
    'summarizationMaxConcurrent',
    'embeddingRequestsPerMinute',
    'embeddingMaxConcurrent',
] as const
type NumberField = (typeof NUMBER_FIELDS)[number]

const BOOL_FIELDS = [
    'preserveOrphanedMemory',
    'processRegexScript',
    'doNotSummarizeUserMessage',
    'alwaysToggleOn',
    'enableSimilarityCorrection',
    'useExperimentalImpl',
] as const
type BoolField = (typeof BOOL_FIELDS)[number]

const TEXT_FIELDS = ['summaryChunkSeparator'] as const
type TextField = (typeof TEXT_FIELDS)[number]

export function longTermMemoryLocalState(local: LocalStateAccess) {
    return {
        subTab: local.store<LongTermMemorySubTab>(LONG_TERM_MEMORY_SETTINGS, 'subTab', () => 'ratios'),
        closedBlocks: local.store<Set<string>>(LONG_TERM_MEMORY_SETTINGS, 'closedBlocks', () => new Set<string>()),
    }
}

export function blockOpenKey(target: HypaPromptTarget, index: number): string {
    return `${target}:${index}`
}

export interface LongTermMemoryActionDeps {
    getDatabase: () => Database | undefined
}

function ensureCurrentPreset(db: Database): HypaV3Preset {
    if (!Array.isArray(db.hypaV3Presets) || db.hypaV3Presets.length === 0) {
        db.hypaV3Presets = [createHypaV3Preset('Default')]
        db.hypaV3PresetId = 0
    }
    const idx = Math.max(0, Math.min(db.hypaV3PresetId ?? 0, db.hypaV3Presets.length - 1))
    db.hypaV3PresetId = idx
    return db.hypaV3Presets[idx]
}

function promptFieldOf(target: HypaPromptTarget): 'summarizationPrompt' | 'reSummarizationPrompt' {
    return target === 'resummary' ? 'reSummarizationPrompt' : 'summarizationPrompt'
}

function readBlocks(settings: HypaV3Settings, target: HypaPromptTarget): HypaPromptBlock[] {
    return parseHypaPromptBlocks(settings[promptFieldOf(target)], target)
}

function writeBlocks(settings: HypaV3Settings, target: HypaPromptTarget, blocks: HypaPromptBlock[]): void {
    settings[promptFieldOf(target)] = serializeHypaPromptBlocks(blocks)
}

function parseTarget(raw: unknown): HypaPromptTarget {
    if (typeof raw !== 'string' || !VALID_TARGETS.includes(raw as HypaPromptTarget)) {
        throw new ActionInputError('프롬프트 대상이 올바르지 않다')
    }
    return raw as HypaPromptTarget
}

function parseIndex(raw: unknown): number {
    if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 0) {
        throw new ActionInputError('블록 번호가 올바르지 않다')
    }
    return raw
}

function clampFieldValue(field: NumberField, raw: number): number {
    switch (field) {
        case 'memoryTokensRatio':
        case 'extraSummarizationRatio':
        case 'recentMemoryRatio':
        case 'similarMemoryRatio':
            return Math.max(0, Math.min(1, Number(raw.toFixed(2))))
        case 'maxChatsPerSummary':
        case 'summarizationRequestsPerMinute':
        case 'embeddingRequestsPerMinute':
            return Math.max(1, Math.floor(raw))
        case 'queryChatCount':
            return Math.max(1, Math.min(20, Math.floor(raw)))
        case 'summarizationMaxConcurrent':
        case 'embeddingMaxConcurrent':
            return Math.max(1, Math.min(10, Math.floor(raw)))
    }
}

export function registerLongTermMemoryActions(registry: ActionRegistry, deps: LongTermMemoryActionDeps): void {
    const A = LONG_TERM_MEMORY_ACTION

    registry.register<{ tab: LongTermMemorySubTab }, null>({
        name: A.setSubTab,
        parseArgs(raw) {
            if (!isRecord(raw) || typeof raw.tab !== 'string' || !VALID_TABS.includes(raw.tab as LongTermMemorySubTab)) {
                throw new ActionInputError('탭 이름이 올바르지 않다')
            }
            return { tab: raw.tab as LongTermMemorySubTab }
        },
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session, args }) {
            longTermMemoryLocalState(session.local).subTab.set(args.tab)
        },
    })

    registry.register<null, boolean>({
        name: A.toggleHypaV3,
        parseArgs: parseNone,
        parseInput: parseBoolean,
        run({ input }) {
            const db = deps.getDatabase()
            if (!db) {
                return
            }
            if (input) {
                db.memoryAlgorithmType = 'hypaMemoryV3'
                db.supaModelType = 'none'
                db.hanuraiEnable = false
                db.hypav2 = false
                db.hypaV3 = true
                ensureCurrentPreset(db)
            } else {
                db.memoryAlgorithmType = 'none'
                db.supaModelType = 'none'
                db.hanuraiEnable = false
                db.hypav2 = false
                db.hypaV3 = false
            }
        },
    })

    registry.register<null, string>({
        name: A.setPresetId,
        parseArgs: parseNone,
        parseInput: parseText,
        run({ input }) {
            const db = deps.getDatabase()
            if (!db) {
                return
            }
            const presets = db.hypaV3Presets ?? []
            const idx = Number(input)
            if (Number.isInteger(idx) && idx >= 0 && idx < presets.length) {
                db.hypaV3PresetId = idx
            }
        },
    })

    registry.register<null, null>({
        name: A.addPreset,
        parseArgs: parseNone,
        parseInput: parseNone,
        run() {
            const db = deps.getDatabase()
            if (!db) {
                return
            }
            db.hypaV3Presets ??= []
            const next = createHypaV3Preset(`프리셋 ${db.hypaV3Presets.length + 1}`)
            db.hypaV3Presets.push(next)
            db.hypaV3PresetId = db.hypaV3Presets.length - 1
        },
    })

    registry.register<null, null>({
        name: A.renamePreset,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            const db = deps.getDatabase()
            if (!db) {
                return
            }
            const current = ensureCurrentPreset(db)
            const nextName = await session.dialog.alertInput('새 프리셋 이름을 입력하세요.', undefined, current.name)
            if (nextName && nextName.trim() !== '') {
                current.name = nextName.trim()
            }
        },
    })

    registry.register<null, null>({
        name: A.removePreset,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            const db = deps.getDatabase()
            if (!db) {
                return
            }
            const presets = db.hypaV3Presets ?? []
            if (presets.length <= 1) {
                session.dialog.alertError('마지막 프리셋은 삭제할 수 없습니다.')
                return
            }
            const current = ensureCurrentPreset(db)
            const ok = await session.dialog.alertConfirm(`장기기억 프리셋 "${current.name}"을(를) 삭제하시겠습니까?`)
            if (!ok) {
                return
            }
            presets.splice(db.hypaV3PresetId, 1)
            db.hypaV3PresetId = Math.max(0, Math.min(db.hypaV3PresetId, presets.length - 1))
        },
    })

    registry.register<{ field: NumberField }, string | number>({
        name: A.setNumberField,
        parseArgs(raw) {
            if (!isRecord(raw) || typeof raw.field !== 'string' || !(NUMBER_FIELDS as readonly string[]).includes(raw.field)) {
                throw new ActionInputError('숫자 필드가 올바르지 않다')
            }
            return { field: raw.field as NumberField }
        },
        parseInput(raw) {
            if (typeof raw === 'number' || typeof raw === 'string') {
                return raw
            }
            throw new ActionInputError('숫자 입력이 올바르지 않다')
        },
        run({ args, input }) {
            const db = deps.getDatabase()
            if (!db) {
                return
            }
            const n = typeof input === 'number' ? input : Number(input.trim())
            if (!Number.isFinite(n)) {
                return
            }
            const preset = ensureCurrentPreset(db)
            const before = snapshotHypaV3EffectInputs(db)
            preset.settings[args.field] = clampFieldValue(args.field, n)
            runHypaV3Effects(db, before)
        },
    })

    registry.register<{ field: TextField }, string>({
        name: A.setTextField,
        parseArgs(raw) {
            if (!isRecord(raw) || typeof raw.field !== 'string' || !(TEXT_FIELDS as readonly string[]).includes(raw.field)) {
                throw new ActionInputError('텍스트 필드가 올바르지 않다')
            }
            return { field: raw.field as TextField }
        },
        parseInput: parseText,
        run({ args, input }) {
            const db = deps.getDatabase()
            if (!db) {
                return
            }
            const preset = ensureCurrentPreset(db)
            preset.settings[args.field] = input
        },
    })

    registry.register<{ field: BoolField }, boolean>({
        name: A.setBoolField,
        parseArgs(raw) {
            if (!isRecord(raw) || typeof raw.field !== 'string' || !(BOOL_FIELDS as readonly string[]).includes(raw.field)) {
                throw new ActionInputError('불리언 필드가 올바르지 않다')
            }
            return { field: raw.field as BoolField }
        },
        parseInput: parseBoolean,
        run({ args, input }) {
            const db = deps.getDatabase()
            if (!db) {
                return
            }
            const preset = ensureCurrentPreset(db)
            preset.settings[args.field] = input
        },
    })

    registry.register<{ target: HypaPromptTarget, preset: 'plain' | 'slot' }, null>({
        name: A.addPromptBlock,
        parseArgs(raw) {
            if (!isRecord(raw)) {
                throw new ActionInputError('인자가 올바르지 않다')
            }
            const target = parseTarget(raw.target)
            const preset = raw.preset === 'slot' ? 'slot' : 'plain'
            return { target, preset }
        },
        parseInput: parseNone,
        run({ args }) {
            const db = deps.getDatabase()
            if (!db) {
                return
            }
            const preset = ensureCurrentPreset(db)
            const blocks = readBlocks(preset.settings, args.target)
            blocks.push(
                args.preset === 'slot'
                    ? { role: 'user', content: '{{slot}}' }
                    : { role: 'system', content: '' },
            )
            writeBlocks(preset.settings, args.target, blocks)
        },
    })

    registry.register<{ target: HypaPromptTarget, index: number }, null>({
        name: A.removePromptBlock,
        parseArgs(raw) {
            if (!isRecord(raw)) {
                throw new ActionInputError('인자가 올바르지 않다')
            }
            return { target: parseTarget(raw.target), index: parseIndex(raw.index) }
        },
        parseInput: parseNone,
        run({ args }) {
            const db = deps.getDatabase()
            if (!db) {
                return
            }
            const preset = ensureCurrentPreset(db)
            const blocks = readBlocks(preset.settings, args.target)
            if (args.index >= blocks.length) {
                return
            }
            blocks.splice(args.index, 1)
            writeBlocks(preset.settings, args.target, blocks)
        },
    })

    registry.register<{ target: HypaPromptTarget, index: number, dir: -1 | 1 }, null>({
        name: A.movePromptBlock,
        parseArgs(raw) {
            if (!isRecord(raw) || (raw.dir !== -1 && raw.dir !== 1)) {
                throw new ActionInputError('이동 인자가 올바르지 않다')
            }
            return { target: parseTarget(raw.target), index: parseIndex(raw.index), dir: raw.dir }
        },
        parseInput: parseNone,
        run({ args }) {
            const db = deps.getDatabase()
            if (!db) {
                return
            }
            const preset = ensureCurrentPreset(db)
            const blocks = readBlocks(preset.settings, args.target)
            const nextIdx = args.index + args.dir
            if (args.index < 0 || args.index >= blocks.length || nextIdx < 0 || nextIdx >= blocks.length) {
                return
            }
            const temp = blocks[args.index]
            blocks[args.index] = blocks[nextIdx]
            blocks[nextIdx] = temp
            writeBlocks(preset.settings, args.target, blocks)
        },
    })

    registry.register<{ target: HypaPromptTarget, index: number }, string>({
        name: A.setPromptBlockRole,
        parseArgs(raw) {
            if (!isRecord(raw)) {
                throw new ActionInputError('인자가 올바르지 않다')
            }
            return { target: parseTarget(raw.target), index: parseIndex(raw.index) }
        },
        parseInput: parseText,
        run({ args, input }) {
            if (!(VALID_ROLES as readonly string[]).includes(input)) {
                throw new ActionInputError('역할이 올바르지 않다')
            }
            const db = deps.getDatabase()
            if (!db) {
                return
            }
            const preset = ensureCurrentPreset(db)
            const blocks = readBlocks(preset.settings, args.target)
            if (!blocks[args.index]) {
                return
            }
            blocks[args.index].role = input as HypaPromptRole
            writeBlocks(preset.settings, args.target, blocks)
        },
    })

    registry.register<{ target: HypaPromptTarget, index: number }, string>({
        name: A.setPromptBlockContent,
        parseArgs(raw) {
            if (!isRecord(raw)) {
                throw new ActionInputError('인자가 올바르지 않다')
            }
            return { target: parseTarget(raw.target), index: parseIndex(raw.index) }
        },
        parseInput: parseText,
        run({ args, input }) {
            const db = deps.getDatabase()
            if (!db) {
                return
            }
            const preset = ensureCurrentPreset(db)
            const blocks = readBlocks(preset.settings, args.target)
            if (!blocks[args.index]) {
                return
            }
            blocks[args.index].content = input
            writeBlocks(preset.settings, args.target, blocks)
        },
    })

    registry.register<{ target: HypaPromptTarget, index: number }, null>({
        name: A.togglePromptBlockOpen,
        parseArgs(raw) {
            if (!isRecord(raw)) {
                throw new ActionInputError('인자가 올바르지 않다')
            }
            return { target: parseTarget(raw.target), index: parseIndex(raw.index) }
        },
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session, args }) {
            const st = longTermMemoryLocalState(session.local)
            const next = new Set(st.closedBlocks.get())
            const key = blockOpenKey(args.target, args.index)
            if (next.has(key)) {
                next.delete(key)
            } else {
                next.add(key)
            }
            st.closedBlocks.set(next)
        },
    })

    registry.register<{ target: HypaPromptTarget }, null>({
        name: A.resetPromptBlocks,
        parseArgs(raw) {
            if (!isRecord(raw)) {
                throw new ActionInputError('인자가 올바르지 않다')
            }
            return { target: parseTarget(raw.target) }
        },
        parseInput: parseNone,
        async run({ session, args }) {
            const db = deps.getDatabase()
            if (!db) {
                return
            }
            const label = args.target === 'resummary' ? '재요약 프롬프트' : '요약 프롬프트'
            const ok = await session.dialog.alertConfirm(`${label}를 기본 블록 구성으로 초기화하시겠습니까?`)
            if (!ok) {
                return
            }
            const preset = ensureCurrentPreset(db)
            writeBlocks(preset.settings, args.target, defaultHypaPromptBlocks(args.target))
        },
    })
}
