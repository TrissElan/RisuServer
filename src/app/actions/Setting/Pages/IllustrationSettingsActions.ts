// 설정 > 삽화 관리 화면 동작.
import type { Database } from '../../../../domain/database'
import {
    DEFAULT_ILLUSTRATION_EXTRA_NEGATIVE,
    DEFAULT_ILLUSTRATION_INSTRUCTION,
    defaultIllustrationStylePresets,
    normalizeIllustrationSettings,
    type IllustrationDisplayWidth,
    type IllustrationPlacement,
    type IllustrationPositionMode,
    type IllustrationReferenceKind,
    type IllustrationSeedMode,
    type IllustrationSettings,
    type IllustrationSizeMode,
} from '../../../../domain/illustration'
import { resolveUnifiedSlotModel } from '../../../../domain/unifiedModel'
import {
    REF_MAX_IMAGES,
    REF_MAX_SETS,
    REF_STRENGTH_MAX,
    exportV5ReferencesJson,
    parseV5ReferencesImportJson,
    referenceBucketFor,
} from '../../../../engine/imagegen/v5References'
import type { BlobStore } from '../../../../ports/blobStore'
import type { Clock } from '../../../../ports/clock'
import type { IdGenerator } from '../../../../ports/id'
import type { ImageProcessor } from '../../../../ports/image'
import { BrowserBuffer } from '../../../../shared/browserBuffer'
import type { ActionRegistry } from '../../../session/actions'
import { ActionInputError } from '../../../session/actions'
import type { LocalStateAccess } from '../../../session/localState'
import type { Session } from '../../../session/session'
import type { SettingEnv } from '../../../setting/env'
import { isRecord, parseBoolean, parseNone, parseText } from '../../core/args'

export const ILLUSTRATION_SETTINGS = 'lib/Setting/Pages/IllustrationSettings.svelte'

export const ILLUSTRATION_SETTINGS_ACTION = {
    selectTab: `${ILLUSTRATION_SETTINGS}#selectTab`,
    setSetting: `${ILLUSTRATION_SETTINGS}#setSetting`,
    resetInstruction: `${ILLUSTRATION_SETTINGS}#resetInstruction`,
    resetExtraNegative: `${ILLUSTRATION_SETTINGS}#resetExtraNegative`,
    addStylePreset: `${ILLUSTRATION_SETTINGS}#addStylePreset`,
    restoreDefaultStylePresets: `${ILLUSTRATION_SETTINGS}#restoreDefaultStylePresets`,
    setStylePresetField: `${ILLUSTRATION_SETTINGS}#setStylePresetField`,
    removeStylePreset: `${ILLUSTRATION_SETTINGS}#removeStylePreset`,
    addReferenceSet: `${ILLUSTRATION_SETTINGS}#addReferenceSet`,
    setReferenceSetField: `${ILLUSTRATION_SETTINGS}#setReferenceSetField`,
    removeReferenceSet: `${ILLUSTRATION_SETTINGS}#removeReferenceSet`,
    addReferenceImage: `${ILLUSTRATION_SETTINGS}#addReferenceImage`,
    setReferenceImageStrength: `${ILLUSTRATION_SETTINGS}#setReferenceImageStrength`,
    removeReferenceImage: `${ILLUSTRATION_SETTINGS}#removeReferenceImage`,
    setReferenceTestPrompt: `${ILLUSTRATION_SETTINGS}#setReferenceTestPrompt`,
    exportReferencesJson: `${ILLUSTRATION_SETTINGS}#exportReferencesJson`,
    importReferencesJson: `${ILLUSTRATION_SETTINGS}#importReferencesJson`,
    deleteGalleryItem: `${ILLUSTRATION_SETTINGS}#deleteGalleryItem`,
} as const

export type IllustrationSettingsTab = 'general' | 'presets' | 'references' | 'gallery'

const VALID_TABS: readonly IllustrationSettingsTab[] = ['general', 'presets', 'references', 'gallery']
const VALID_PLACEMENTS: readonly IllustrationPlacement[] = ['paragraph', 'top', 'bottom']
const VALID_WIDTHS: readonly IllustrationDisplayWidth[] = ['auto', 'narrow', 'medium', 'wide', 'large']
const VALID_SIZE_MODES: readonly IllustrationSizeMode[] = ['three', 'two', 'fixed', 'free']
const VALID_POSITION_MODES: readonly IllustrationPositionMode[] = ['risu', 'nai']
const VALID_SEED_MODES: readonly IllustrationSeedMode[] = ['random', 'response', 'chat']
const VALID_REF_KINDS: readonly IllustrationReferenceKind[] = ['character', 'style', 'outfit', 'combined']

export function illustrationSettingsLocalState(local: LocalStateAccess) {
    return {
        activeTab: local.store<IllustrationSettingsTab>(ILLUSTRATION_SETTINGS, 'activeTab', () => 'general'),
        referenceTestPrompt: local.store<string>(ILLUSTRATION_SETTINGS, 'referenceTestPrompt', () => ''),
    }
}

export interface IllustrationSettingsActionDeps {
    getDatabase: () => Database | undefined
    ids: Pick<IdGenerator, 'uuid'>
    clock?: Clock
    getEnv: (session: Session) => Pick<SettingEnv, 'pickFiles' | 'downloadFile'>
    blobStore: Pick<BlobStore, 'get' | 'set' | 'remove'>
    image: Pick<ImageProcessor, 'getSize' | 'prepareReferencePng' | 'reencodeImage'>
}

function ensureSettings(db: Database): IllustrationSettings {
    db.illustrationSettings = normalizeIllustrationSettings(db.illustrationSettings)
    return db.illustrationSettings
}

function parseIdArg(raw: unknown): { id: string } {
    if (!isRecord(raw) || typeof raw.id !== 'string' || !raw.id.trim()) {
        throw new ActionInputError('식별자가 올바르지 않다')
    }
    return { id: raw.id }
}

export function registerIllustrationSettingsActions(
    registry: ActionRegistry,
    deps: IllustrationSettingsActionDeps,
): void {
    registry.register<{ tab: IllustrationSettingsTab }, null>({
        name: ILLUSTRATION_SETTINGS_ACTION.selectTab,
        parseArgs(raw) {
            if (!isRecord(raw) || typeof raw.tab !== 'string' || !VALID_TABS.includes(raw.tab as IllustrationSettingsTab)) {
                throw new ActionInputError('탭 이름이 올바르지 않다')
            }
            return { tab: raw.tab as IllustrationSettingsTab }
        },
        parseInput: parseNone,
        touchesDatabase: false,
        run({ session, args }) {
            illustrationSettingsLocalState(session.local).activeTab.set(args.tab)
        },
    })

    registry.register<{ field: string }, unknown>({
        name: ILLUSTRATION_SETTINGS_ACTION.setSetting,
        parseArgs(raw) {
            if (!isRecord(raw) || typeof raw.field !== 'string') {
                throw new ActionInputError('설정 필드가 올바르지 않다')
            }
            return { field: raw.field }
        },
        parseInput: (raw) => raw,
        run({ args, input }) {
            const db = deps.getDatabase()
            if (!db) return
            const s = ensureSettings(db)
            switch (args.field) {
                case 'enabled':
                    s.enabled = parseBoolean(input)
                    break
                case 'autoGenerate':
                    s.autoGenerate = parseBoolean(input)
                    break
                case 'promptModelId':
                    s.promptModelId = parseText(input)
                    break
                case 'promptInstruction':
                    s.promptInstruction = parseText(input)
                    break
                case 'placement': {
                    const v = parseText(input)
                    if (VALID_PLACEMENTS.includes(v as IllustrationPlacement)) s.placement = v as IllustrationPlacement
                    break
                }
                case 'displayWidth': {
                    const v = parseText(input)
                    if (VALID_WIDTHS.includes(v as IllustrationDisplayWidth)) s.displayWidth = v as IllustrationDisplayWidth
                    break
                }
                case 'sizeMode': {
                    const v = parseText(input)
                    if (VALID_SIZE_MODES.includes(v as IllustrationSizeMode)) s.sizeMode = v as IllustrationSizeMode
                    break
                }
                case 'positionMode': {
                    const v = parseText(input)
                    if (VALID_POSITION_MODES.includes(v as IllustrationPositionMode)) s.positionMode = v as IllustrationPositionMode
                    break
                }
                case 'seedMode': {
                    const v = parseText(input)
                    if (VALID_SEED_MODES.includes(v as IllustrationSeedMode)) s.seedMode = v as IllustrationSeedMode
                    break
                }
                case 'chunkMemoryEnabled':
                    s.chunkMemoryEnabled = parseBoolean(input)
                    break
                case 'tagReplaceRules':
                    s.tagReplaceRules = parseText(input)
                    break
                case 'maxPerMessage': {
                    const n = Number(parseText(input))
                    if (Number.isFinite(n)) s.maxPerMessage = Math.max(1, Math.min(3, Math.round(n)))
                    break
                }
                case 'activeStylePresetId':
                    s.activeStylePresetId = parseText(input)
                    break
                case 'extraPositive':
                    s.extraPositive = parseText(input)
                    break
                case 'extraNegative':
                    s.extraNegative = parseText(input)
                    break
                case 'referencesEnabled':
                    s.referencesEnabled = parseBoolean(input)
                    break
            }
        },
    })

    registry.register<null, null>({
        name: ILLUSTRATION_SETTINGS_ACTION.resetInstruction,
        parseArgs: parseNone,
        parseInput: parseNone,
        run() {
            const db = deps.getDatabase()
            if (!db) return
            ensureSettings(db).promptInstruction = DEFAULT_ILLUSTRATION_INSTRUCTION
        },
    })

    registry.register<null, null>({
        name: ILLUSTRATION_SETTINGS_ACTION.resetExtraNegative,
        parseArgs: parseNone,
        parseInput: parseNone,
        run() {
            const db = deps.getDatabase()
            if (!db) return
            ensureSettings(db).extraNegative = DEFAULT_ILLUSTRATION_EXTRA_NEGATIVE
        },
    })

    registry.register<null, null>({
        name: ILLUSTRATION_SETTINGS_ACTION.addStylePreset,
        parseArgs: parseNone,
        parseInput: parseNone,
        run() {
            const db = deps.getDatabase()
            if (!db) return
            const s = ensureSettings(db)
            const id = deps.ids.uuid()
            s.stylePresets.push({
                id,
                name: `그림체 ${s.stylePresets.length + 1}`,
                positive: '',
                negative: '',
            })
            if (!s.activeStylePresetId) {
                s.activeStylePresetId = id
            }
        },
    })

    registry.register<null, null>({
        name: ILLUSTRATION_SETTINGS_ACTION.restoreDefaultStylePresets,
        parseArgs: parseNone,
        parseInput: parseNone,
        run() {
            const db = deps.getDatabase()
            if (!db) return
            const s = ensureSettings(db)
            const defaults = defaultIllustrationStylePresets()
            const existingIds = new Set(s.stylePresets.map((p) => p.id))
            for (const preset of defaults) {
                if (!existingIds.has(preset.id)) {
                    s.stylePresets.push(preset)
                }
            }
            if (!s.activeStylePresetId && s.stylePresets.length > 0) {
                s.activeStylePresetId = s.stylePresets[0].id
            }
        },
    })

    registry.register<{ id: string, field: 'name' | 'positive' | 'negative' }, string>({
        name: ILLUSTRATION_SETTINGS_ACTION.setStylePresetField,
        parseArgs(raw) {
            const base = parseIdArg(raw)
            const field = (raw as Record<string, unknown>).field
            if (field !== 'name' && field !== 'positive' && field !== 'negative') {
                throw new ActionInputError('프리셋 필드가 올바르지 않다')
            }
            return { ...base, field }
        },
        parseInput: parseText,
        run({ args, input }) {
            const db = deps.getDatabase()
            if (!db) return
            const preset = ensureSettings(db).stylePresets.find((p) => p.id === args.id)
            if (!preset) return
            preset[args.field] = input
        },
    })

    registry.register<{ id: string }, null>({
        name: ILLUSTRATION_SETTINGS_ACTION.removeStylePreset,
        parseArgs: parseIdArg,
        parseInput: parseNone,
        run({ args }) {
            const db = deps.getDatabase()
            if (!db) return
            const s = ensureSettings(db)
            s.stylePresets = s.stylePresets.filter((p) => p.id !== args.id)
            if (s.activeStylePresetId === args.id) {
                s.activeStylePresetId = ''
            }
        },
    })

    registry.register<null, null>({
        name: ILLUSTRATION_SETTINGS_ACTION.addReferenceSet,
        parseArgs: parseNone,
        parseInput: parseNone,
        run({ session }) {
            const db = deps.getDatabase()
            if (!db) return
            const s = ensureSettings(db)
            if (s.referenceSets.length >= REF_MAX_SETS) {
                session.dialog.alertError(`참고 사진 세트는 최대 ${REF_MAX_SETS}개까지 등록할 수 있습니다.`)
                return
            }
            s.referenceSets.push({
                id: deps.ids.uuid(),
                kind: 'character',
                title: `참고 세트 ${s.referenceSets.length + 1}`,
                trigger: '',
                outfit: false,
                enabled: true,
                images: [],
            })
        },
    })

    registry.register<{ id: string, field: 'title' | 'kind' | 'trigger' | 'outfit' | 'enabled' }, unknown>({
        name: ILLUSTRATION_SETTINGS_ACTION.setReferenceSetField,
        parseArgs(raw) {
            const base = parseIdArg(raw)
            const field = (raw as Record<string, unknown>).field
            if (field !== 'title' && field !== 'kind' && field !== 'trigger' && field !== 'outfit' && field !== 'enabled') {
                throw new ActionInputError('참고 세트 필드가 올바르지 않다')
            }
            return { ...base, field }
        },
        parseInput: (raw) => raw,
        run({ args, input }) {
            const db = deps.getDatabase()
            if (!db) return
            const set = ensureSettings(db).referenceSets.find((x) => x.id === args.id)
            if (!set) return
            if (args.field === 'title') set.title = parseText(input)
            else if (args.field === 'trigger') set.trigger = parseText(input)
            else if (args.field === 'outfit') set.outfit = parseBoolean(input)
            else if (args.field === 'enabled') set.enabled = parseBoolean(input)
            else if (args.field === 'kind') {
                const v = parseText(input)
                if (VALID_REF_KINDS.includes(v as IllustrationReferenceKind)) {
                    set.kind = v as IllustrationReferenceKind
                }
            }
        },
    })

    registry.register<{ id: string }, null>({
        name: ILLUSTRATION_SETTINGS_ACTION.removeReferenceSet,
        parseArgs: parseIdArg,
        parseInput: parseNone,
        async run({ args }) {
            const db = deps.getDatabase()
            if (!db) return
            const s = ensureSettings(db)
            const target = s.referenceSets.find((x) => x.id === args.id)
            s.referenceSets = s.referenceSets.filter((x) => x.id !== args.id)
            for (const img of target?.images ?? []) {
                if (img.assetId.startsWith('assets/illref_')) {
                    await deps.blobStore.remove(img.assetId).catch(() => {})
                }
            }
        },
    })

    registry.register<{ id: string }, null>({
        name: ILLUSTRATION_SETTINGS_ACTION.addReferenceImage,
        parseArgs: parseIdArg,
        parseInput: parseNone,
        async run({ session, args }) {
            const db = deps.getDatabase()
            if (!db) return
            const set = ensureSettings(db).referenceSets.find((x) => x.id === args.id)
            if (!set) return
            if (set.images.length >= REF_MAX_IMAGES) {
                session.dialog.alertError(`한 세트에는 최대 ${REF_MAX_IMAGES}장까지 등록할 수 있습니다.`)
                return
            }
            const picked = await deps.getEnv(session).pickFiles(['png', 'jpg', 'jpeg', 'webp'])
            const file = picked[0]
            if (!file) return
            try {
                const size = await deps.image.getSize(file.data)
                const bucket = referenceBucketFor(size.width, size.height)
                const pngBytes = deps.image.prepareReferencePng
                    ? await deps.image.prepareReferencePng(file.data, bucket.width, bucket.height)
                    : await deps.image.reencodeImage(file.data)
                const imgId = deps.ids.uuid()
                const assetId = `assets/illref_${imgId.replaceAll('-', '')}.png`
                await deps.blobStore.set(assetId, pngBytes)
                set.images.push({
                    id: imgId,
                    assetId,
                    strength: 1,
                    width: bucket.width,
                    height: bucket.height,
                })
            } catch (error) {
                session.dialog.alertError(`참고 사진 처리 실패: ${error instanceof Error ? error.message : String(error)}`)
            }
        },
    })

    registry.register<{ setId: string, imageId: string }, string>({
        name: ILLUSTRATION_SETTINGS_ACTION.setReferenceImageStrength,
        parseArgs(raw) {
            if (!isRecord(raw) || typeof raw.setId !== 'string' || typeof raw.imageId !== 'string') {
                throw new ActionInputError('참고 사진 인자가 올바르지 않다')
            }
            return { setId: raw.setId, imageId: raw.imageId }
        },
        parseInput: parseText,
        run({ args, input }) {
            const db = deps.getDatabase()
            if (!db) return
            const set = ensureSettings(db).referenceSets.find((x) => x.id === args.setId)
            const img = set?.images.find((x) => x.id === args.imageId)
            if (!img) return
            const n = Number(input)
            if (Number.isFinite(n)) {
                img.strength = Math.round(Math.max(0, Math.min(REF_STRENGTH_MAX, n)) * 100) / 100
            }
        },
    })

    registry.register<{ setId: string, imageId: string }, null>({
        name: ILLUSTRATION_SETTINGS_ACTION.removeReferenceImage,
        parseArgs(raw) {
            if (!isRecord(raw) || typeof raw.setId !== 'string' || typeof raw.imageId !== 'string') {
                throw new ActionInputError('참고 사진 인자가 올바르지 않다')
            }
            return { setId: raw.setId, imageId: raw.imageId }
        },
        parseInput: parseNone,
        async run({ args }) {
            const db = deps.getDatabase()
            if (!db) return
            const set = ensureSettings(db).referenceSets.find((x) => x.id === args.setId)
            if (!set) return
            const img = set.images.find((x) => x.id === args.imageId)
            set.images = set.images.filter((x) => x.id !== args.imageId)
            if (img?.assetId.startsWith('assets/illref_')) {
                await deps.blobStore.remove(img.assetId).catch(() => {})
            }
        },
    })

    registry.register<null, string>({
        name: ILLUSTRATION_SETTINGS_ACTION.setReferenceTestPrompt,
        parseArgs: parseNone,
        parseInput: parseText,
        touchesDatabase: false,
        run({ session, input }) {
            illustrationSettingsLocalState(session.local).referenceTestPrompt.set(input)
        },
    })

    registry.register<null, null>({
        name: ILLUSTRATION_SETTINGS_ACTION.exportReferencesJson,
        parseArgs: parseNone,
        parseInput: parseNone,
        touchesDatabase: false,
        async run({ session }) {
            const db = deps.getDatabase()
            if (!db) return
            const s = ensureSettings(db)
            const imageModel = resolveUnifiedSlotModel(db, 'image')
            const exportedAt = new Date(deps.clock ? deps.clock.now() : 0).toISOString()
            const jsonText = await exportV5ReferencesJson(
                s.referenceSets,
                {
                    enabled: s.referencesEnabled,
                    allowAnlas: imageModel?.naiAllowPaid === true,
                    exportedAt,
                },
                async (_set, image) => {
                    const raw = await deps.blobStore.get(image.assetId)
                    return raw ? BrowserBuffer.from(raw).toString('base64') : null
                },
            )
            await deps.getEnv(session).downloadFile({
                name: 'carbon-v5-references.json',
                data: new TextEncoder().encode(jsonText),
            })
        },
    })

    registry.register<null, null>({
        name: ILLUSTRATION_SETTINGS_ACTION.importReferencesJson,
        parseArgs: parseNone,
        parseInput: parseNone,
        async run({ session }) {
            const db = deps.getDatabase()
            if (!db) return
            const s = ensureSettings(db)
            const picked = await deps.getEnv(session).pickFiles(['json'])
            const file = picked[0]
            if (!file) return
            try {
                const text = new TextDecoder().decode(file.data)
                const parsed = parseV5ReferencesImportJson(text)
                if (s.referenceSets.length + parsed.sets.length > REF_MAX_SETS) {
                    session.dialog.alertError(`참고 사진 세트는 최대 ${REF_MAX_SETS}개까지만 등록할 수 있습니다.`)
                    return
                }
                let importedImages = 0
                for (const importedSet of parsed.sets) {
                    const images = []
                    for (const img of importedSet.images) {
                        const bytes = Uint8Array.from(BrowserBuffer.from(img.base64, 'base64'))
                        if (bytes.byteLength === 0) continue
                        const imgId = deps.ids.uuid()
                        const assetId = `assets/illref_${imgId.replaceAll('-', '')}.png`
                        await deps.blobStore.set(assetId, bytes)
                        images.push({
                            id: imgId,
                            assetId,
                            strength: img.strength,
                            width: img.width,
                            height: img.height,
                        })
                        importedImages++
                    }
                    s.referenceSets.push({
                        id: deps.ids.uuid(),
                        kind: importedSet.kind,
                        title: importedSet.title,
                        trigger: importedSet.trigger,
                        outfit: importedSet.outfit,
                        enabled: importedSet.enabled,
                        images,
                    })
                }
                await session.dialog.alertNormal(`참고 사진 세트 ${parsed.sets.length}개(이미지 ${importedImages}장)를 불러왔습니다.`)
            } catch (error) {
                session.dialog.alertError(`참고 사진 JSON 불러오기 실패: ${error instanceof Error ? error.message : String(error)}`)
            }
        },
    })

    registry.register<{ charIndex: number, chatPage: number, msgIndex: number, illustrationId: string }, null>({
        name: ILLUSTRATION_SETTINGS_ACTION.deleteGalleryItem,
        parseArgs(raw) {
            if (
                !isRecord(raw)
                || typeof raw.charIndex !== 'number'
                || typeof raw.chatPage !== 'number'
                || typeof raw.msgIndex !== 'number'
                || typeof raw.illustrationId !== 'string'
            ) {
                throw new ActionInputError('보관함 삭제 인자가 올바르지 않다')
            }
            return {
                charIndex: raw.charIndex,
                chatPage: raw.chatPage,
                msgIndex: raw.msgIndex,
                illustrationId: raw.illustrationId,
            }
        },
        parseInput: parseNone,
        async run({ args }) {
            const db = deps.getDatabase()
            if (!db) return
            const msg = db.characters?.[args.charIndex]?.chats?.[args.chatPage]?.message?.[args.msgIndex]
            if (!msg?.illustrations) return
            const idx = msg.illustrations.findIndex((x) => x.id === args.illustrationId)
            if (idx < 0) return
            const [removed] = msg.illustrations.splice(idx, 1)
            if (msg.illustrations.length === 0) {
                delete msg.illustrations
            }
            const assetIds = new Set<string>()
            if (removed?.assetId) assetIds.add(removed.assetId)
            for (const v of removed?.variants ?? []) {
                if (v.assetId) assetIds.add(v.assetId)
            }
            for (const assetId of assetIds) {
                if (assetId.startsWith('assets/ill_')) {
                    await deps.blobStore.remove(assetId).catch(() => {})
                }
            }
        },
    })
}
