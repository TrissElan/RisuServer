// 서버 내장 삽화 생성·재생성·후보 전환·편집·삭제 서비스.
// 브라우저 연결이 끊겨도 서버에서 끝까지 실행되며, 완료/오류 시 DB를 저장하고 모든 세션에 알린다.
import type { Chat, OpenAIChat } from '../../domain/chat'
import type { character, groupChat } from '../../domain/character'
import type { Database } from '../../domain/database'
import {
    normalizeIllustrationSettings,
    type IllustrationReferenceImage,
    type IllustrationReferenceSet,
    type MessageIllustration,
    type MessageIllustrationPrompt,
    type MessageIllustrationVariant,
} from '../../domain/illustration'
import { extractThoughtsFromMessage } from '../../domain/thoughts'
import {
    findUnifiedModel,
    resolveUnifiedModelApiKey,
    resolveUnifiedModelUrl,
    resolveUnifiedSlotModel,
    type UnifiedModel,
} from '../../domain/unifiedModel'
import {
    buildIllustrationDirectorMessages,
    composeIllustrationPrompts,
    deriveIllustrationSeed,
    parseIllustrationDirectorOutput,
    splitMessageParagraphs,
} from '../../engine/imagegen/illustrationPrompt'
import { generateNovelAiIllustration } from '../../engine/imagegen/novelaiIllustration'
import type { BlobStore } from '../../ports/blobStore'
import type { Clock } from '../../ports/clock'
import type { HttpClient } from '../../ports/http'
import type { IdGenerator } from '../../ports/id'
import type { ImageProcessor } from '../../ports/image'
import type { Logger } from '../../ports/logger'
import type { RandomSource } from '../../ports/random'
import { BrowserBuffer } from '../../shared/browserBuffer'

const MAX_VARIANTS_PER_ILLUSTRATION = 20

export interface IllustrationServiceDeps {
    getDb: () => Database
    blobStore: Pick<BlobStore, 'get' | 'set' | 'remove'>
    http: Pick<HttpClient, 'globalFetch'>
    image: Pick<ImageProcessor, 'encodeWebp'>
    clock: Clock
    ids: Pick<IdGenerator, 'uuid'>
    random: RandomSource
    logger: Logger
    // 모델 관리에 등록된 임의의 Text 모델로 별도 AI 요청을 보낸다.
    requestTextWithModel: (model: UnifiedModel, messages: OpenAIChat[]) => Promise<string>
    // 현재 채팅의 활성 로어북·페르소나 맥락(선택)
    loadActiveLorebook?: () => Promise<string[]>
    getPersonaPrompt?: () => string
    notifyDatabaseChanged: () => void
    markDatabaseChanged: () => void
    alertError?: (message: string) => void
}

export interface IllustrationService {
    generateForMessage(
        charIndex: number,
        chatPage: number,
        messageIndex: number,
        options?: { auto?: boolean, targetParagraph?: number },
    ): Promise<void>
    regenerate(
        charIndex: number,
        chatPage: number,
        messageIndex: number,
        illustrationId: string,
        overridePrompt?: MessageIllustrationPrompt,
        afterParagraph?: number,
    ): Promise<void>
    redraft(
        charIndex: number,
        chatPage: number,
        messageIndex: number,
        illustrationId: string,
    ): Promise<void>
    selectVariant(
        charIndex: number,
        chatPage: number,
        messageIndex: number,
        illustrationId: string,
        delta: number,
    ): void
    deleteIllustration(charIndex: number, chatPage: number, messageIndex: number, illustrationId: string): Promise<void>
}

function buildCharacterProfile(db: Database, char: character | groupChat): string {
    if (char.type === 'group') {
        const parts: string[] = []
        for (const memberId of char.characters ?? []) {
            const member = db.characters?.find((c) => c.type !== 'group' && c.chaId === memberId) as character | undefined
            if (!member) continue
            const desc = [member.desc, member.personality, member.scenario].map((s) => (s ?? '').trim()).filter(Boolean).join('\n')
            if (desc) {
                parts.push(`[${member.name}]\n${desc.slice(0, 1000)}`)
            }
        }
        return parts.join('\n\n')
    }
    const sections: string[] = []
    if (char.desc?.trim()) sections.push(char.desc.trim())
    if (char.personality?.trim()) sections.push(`Personality: ${char.personality.trim()}`)
    if (char.scenario?.trim()) sections.push(`Scenario: ${char.scenario.trim()}`)
    return sections.join('\n\n')
}

function buildMemoryContext(chat: Chat): string {
    const hypaV3 = chat.hypaV3Data?.summaries ?? []
    if (hypaV3.length > 0) {
        const pickedIndices = new Set<number>()
        for (let i = 0; i < hypaV3.length; i++) {
            if (hypaV3[i].isImportant) pickedIndices.add(i)
        }
        for (let i = Math.max(0, hypaV3.length - 5); i < hypaV3.length; i++) {
            pickedIndices.add(i)
        }
        return [...pickedIndices]
            .sort((a, b) => a - b)
            .map((i) => hypaV3[i]?.text?.trim() ?? '')
            .filter(Boolean)
            .join('\n\n')
    }
    if (chat.supaMemoryData?.trim()) {
        return chat.supaMemoryData.trim()
    }
    const v2Chunks = chat.hypaV2Data?.mainChunks ?? []
    if (v2Chunks.length > 0) {
        return v2Chunks.slice(-5).map((c) => c.text.trim()).filter(Boolean).join('\n\n')
    }
    return ''
}

function collectPreviousIllustrations(chat: Chat, messageIndex: number): string[] {
    const result: string[] = []
    const start = Math.max(0, messageIndex - 6)
    for (let i = start; i < messageIndex; i++) {
        const ills = chat.message?.[i]?.illustrations ?? []
        for (const ill of ills) {
            if (ill.status === 'done' && ill.prompt.basePrompt.trim()) {
                result.push(ill.prompt.basePrompt.trim())
            }
        }
    }
    return result.slice(-3)
}

function variantFromItem(item: MessageIllustration): MessageIllustrationVariant {
    return {
        assetId: item.assetId,
        width: item.width,
        height: item.height,
        seed: item.seed,
        model: item.model,
        createdAt: item.createdAt,
        finalBasePrompt: item.finalBasePrompt,
        finalGlobalUc: item.finalGlobalUc,
        finalCharacters: item.finalCharacters,
    }
}

function applyVariantToItem(item: MessageIllustration, variant: MessageIllustrationVariant): void {
    item.assetId = variant.assetId
    item.width = variant.width
    item.height = variant.height
    item.seed = variant.seed
    item.model = variant.model
    item.createdAt = variant.createdAt
    item.finalBasePrompt = variant.finalBasePrompt
    item.finalGlobalUc = variant.finalGlobalUc
    item.finalCharacters = variant.finalCharacters
}

export function createIllustrationService(deps: IllustrationServiceDeps): IllustrationService {
    const loadReferenceBase64 = async (_set: IllustrationReferenceSet, image: IllustrationReferenceImage): Promise<string | null> => {
        if (!image.assetId) return null
        const raw = await deps.blobStore.get(image.assetId)
        if (!raw) return null
        return BrowserBuffer.from(raw).toString('base64')
    }

    const resolveModels = (db: Database, auto: boolean) => {
        const settings = normalizeIllustrationSettings(db.illustrationSettings)
        const promptModel = findUnifiedModel(db, settings.promptModelId, 'text')
        const imageModel = resolveUnifiedSlotModel(db, 'image')
        if (!promptModel) {
            const msg = '삽화 그림 설명을 만들 AI 모델이 지정되지 않았습니다. [설정 → 삽화 관리]에서 그림 설명 AI 모델을 선택해 주세요.'
            if (!auto) deps.alertError?.(msg)
            else deps.logger.warn('[삽화 자동 생성 건너뜀]', msg)
            return null
        }
        if (!imageModel) {
            const msg = '이미지 생성 모델(NovelAI)이 지정되지 않았습니다. [설정 → 모델 관리]에서 NovelAI 모델을 등록하고 전역 이미지 생성 모델로 지정해 주세요.'
            if (!auto) deps.alertError?.(msg)
            else deps.logger.warn('[삽화 자동 생성 건너뜀]', msg)
            return null
        }
        const apiKey = resolveUnifiedModelApiKey(db, imageModel).trim()
        if (!apiKey) {
            const msg = 'NovelAI API 키가 비어 있습니다. [설정 → 모델 관리]에서 API 키를 연결해 주세요.'
            if (!auto) deps.alertError?.(msg)
            else deps.logger.warn('[삽화 자동 생성 건너뜀]', msg)
            return null
        }
        return { settings, promptModel, imageModel, apiKey }
    }

    const getMessageTarget = (charIndex: number, chatPage: number, messageIndex: number) => {
        const db = deps.getDb()
        const char = db.characters?.[charIndex]
        const chat = char?.chats?.[chatPage]
        const msg = chat?.message?.[messageIndex]
        if (!char || !chat || !msg) return null
        return { db, char, chat, msg }
    }

    const hasScenePrompt = (prompt: MessageIllustrationPrompt): boolean =>
        prompt.basePrompt.trim().length > 0 || (prompt.characters ?? []).some((c) => c.prompt.trim().length > 0)

    const runNovelAiForItem = async (
        target: { db: Database, msg: { illustrations?: MessageIllustration[] } },
        item: MessageIllustration,
        imageModel: UnifiedModel,
        apiKey: string,
        overridePrompt?: MessageIllustrationPrompt,
        options?: { seed?: number, appendVariant?: boolean },
    ): Promise<void> => {
        const settings = normalizeIllustrationSettings(target.db.illustrationSettings)
        const prompt = overridePrompt ?? item.prompt
        if (!hasScenePrompt(prompt)) {
            throw new Error('장면 설명(프롬프트)이 비어 있어 이미지를 생성할 수 없습니다.')
        }
        const stylePresetId = prompt.stylePresetId !== undefined ? prompt.stylePresetId : settings.activeStylePresetId
        const stylePreset = settings.stylePresets.find((p) => p.id === stylePresetId)
        const composed = composeIllustrationPrompts(
            prompt,
            stylePreset,
            settings.extraPositive,
            settings.extraNegative,
            settings.tagReplaceRules,
        )
        const url = resolveUnifiedModelUrl(imageModel)

        const result = await generateNovelAiIllustration(
            {
                http: deps.http,
                image: deps.image,
                random: deps.random,
                loadReferenceBase64,
            },
            {
                url,
                apiKey,
                model: imageModel,
                settings,
                basePrompt: composed.basePrompt,
                globalUc: composed.globalUc,
                prompt: { ...prompt, characters: composed.characters },
                seed: options?.seed,
            },
        )

        const assetKey = `assets/ill_${deps.ids.uuid().replaceAll('-', '')}.${result.ext}`
        await deps.blobStore.set(assetKey, result.bytes)

        const newVariant: MessageIllustrationVariant = {
            assetId: assetKey,
            width: result.width,
            height: result.height,
            seed: result.seed,
            model: result.model,
            createdAt: deps.clock.now(),
            finalBasePrompt: result.finalBasePrompt,
            finalGlobalUc: result.finalGlobalUc,
            finalCharacters: result.finalCharacters,
        }

        const removedAssets: string[] = []
        if (options?.appendVariant) {
            const variants = Array.isArray(item.variants) && item.variants.length > 0
                ? [...item.variants]
                : (item.assetId ? [variantFromItem(item)] : [])
            variants.push(newVariant)
            while (variants.length > MAX_VARIANTS_PER_ILLUSTRATION) {
                const dropped = variants.shift()
                if (dropped?.assetId && dropped.assetId.startsWith('assets/ill_')) {
                    removedAssets.push(dropped.assetId)
                }
            }
            item.variants = variants
            item.selectedVariant = variants.length - 1
        } else {
            if (item.assetId && item.assetId !== assetKey && item.assetId.startsWith('assets/ill_')) {
                removedAssets.push(item.assetId)
            }
            item.variants = [newVariant]
            item.selectedVariant = 0
        }

        applyVariantToItem(item, newVariant)
        item.prompt = { ...prompt, stylePresetId }
        item.status = 'done'
        item.error = undefined

        const kept = new Set((item.variants ?? []).map((v) => v.assetId))
        for (const oldAssetId of removedAssets) {
            if (!kept.has(oldAssetId)) {
                await deps.blobStore.remove(oldAssetId).catch(() => {})
            }
        }
    }

    const collectDirectorContext = async (
        target: { db: Database, char: character | groupChat, chat: Chat, msg: { data: string } },
        messageIndex: number,
        settings: ReturnType<typeof normalizeIllustrationSettings>,
        targetParagraph: number | undefined,
        maxCount: number,
    ) => {
        const cleanText = extractThoughtsFromMessage(target.msg.data).stripped.trim()
        const recentContext: { role: 'user' | 'char', text: string }[] = []
        const startIdx = Math.max(0, messageIndex - 8)
        for (let i = startIdx; i < messageIndex; i++) {
            const prev = target.chat.message[i]
            if (!prev) continue
            const stripped = extractThoughtsFromMessage(prev.data).stripped.trim()
            if (stripped) {
                recentContext.push({ role: prev.role, text: stripped })
            }
        }
        const paragraphs = splitMessageParagraphs(cleanText)
        const clampedTarget = typeof targetParagraph === 'number'
            && Number.isInteger(targetParagraph)
            && targetParagraph >= 1
            ? (paragraphs.length > 0 ? Math.min(paragraphs.length, targetParagraph) : targetParagraph)
            : undefined
        const characterProfile = buildCharacterProfile(target.db, target.char)
        const personaContext = deps.getPersonaPrompt ? deps.getPersonaPrompt().trim() : ''
        const memoryContext = buildMemoryContext(target.chat)
        const visualMemory = settings.chunkMemoryEnabled ? target.chat.illustrationChunks : undefined
        const previousIllustrations = collectPreviousIllustrations(target.chat, messageIndex)
        let lorebookContext = ''
        if (deps.loadActiveLorebook) {
            try {
                const actives = await deps.loadActiveLorebook()
                lorebookContext = actives.map((s) => s.trim()).filter(Boolean).join('\n\n')
            } catch (error) {
                deps.logger.warn('[삽화 로어북 조회 건너뜀]', error)
            }
        }
        const directorMessages = buildIllustrationDirectorMessages({
            instruction: settings.promptInstruction,
            messageText: cleanText,
            recentContext,
            characterName: target.char.name,
            userName: target.db.username,
            characterProfile,
            lorebookContext,
            personaContext,
            memoryContext,
            visualMemory,
            previousIllustrations,
            targetParagraph: clampedTarget,
            maxCount,
            sizeMode: settings.sizeMode,
        })
        return { cleanText, paragraphs, targetParagraph: clampedTarget, directorMessages }
    }

    const service: IllustrationService = {
        async generateForMessage(charIndex, chatPage, messageIndex, options = {}) {
            const auto = options.auto === true
            const target = getMessageTarget(charIndex, chatPage, messageIndex)
            if (!target) return

            const resolved = resolveModels(target.db, auto)
            if (!resolved) return
            const { settings, promptModel, imageModel, apiKey } = resolved

            const preMax = options.targetParagraph !== undefined ? 1 : (auto ? settings.maxPerMessage : 1)
            const ctxData = await collectDirectorContext(target, messageIndex, settings, options.targetParagraph, preMax)
            if (!ctxData.cleanText) {
                if (!auto) deps.alertError?.('삽화를 생성할 메시지 내용이 비어 있습니다.')
                return
            }
            const { paragraphs, targetParagraph, directorMessages } = ctxData
            const maxCount = targetParagraph !== undefined ? 1 : (auto ? settings.maxPerMessage : 1)

            // 먼저 생성 중 플레이스홀더 1개를 띄워 사용자가 진행 상태를 바로 보게 한다.
            const placeholderId = deps.ids.uuid()
            const placeholder: MessageIllustration = {
                id: placeholderId,
                assetId: '',
                width: 1024,
                height: 1024,
                afterParagraph: targetParagraph ?? (paragraphs.length > 0 ? paragraphs.length : undefined),
                prompt: {
                    basePrompt: '',
                    globalUc: '',
                    characters: [],
                    orientation: 'square',
                    stylePresetId: settings.activeStylePresetId,
                },
                createdAt: deps.clock.now(),
                status: 'generating',
            }
            target.msg.illustrations ??= []
            target.msg.illustrations.push(placeholder)
            deps.notifyDatabaseChanged()

            let output
            let rawDirector = ''
            try {
                rawDirector = await deps.requestTextWithModel(promptModel, directorMessages)
                output = parseIllustrationDirectorOutput(rawDirector, maxCount, paragraphs.length)
            } catch (error) {
                const msg = error instanceof Error ? error.message : String(error)
                placeholder.status = 'error'
                placeholder.error = msg
                deps.notifyDatabaseChanged()
                deps.markDatabaseChanged()
                deps.logger.error('[삽화 그림 설명 생성 실패]', error, rawDirector ? `원본일부=${rawDirector.slice(0, 240)}` : '')
                if (!auto) deps.alertError?.(`그림 설명 생성 실패: ${msg}`)
                return
            }

            if (settings.chunkMemoryEnabled && Object.keys(output.memoryUpdates).length > 0) {
                target.chat.illustrationChunks = {
                    ...(target.chat.illustrationChunks ?? {}),
                    ...output.memoryUpdates,
                }
            }

            const specs = output.specs
            // 첫 번째 슬롯은 기존 플레이스홀더 재사용, 나머지는 새 항목 추가
            const items: MessageIllustration[] = []
            for (let i = 0; i < specs.length; i++) {
                const spec = specs[i]
                const chosenParagraph = targetParagraph ?? spec.afterParagraph
                if (i === 0) {
                    placeholder.afterParagraph = chosenParagraph
                    placeholder.prompt = { ...spec.prompt, stylePresetId: settings.activeStylePresetId }
                    items.push(placeholder)
                } else {
                    const extra: MessageIllustration = {
                        id: deps.ids.uuid(),
                        assetId: '',
                        width: 1024,
                        height: 1024,
                        afterParagraph: chosenParagraph,
                        prompt: { ...spec.prompt, stylePresetId: settings.activeStylePresetId },
                        createdAt: deps.clock.now(),
                        status: 'generating',
                    }
                    target.msg.illustrations.push(extra)
                    items.push(extra)
                }
            }
            deps.notifyDatabaseChanged()

            const scopeKey = target.chat.id || target.char.chaId || String(charIndex)
            for (let i = 0; i < items.length; i++) {
                const item = items[i]
                try {
                    const baseSeed = deriveIllustrationSeed(settings.seedMode, scopeKey, messageIndex, deps.random)
                    const seed = settings.seedMode === 'random' ? baseSeed : ((baseSeed + i) >>> 0)
                    await runNovelAiForItem(target, item, imageModel, apiKey, undefined, { seed })
                } catch (error) {
                    const msg = error instanceof Error ? error.message : String(error)
                    item.status = 'error'
                    item.error = msg
                    deps.logger.error('[삽화 NovelAI 생성 실패]', error)
                    if (!auto) deps.alertError?.(msg)
                }
                deps.notifyDatabaseChanged()
                deps.markDatabaseChanged()
            }
        },

        async regenerate(charIndex, chatPage, messageIndex, illustrationId, overridePrompt, afterParagraph) {
            const target = getMessageTarget(charIndex, chatPage, messageIndex)
            if (!target) return
            const itemIdx = target.msg.illustrations?.findIndex((x) => x.id === illustrationId) ?? -1
            if (itemIdx < 0 || !target.msg.illustrations) return
            const item = target.msg.illustrations[itemIdx]

            // 그림 설명 단계에서 실패해 장면 프롬프트가 비어 있는 카드에서 '다시 시도'를 누르면
            // 빈 프롬프트로 NovelAI를 부르지 않고 그림 설명 AI 단계부터 다시 실행한다.
            if (!overridePrompt && !hasScenePrompt(item.prompt)) {
                target.msg.illustrations.splice(itemIdx, 1)
                if (target.msg.illustrations.length === 0) {
                    delete target.msg.illustrations
                }
                deps.notifyDatabaseChanged()
                await service.generateForMessage(charIndex, chatPage, messageIndex, { auto: false })
                return
            }

            const imageModel = resolveUnifiedSlotModel(target.db, 'image')
            if (!imageModel) {
                deps.alertError?.('이미지 생성 모델(NovelAI)이 지정되지 않았습니다.')
                return
            }
            const apiKey = resolveUnifiedModelApiKey(target.db, imageModel).trim()
            if (!apiKey) {
                deps.alertError?.('NovelAI API 키가 비어 있습니다.')
                return
            }

            if (overridePrompt) {
                item.prompt = overridePrompt
            }
            if (afterParagraph !== undefined) {
                item.afterParagraph = afterParagraph > 0 ? afterParagraph : undefined
            }
            item.status = 'generating'
            item.error = undefined
            deps.notifyDatabaseChanged()

            try {
                await runNovelAiForItem(target, item, imageModel, apiKey, overridePrompt, { appendVariant: true })
            } catch (error) {
                const msg = error instanceof Error ? error.message : String(error)
                item.status = 'error'
                item.error = msg
                deps.logger.error('[삽화 재생성 실패]', error)
                deps.alertError?.(msg)
            }
            deps.notifyDatabaseChanged()
            deps.markDatabaseChanged()
        },

        async redraft(charIndex, chatPage, messageIndex, illustrationId) {
            const target = getMessageTarget(charIndex, chatPage, messageIndex)
            if (!target) return
            const item = target.msg.illustrations?.find((x) => x.id === illustrationId)
            if (!item) return

            const resolved = resolveModels(target.db, false)
            if (!resolved) return
            const { settings, promptModel, imageModel, apiKey } = resolved

            const hasMultiple = (target.msg.illustrations?.length ?? 0) > 1
            const focusParagraph = hasMultiple ? item.afterParagraph : undefined
            const ctxData = await collectDirectorContext(target, messageIndex, settings, focusParagraph, 1)
            if (!ctxData.cleanText) {
                deps.alertError?.('삽화를 생성할 메시지 내용이 비어 있습니다.')
                return
            }

            item.status = 'generating'
            item.error = undefined
            deps.notifyDatabaseChanged()

            let rawDirector = ''
            try {
                rawDirector = await deps.requestTextWithModel(promptModel, ctxData.directorMessages)
                const output = parseIllustrationDirectorOutput(rawDirector, 1, ctxData.paragraphs.length)
                if (settings.chunkMemoryEnabled && Object.keys(output.memoryUpdates).length > 0) {
                    target.chat.illustrationChunks = {
                        ...(target.chat.illustrationChunks ?? {}),
                        ...output.memoryUpdates,
                    }
                }
                const spec = output.specs[0]
                item.afterParagraph = focusParagraph ?? spec.afterParagraph ?? item.afterParagraph
                item.prompt = { ...spec.prompt, stylePresetId: settings.activeStylePresetId }
                deps.notifyDatabaseChanged()

                await runNovelAiForItem(target, item, imageModel, apiKey, undefined, { appendVariant: true })
            } catch (error) {
                const msg = error instanceof Error ? error.message : String(error)
                item.status = 'error'
                item.error = msg
                deps.logger.error('[삽화 설명 재작성 실패]', error, rawDirector ? `원본일부=${rawDirector.slice(0, 240)}` : '')
                deps.alertError?.(msg)
            }
            deps.notifyDatabaseChanged()
            deps.markDatabaseChanged()
        },

        selectVariant(charIndex, chatPage, messageIndex, illustrationId, delta) {
            const target = getMessageTarget(charIndex, chatPage, messageIndex)
            if (!target) return
            const item = target.msg.illustrations?.find((x) => x.id === illustrationId)
            if (!item || !Array.isArray(item.variants) || item.variants.length < 2) return
            const len = item.variants.length
            const cur = typeof item.selectedVariant === 'number' && item.selectedVariant >= 0 && item.selectedVariant < len
                ? item.selectedVariant
                : len - 1
            const step = Number.isInteger(delta) && delta !== 0 ? delta : 1
            const next = ((cur + step) % len + len) % len
            item.selectedVariant = next
            applyVariantToItem(item, item.variants[next])
            deps.notifyDatabaseChanged()
            deps.markDatabaseChanged()
        },

        async deleteIllustration(charIndex, chatPage, messageIndex, illustrationId) {
            const target = getMessageTarget(charIndex, chatPage, messageIndex)
            if (!target || !target.msg.illustrations) return
            const idx = target.msg.illustrations.findIndex((x) => x.id === illustrationId)
            if (idx < 0) return
            const [removed] = target.msg.illustrations.splice(idx, 1)
            if (target.msg.illustrations.length === 0) {
                delete target.msg.illustrations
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
            deps.notifyDatabaseChanged()
            deps.markDatabaseChanged()
        },
    }
    return service
}
