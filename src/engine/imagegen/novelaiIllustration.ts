// NovelAI V5 / V4.5 삽화 전용 생성 엔진.
// 멀티캐릭터 좌표, 1MP 자유 크기 클램핑, V5 Full 고속 생성, V5 참고 사진 자동 매칭, ZIP 해제 및 WebP 압축을 처리한다.
import * as fflate from 'fflate'
import type {
    IllustrationReferenceImage,
    IllustrationReferenceSet,
    IllustrationSettings,
    MessageIllustrationPrompt,
} from '../../domain/illustration'
import { NAI_DEFAULTS, type UnifiedModel } from '../../domain/unifiedModel'
import type { HttpClient } from '../../ports/http'
import type { ImageProcessor } from '../../ports/image'
import type { RandomSource } from '../../ports/random'
import { BrowserBuffer } from '../../shared/browserBuffer'
import { randomInt } from './randomInt'
import { applyV5ReferencesToParams, selectV5ReferenceSets } from './v5References'

export const QUOTA_MAX_PIXELS = 1048576 // 1024 * 1024
const QUOTA_MIN_AREA = 943718
const QUOTA_STEP = 64
const QUOTA_MIN_SIDE = 64
const QUOTA_MAX_SIDE = 2048

export function clampQuotaSize(reqW: number, reqH: number): { width: number, height: number } | null {
    const rw = Number(reqW)
    const rh = Number(reqH)
    if (!Number.isFinite(rw) || !Number.isFinite(rh) || rw <= 0 || rh <= 0) {
        return null
    }
    if (rw * rh <= QUOTA_MAX_PIXELS && rw <= QUOTA_MAX_SIDE && rh <= QUOTA_MAX_SIDE) {
        const sw = Math.max(QUOTA_MIN_SIDE, Math.min(QUOTA_MAX_SIDE, Math.round(rw / QUOTA_STEP) * QUOTA_STEP))
        const sh = Math.max(QUOTA_MIN_SIDE, Math.min(QUOTA_MAX_SIDE, Math.round(rh / QUOTA_STEP) * QUOTA_STEP))
        if (sw * sh <= QUOTA_MAX_PIXELS) {
            return { width: sw, height: sh }
        }
    }
    const target = rw / rh
    let bestW = 1024
    let bestH = 1024
    let bestErr = Number.POSITIVE_INFINITY
    let bestArea = -1
    for (let w = 256; w <= QUOTA_MAX_SIDE; w += QUOTA_STEP) {
        for (let h = 256; h <= QUOTA_MAX_SIDE; h += QUOTA_STEP) {
            const area = w * h
            if (area <= QUOTA_MAX_PIXELS && area >= QUOTA_MIN_AREA) {
                const err = Math.abs(Math.log((w / h) / target))
                if (err < bestErr - 1e-9 || (Math.abs(err - bestErr) <= 1e-9 && area > bestArea)) {
                    bestW = w
                    bestH = h
                    bestErr = err
                    bestArea = area
                }
            }
        }
    }
    return { width: bestW, height: bestH }
}

export function resolveIllustrationDimensions(
    model: Pick<UnifiedModel, 'naiWidth' | 'naiHeight' | 'naiForceSize' | 'naiAllowPaid'>,
    settings: Pick<IllustrationSettings, 'sizeMode'>,
    prompt: Pick<MessageIllustrationPrompt, 'orientation' | 'width' | 'height'>,
): { width: number, height: number } {
    const baseW = model.naiWidth ?? NAI_DEFAULTS.naiWidth
    const baseH = model.naiHeight ?? NAI_DEFAULTS.naiHeight
    const allowPaid = model.naiAllowPaid === true

    const finalize = (w: number, h: number): { width: number, height: number } => {
        if (allowPaid) {
            const sw = Math.max(64, Math.min(4096, Math.round(w / 64) * 64))
            const sh = Math.max(64, Math.min(4096, Math.round(h / 64) * 64))
            return { width: sw, height: sh }
        }
        return clampQuotaSize(w, h) ?? { width: 1024, height: 1024 }
    }

    if (model.naiForceSize || settings.sizeMode === 'fixed') {
        return finalize(baseW, baseH)
    }
    if (settings.sizeMode === 'free' && prompt.width && prompt.height) {
        return finalize(prompt.width, prompt.height)
    }
    if (prompt.orientation === 'portrait') {
        return { width: 832, height: 1216 }
    }
    if (prompt.orientation === 'landscape') {
        return { width: 1216, height: 832 }
    }
    if (settings.sizeMode === 'two') {
        return baseH >= baseW ? { width: 832, height: 1216 } : { width: 1216, height: 832 }
    }
    return { width: 1024, height: 1024 }
}

function splitTextDirective(value: string): { tags: string, text: string } {
    const source = String(value ?? '').trim()
    const match = /(?:^|,\s*|\n\s*)Text\s*:/i.exec(source)
    if (!match) {
        return { tags: source, text: '' }
    }
    const prefix = match[0].match(/Text\s*:/i)?.[0] ?? 'Text:'
    const start = match.index + match[0].lastIndexOf(prefix)
    return {
        tags: source.slice(0, match.index).replace(/[,\s]+$/g, ''),
        text: source.slice(start).trim(),
    }
}

function foldMediumNegative(positive: string, negative: string, weight: number): string {
    const neg = String(negative ?? '').trim()
    if (!neg) return String(positive ?? '').trim()
    const { tags, text } = splitTextDirective(positive)
    return [tags, `-${weight}::${neg}::`, text].filter(Boolean).join(', ')
}

function normalizeCenter(center: { x: number, y: number } | undefined, isV5: boolean): { x: number, y: number } {
    const x = Number.isFinite(center?.x) ? Math.max(0, Math.min(1, center!.x)) : 0.5
    const y = Number.isFinite(center?.y) ? Math.max(0, Math.min(1, center!.y)) : 0.5
    if (isV5) {
        return { x, y }
    }
    const snap = (v: number) => Math.min(4, Math.floor(v * 5)) * 0.2 + 0.1
    return { x: Number(snap(x).toFixed(4)), y: Number(snap(y).toFixed(4)) }
}

export interface BuildNovelAiBodyInput {
    model: UnifiedModel
    settings: IllustrationSettings
    basePrompt: string
    globalUc: string
    prompt: MessageIllustrationPrompt
    seed: number
    loadReferenceBase64?: (set: IllustrationReferenceSet, image: IllustrationReferenceImage) => Promise<string | null>
}

export interface BuiltNovelAiRequest {
    body: Record<string, unknown>
    width: number
    height: number
    effectiveModel: string
    seed: number
    appliedReferences: number
    finalBasePrompt: string
    finalGlobalUc: string
    finalCharacters: { name?: string, prompt: string, uc: string, center?: { x: number, y: number } }[]
}

export async function buildNovelAiIllustrationBody(input: BuildNovelAiBodyInput): Promise<BuiltNovelAiRequest> {
    const { model, settings, prompt } = input
    const baseModel = (model.model || NAI_DEFAULTS.model).trim()
    const isV5 = baseModel.startsWith('nai-diffusion-5-')
    const medium = baseModel === 'nai-diffusion-5-full' && model.naiMedium === true
    const effectiveModel = medium ? 'nai-diffusion-5-full-medium' : baseModel
    const mediumWeight = model.naiMediumNegativeWeight ?? NAI_DEFAULTS.naiMediumNegativeWeight
    const { width, height } = resolveIllustrationDimensions(model, settings, prompt)

    const rawSampler = model.naiSampler ?? NAI_DEFAULTS.naiSampler
    const sampler = medium
        ? 'k_euler_ancestral'
        : (isV5 && rawSampler === 'ddim_v3' ? 'k_euler_ancestral' : rawSampler)
    const steps = medium ? 14 : (model.naiSteps ?? NAI_DEFAULTS.naiSteps)
    const scale = model.naiScale ?? NAI_DEFAULTS.naiScale
    const cfgRescale = medium ? 0 : (model.naiRescale ?? NAI_DEFAULTS.naiRescale)

    const finalBasePos = medium ? foldMediumNegative(input.basePrompt, input.globalUc, mediumWeight) : input.basePrompt
    const finalBaseNeg = medium ? '' : input.globalUc

    const rawChars = prompt.characters ?? []
    const hasAllCoords = rawChars.length > 0 && rawChars.every((c) => c.center !== undefined)
    const useCoords = settings.positionMode === 'risu' && hasAllCoords

    const charPromptEntries = rawChars.map((c) => ({
        char_caption: medium ? foldMediumNegative(c.prompt, c.uc, mediumWeight) : c.prompt,
        centers: [normalizeCenter(c.center, isV5)],
    }))
    const charNegativeEntries = rawChars.map((c) => ({
        char_caption: medium ? '' : c.uc,
        centers: [normalizeCenter(c.center, isV5)],
    }))
    const characterPrompts = rawChars.map((c, idx) => (
        medium
            ? { prompt: charPromptEntries[idx].char_caption, center: charPromptEntries[idx].centers[0] }
            : { prompt: charPromptEntries[idx].char_caption, uc: charNegativeEntries[idx].char_caption, center: charPromptEntries[idx].centers[0] }
    ))

    // 카본 플러그인 V5/V4.5 요청 파라미터 스펙과 동일하게 구성한다.
    const parameters: Record<string, unknown> = {
        params_version: isV5 ? 4 : 3,
        width,
        height,
        seed: input.seed,
        n_samples: 1,
        sampler,
        steps,
        scale,
        cfg_rescale: cfgRescale,
        noise_schedule: 'karras',
        use_coords: useCoords,
        characterPrompts,
        v4_prompt: {
            caption: {
                base_caption: finalBasePos,
                char_captions: charPromptEntries,
            },
            use_coords: useCoords,
            use_order: true,
        },
        prefer_brownian: sampler === 'k_euler_ancestral',
        deliberate_euler_ancestral_bug: false,
        skip_cfg_above_sigma: null,
    }
    if (!medium) {
        parameters.negative_prompt = finalBaseNeg
        parameters.v4_negative_prompt = {
            caption: {
                base_caption: finalBaseNeg,
                char_captions: charNegativeEntries,
            },
        }
    }

    let appliedReferences = 0
    const loader = input.loadReferenceBase64
    if (isV5 && !medium && settings.referencesEnabled && model.naiAllowPaid === true && loader) {
        const promptTexts = [input.basePrompt, ...rawChars.map((c) => c.prompt)]
        const chosen = selectV5ReferenceSets(settings.referenceSets, promptTexts)
        if (chosen.length > 0) {
            const applied = await applyV5ReferencesToParams(parameters, chosen, loader)
            appliedReferences = applied.count
        }
    }

    const body: Record<string, unknown> = {
        input: finalBasePos,
        model: effectiveModel,
        action: 'generate',
        parameters,
        ...(isV5 ? { use_new_shared_trial: true } : {}),
    }

    const finalCharacters = rawChars.map((c, idx) => ({
        name: c.name,
        prompt: charPromptEntries[idx].char_caption,
        uc: charNegativeEntries[idx].char_caption,
        center: useCoords ? charPromptEntries[idx].centers[0] : undefined,
    }))

    return {
        body,
        width,
        height,
        effectiveModel,
        seed: input.seed,
        appliedReferences,
        finalBasePrompt: finalBasePos,
        finalGlobalUc: finalBaseNeg,
        finalCharacters,
    }
}

export async function extractFirstImageFromZip(zipBytes: Uint8Array): Promise<Uint8Array> {
    const unzipped = await new Promise<fflate.Unzipped>((resolve, reject) => {
        fflate.unzip(zipBytes, (err, data) => {
            if (err) reject(err)
            else resolve(data)
        })
    })
    const imageFile = Object.keys(unzipped).find((name) => /\.(png|jpg|jpeg|webp)$/i.test(name))
    if (!imageFile) {
        throw new Error('NovelAI 응답 ZIP에서 이미지를 찾지 못했습니다.')
    }
    return unzipped[imageFile]
}

export interface GenerateNovelAiIllustrationDeps {
    http: Pick<HttpClient, 'globalFetch'>
    image: Pick<ImageProcessor, 'encodeWebp'>
    random: RandomSource
    loadReferenceBase64?: (set: IllustrationReferenceSet, image: IllustrationReferenceImage) => Promise<string | null>
}

export interface GenerateNovelAiIllustrationResult {
    bytes: Uint8Array
    ext: 'webp' | 'png'
    width: number
    height: number
    seed: number
    model: string
    appliedReferences: number
    finalBasePrompt: string
    finalGlobalUc: string
    finalCharacters: { name?: string, prompt: string, uc: string, center?: { x: number, y: number } }[]
}

export async function generateNovelAiIllustration(
    deps: GenerateNovelAiIllustrationDeps,
    args: {
        url: string
        apiKey: string
        model: UnifiedModel
        settings: IllustrationSettings
        basePrompt: string
        globalUc: string
        prompt: MessageIllustrationPrompt
        seed?: number
    },
): Promise<GenerateNovelAiIllustrationResult> {
    if (!args.apiKey.trim()) {
        throw new Error('NovelAI API 키가 설정되지 않았습니다.')
    }
    const seed = args.seed ?? randomInt(deps.random, 0, 2 ** 32 - 1)
    const built = await buildNovelAiIllustrationBody({
        model: args.model,
        settings: args.settings,
        basePrompt: args.basePrompt,
        globalUc: args.globalUc,
        prompt: args.prompt,
        seed,
        loadReferenceBase64: deps.loadReferenceBase64,
    })

    const res = await deps.http.globalFetch(args.url, {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${args.apiKey.trim()}`,
            'Content-Type': 'application/json',
        },
        body: built.body,
        rawResponse: true,
    })

    if (!res.ok) {
        const errText = BrowserBuffer.from(res.data).toString('utf8').slice(0, 300)
        throw new Error(`NovelAI 생성 실패 (${res.status}): ${errText}`)
    }

    const rawPng = await extractFirstImageFromZip(res.data)
    const saveQuality = args.model.naiSaveQuality ?? NAI_DEFAULTS.naiSaveQuality
    if (saveQuality !== 'orig_png' && deps.image.encodeWebp) {
        const webp = await deps.image.encodeWebp(rawPng, saveQuality)
        return {
            bytes: webp,
            ext: 'webp',
            width: built.width,
            height: built.height,
            seed: built.seed,
            model: built.effectiveModel,
            appliedReferences: built.appliedReferences,
            finalBasePrompt: built.finalBasePrompt,
            finalGlobalUc: built.finalGlobalUc,
            finalCharacters: built.finalCharacters,
        }
    }

    return {
        bytes: rawPng,
        ext: 'png',
        width: built.width,
        height: built.height,
        seed: built.seed,
        model: built.effectiveModel,
        appliedReferences: built.appliedReferences,
        finalBasePrompt: built.finalBasePrompt,
        finalGlobalUc: built.finalGlobalUc,
        finalCharacters: built.finalCharacters,
    }
}
