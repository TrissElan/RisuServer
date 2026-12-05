// 서버 내장 삽화 생성·재생성·편집·삭제 서비스.
// 브라우저 연결이 끊겨도 서버에서 끝까지 실행되며, 완료/오류 시 DB를 저장하고 모든 세션에 알린다.
import type { OpenAIChat } from '../../domain/chat'
import type { Database } from '../../domain/database'
import {
    normalizeIllustrationSettings,
    type IllustrationReferenceImage,
    type IllustrationReferenceSet,
    type MessageIllustration,
    type MessageIllustrationPrompt,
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
    parseIllustrationDirectorResponse,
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
    notifyDatabaseChanged: () => void
    markDatabaseChanged: () => void
    alertError?: (message: string) => void
}

export interface IllustrationService {
    generateForMessage(charIndex: number, chatPage: number, messageIndex: number, options?: { auto?: boolean }): Promise<void>
    regenerate(charIndex: number, chatPage: number, messageIndex: number, illustrationId: string, overridePrompt?: MessageIllustrationPrompt, afterParagraph?: number): Promise<void>
    deleteIllustration(charIndex: number, chatPage: number, messageIndex: number, illustrationId: string): Promise<void>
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

    const runNovelAiForItem = async (
        target: { db: Database, msg: { illustrations?: MessageIllustration[] } },
        item: MessageIllustration,
        imageModel: UnifiedModel,
        apiKey: string,
        overridePrompt?: MessageIllustrationPrompt,
    ): Promise<void> => {
        const settings = normalizeIllustrationSettings(target.db.illustrationSettings)
        const prompt = overridePrompt ?? item.prompt
        const stylePresetId = prompt.stylePresetId !== undefined ? prompt.stylePresetId : settings.activeStylePresetId
        const stylePreset = settings.stylePresets.find((p) => p.id === stylePresetId)
        const composed = composeIllustrationPrompts(prompt, stylePreset, settings.extraPositive, settings.extraNegative)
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
                prompt,
            },
        )

        const oldAssetId = item.assetId
        const assetKey = `assets/ill_${deps.ids.uuid().replaceAll('-', '')}.${result.ext}`
        await deps.blobStore.set(assetKey, result.bytes)

        item.assetId = assetKey
        item.width = result.width
        item.height = result.height
        item.seed = result.seed
        item.model = result.model
        item.prompt = { ...prompt, stylePresetId }
        item.createdAt = deps.clock.now()
        item.status = 'done'
        item.error = undefined

        if (oldAssetId && oldAssetId !== assetKey && oldAssetId.startsWith('assets/ill_')) {
            await deps.blobStore.remove(oldAssetId).catch(() => {})
        }
    }

    return {
        async generateForMessage(charIndex, chatPage, messageIndex, options = {}) {
            const auto = options.auto === true
            const target = getMessageTarget(charIndex, chatPage, messageIndex)
            if (!target) return

            const resolved = resolveModels(target.db, auto)
            if (!resolved) return
            const { settings, promptModel, imageModel, apiKey } = resolved

            const cleanText = extractThoughtsFromMessage(target.msg.data).stripped.trim()
            if (!cleanText) {
                if (!auto) deps.alertError?.('삽화를 생성할 메시지 내용이 비어 있습니다.')
                return
            }

            const recentContext: { role: 'user' | 'char', text: string }[] = []
            const startIdx = Math.max(0, messageIndex - 4)
            for (let i = startIdx; i < messageIndex; i++) {
                const prev = target.chat.message[i]
                if (!prev) continue
                const stripped = extractThoughtsFromMessage(prev.data).stripped.trim()
                if (stripped) {
                    recentContext.push({ role: prev.role, text: stripped })
                }
            }

            const paragraphs = splitMessageParagraphs(cleanText)
            const maxCount = auto ? settings.maxPerMessage : 1
            const directorMessages = buildIllustrationDirectorMessages({
                instruction: settings.promptInstruction,
                messageText: cleanText,
                recentContext,
                characterName: target.char.name,
                userName: target.db.username,
                maxCount,
                sizeMode: settings.sizeMode,
            })

            // 먼저 생성 중 플레이스홀더 1개를 띄워 사용자가 진행 상태를 바로 보게 한다.
            const placeholderId = deps.ids.uuid()
            const placeholder: MessageIllustration = {
                id: placeholderId,
                assetId: '',
                width: 1024,
                height: 1024,
                afterParagraph: paragraphs.length > 0 ? paragraphs.length : undefined,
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

            let specs
            try {
                const rawDirector = await deps.requestTextWithModel(promptModel, directorMessages)
                specs = parseIllustrationDirectorResponse(rawDirector, maxCount, paragraphs.length)
            } catch (error) {
                const msg = error instanceof Error ? error.message : String(error)
                placeholder.status = 'error'
                placeholder.error = msg
                deps.notifyDatabaseChanged()
                deps.markDatabaseChanged()
                deps.logger.error('[삽화 그림 설명 생성 실패]', error)
                if (!auto) deps.alertError?.(`그림 설명 생성 실패: ${msg}`)
                return
            }

            // 첫 번째 슬롯은 기존 플레이스홀더 재사용, 나머지는 새 항목 추가
            const items: MessageIllustration[] = []
            for (let i = 0; i < specs.length; i++) {
                const spec = specs[i]
                if (i === 0) {
                    placeholder.afterParagraph = spec.afterParagraph
                    placeholder.prompt = { ...spec.prompt, stylePresetId: settings.activeStylePresetId }
                    items.push(placeholder)
                } else {
                    const extra: MessageIllustration = {
                        id: deps.ids.uuid(),
                        assetId: '',
                        width: 1024,
                        height: 1024,
                        afterParagraph: spec.afterParagraph,
                        prompt: { ...spec.prompt, stylePresetId: settings.activeStylePresetId },
                        createdAt: deps.clock.now(),
                        status: 'generating',
                    }
                    target.msg.illustrations.push(extra)
                    items.push(extra)
                }
            }
            deps.notifyDatabaseChanged()

            for (const item of items) {
                try {
                    await runNovelAiForItem(target, item, imageModel, apiKey)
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
            const item = target.msg.illustrations?.find((x) => x.id === illustrationId)
            if (!item) return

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
                await runNovelAiForItem(target, item, imageModel, apiKey, overridePrompt)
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

        async deleteIllustration(charIndex, chatPage, messageIndex, illustrationId) {
            const target = getMessageTarget(charIndex, chatPage, messageIndex)
            if (!target || !target.msg.illustrations) return
            const idx = target.msg.illustrations.findIndex((x) => x.id === illustrationId)
            if (idx < 0) return
            const [removed] = target.msg.illustrations.splice(idx, 1)
            if (target.msg.illustrations.length === 0) {
                delete target.msg.illustrations
            }
            if (removed?.assetId && removed.assetId.startsWith('assets/ill_')) {
                await deps.blobStore.remove(removed.assetId).catch(() => {})
            }
            deps.notifyDatabaseChanged()
            deps.markDatabaseChanged()
        },
    }
}
