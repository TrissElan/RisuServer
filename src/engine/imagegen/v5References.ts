// NovelAI V5 참고 사진(Precise Reference) 트리거 조건식 파서·선택기·버킷 크기·요청 주입기.
// 근거: heavy_plugin 네온 백엔드 references.mjs 와 동일한 NovelAI V5 API 스펙.
import type { IllustrationReferenceImage, IllustrationReferenceKind, IllustrationReferenceSet } from '../../domain/illustration'

export const REF_ANLAS_PER_IMAGE = 5
export const REF_MAX_IMAGES = 5
export const REF_MAX_SETS = 200
export const REF_STRENGTH_MAX = 5
export const REF_EXPORT_FORMAT = 'carbon-v5-references'
export const REF_EXPORT_SCHEMA = 1

const VALID_REF_KINDS: readonly IllustrationReferenceKind[] = ['character', 'style', 'outfit', 'combined']

type RefPart = 'character' | 'style' | 'outfit'

const REF_PRIORITY: readonly [IllustrationReferenceKind, boolean | null][] = [
    ['combined', true],
    ['combined', false],
    ['character', true],
    ['character', false],
    ['outfit', null],
    ['style', null],
]

export type TriggerNode =
    | { type: 'term', value: string }
    | { type: 'and', items: TriggerNode[] }
    | { type: 'or', items: TriggerNode[] }

function refParts(set: Pick<IllustrationReferenceSet, 'kind' | 'outfit'>): RefPart[] {
    if (set.kind === 'combined') {
        return set.outfit ? ['character', 'style', 'outfit'] : ['character', 'style']
    }
    if (set.kind === 'character') {
        return set.outfit ? ['character', 'outfit'] : ['character']
    }
    return [set.kind]
}

export function refBaseCaption(set: Pick<IllustrationReferenceSet, 'kind' | 'outfit'>): string {
    if (set.kind === 'combined') {
        return set.outfit ? 'character&style' : 'character&style_anyoutfit'
    }
    if (set.kind === 'character') {
        return set.outfit ? 'character_mainoutfit' : 'character'
    }
    if (set.kind === 'outfit') {
        return 'costume'
    }
    return 'style'
}

export function normalizeTagTerm(value: string): string {
    let s = String(value ?? '').trim()
    // NAI 가중치 표기 제거: 1.2::tag::, -0.5::tag::, {{{tag}}}, [[[tag]]]
    s = s.replace(/^[+-]?\d+(?:\.\d+)?::/, '').replace(/::$/, '')
    while ((s.startsWith('{') && s.endsWith('}')) || (s.startsWith('[') && s.endsWith(']'))) {
        s = s.slice(1, -1).trim()
    }
    return s.toLowerCase().replaceAll('_', ' ').replace(/\s+/g, ' ').trim()
}

export function extractPromptTagSet(promptTexts: readonly string[]): Set<string> {
    const tags = new Set<string>()
    for (const raw of promptTexts) {
        if (!raw) continue
        // 가중치 블록 안팎의 쉼표로 분리
        const stripped = raw.replace(/[+-]?\d+(?:\.\d+)?::/g, '').replaceAll('::', '')
        for (const piece of stripped.split(/[,\n]/)) {
            const norm = normalizeTagTerm(piece)
            if (norm) {
                tags.add(norm)
            }
        }
    }
    return tags
}

// 트리거 문법:
//   expr := termOrGroup ('|' termOrGroup)*
//   termOrGroup := factor ('&' factor)*
//   factor := '{' expr '}' | literal
export function parseReferenceTrigger(raw: string): TriggerNode {
    const src = String(raw ?? '').trim()
    if (!src) {
        throw new Error('트리거 조건식이 비어 있습니다.')
    }
    let pos = 0

    const skipWs = () => {
        while (pos < src.length && /\s/.test(src[pos])) pos++
    }

    const parseOr = (): TriggerNode => {
        const items: TriggerNode[] = [parseAnd()]
        for (;;) {
            skipWs()
            if (src[pos] === '|') {
                pos++
                items.push(parseAnd())
            } else {
                break
            }
        }
        return items.length === 1 ? items[0] : { type: 'or', items }
    }

    const parseAnd = (): TriggerNode => {
        const items: TriggerNode[] = [parseFactor()]
        for (;;) {
            skipWs()
            if (src[pos] === '&') {
                pos++
                items.push(parseFactor())
            } else {
                break
            }
        }
        return items.length === 1 ? items[0] : { type: 'and', items }
    }

    const parseFactor = (): TriggerNode => {
        skipWs()
        if (pos >= src.length) {
            throw new Error('트리거 조건식이 중간에 끝났습니다.')
        }
        if (src[pos] === '{') {
            pos++
            const inner = parseOr()
            skipWs()
            if (src[pos] !== '}') {
                throw new Error('닫는 중괄호 "}"가 없습니다.')
            }
            pos++
            return inner
        }
        const start = pos
        while (pos < src.length && src[pos] !== '&' && src[pos] !== '|' && src[pos] !== '{' && src[pos] !== '}') {
            pos++
        }
        const term = normalizeTagTerm(src.slice(start, pos))
        if (!term) {
            throw new Error('비어 있는 태그가 있습니다.')
        }
        return { type: 'term', value: term }
    }

    const root = parseOr()
    skipWs()
    if (pos < src.length) {
        throw new Error(`예상하지 못한 문자 "${src[pos]}"`)
    }
    return root
}

export function evaluateReferenceTrigger(node: TriggerNode, tags: ReadonlySet<string>): boolean {
    if (node.type === 'term') {
        return tags.has(node.value)
    }
    if (node.type === 'and') {
        return node.items.every((child) => evaluateReferenceTrigger(child, tags))
    }
    return node.items.some((child) => evaluateReferenceTrigger(child, tags))
}

export function selectV5ReferenceSets(
    sets: readonly IllustrationReferenceSet[],
    promptTexts: readonly string[],
): IllustrationReferenceSet[] {
    const active = sets.filter((s) => s.enabled && s.images.length > 0 && s.trigger.trim() !== '')
    if (active.length === 0) {
        return []
    }
    const tags = extractPromptTagSet(promptTexts)
    const used = new Set<RefPart>()
    const chosen: IllustrationReferenceSet[] = []

    for (const [kind, withOutfit] of REF_PRIORITY) {
        for (const set of active) {
            if (set.kind !== kind) continue
            if (withOutfit !== null && Boolean(set.outfit) !== withOutfit) continue
            const parts = refParts(set)
            if (parts.some((p) => used.has(p))) continue
            let tree: TriggerNode
            try {
                tree = parseReferenceTrigger(set.trigger)
            } catch {
                continue
            }
            if (!evaluateReferenceTrigger(tree, tags)) continue
            chosen.push(set)
            for (const p of parts) used.add(p)
        }
    }
    return chosen
}

// V5 참고 사진 권장 버킷 크기(~1MP, 64px 배수) 계산
export function referenceBucketFor(width: number, height: number): { width: number, height: number } {
    const w0 = Math.max(1, Number(width) || 1024)
    const h0 = Math.max(1, Number(height) || 1024)
    const target = Math.log(w0 / h0)
    let bestW = 1024
    let bestH = 1024
    let bestErr = Number.POSITIVE_INFINITY
    for (let h = 4096; h >= 1024; h -= 64) {
        const w = Math.floor(1048576 / (h * 64)) * 64
        if (w < 256) continue
        const candidates: [number, number][] = w === h ? [[w, h]] : [[w, h], [h, w]]
        for (const [cw, ch] of candidates) {
            const err = Math.abs(Math.log(cw / ch) - target)
            if (err < bestErr - 1e-9) {
                bestErr = err
                bestW = cw
                bestH = ch
            }
        }
    }
    return { width: bestW, height: bestH }
}

export async function applyV5ReferencesToParams(
    params: Record<string, unknown>,
    chosen: readonly IllustrationReferenceSet[],
    loadImageBase64: (set: IllustrationReferenceSet, image: IllustrationReferenceImage) => Promise<string | null>,
): Promise<{ count: number, anlas: number }> {
    const images: string[] = []
    const descriptions: unknown[] = []
    const strengths: number[] = []

    for (const set of chosen) {
        for (const image of set.images) {
            const base64 = await loadImageBase64(set, image)
            if (!base64) {
                throw new Error(`참고 사진을 읽지 못했습니다: ${set.title || set.id}`)
            }
            images.push(base64)
            descriptions.push({
                caption: { base_caption: refBaseCaption(set), char_captions: [] },
                legacy_uc: false,
            })
            const s = Number.isFinite(image.strength) ? Math.max(0, Math.min(REF_STRENGTH_MAX, image.strength)) : 1
            strengths.push(s)
        }
    }

    if (images.length === 0) {
        return { count: 0, anlas: 0 }
    }

    params.director_reference_images = images
    params.director_reference_descriptions = descriptions
    params.director_reference_information_extracted = images.map(() => 1)
    params.director_reference_strength_values = strengths
    params.director_reference_secondary_strength_values = images.map(() => 0)
    delete params.reference_image_multiple
    delete params.reference_information_extracted_multiple
    delete params.reference_strength_multiple

    return { count: images.length, anlas: images.length * REF_ANLAS_PER_IMAGE }
}

export interface V5ReferenceTestResult {
    recognizedTags: string[]
    matchedSets: IllustrationReferenceSet[]
    totalImages: number
    estimatedAnlas: number
    invalidTriggers: { setId: string, title: string, error: string }[]
}

// 테스트 프롬프트로 어떤 참고 사진 세트가 매칭되고 Anlas가 얼마나 드는지 검사한다.
export function testV5ReferenceMatch(
    sets: readonly IllustrationReferenceSet[],
    promptText: string,
): V5ReferenceTestResult {
    const tags = extractPromptTagSet([promptText])
    const invalidTriggers: { setId: string, title: string, error: string }[] = []
    for (const set of sets) {
        if (!set.trigger.trim()) continue
        try {
            parseReferenceTrigger(set.trigger)
        } catch (err) {
            invalidTriggers.push({
                setId: set.id,
                title: set.title || set.id,
                error: err instanceof Error ? err.message : String(err),
            })
        }
    }
    const matchedSets = selectV5ReferenceSets(sets, [promptText])
    const totalImages = matchedSets.reduce((acc, s) => acc + s.images.length, 0)
    return {
        recognizedTags: [...tags],
        matchedSets,
        totalImages,
        estimatedAnlas: totalImages * REF_ANLAS_PER_IMAGE,
        invalidTriggers,
    }
}

export interface V5ReferencesExportSet {
    id: string
    kind: IllustrationReferenceKind
    title: string
    trigger: string
    outfit: boolean
    enabled: boolean
    images: {
        id: string
        strength: number
        width: number
        height: number
        data: string
    }[]
}

export interface V5ReferencesExportPayload {
    format: typeof REF_EXPORT_FORMAT
    schema: typeof REF_EXPORT_SCHEMA
    enabled: boolean
    allowAnlas: boolean
    sets: V5ReferencesExportSet[]
    exportedAt: string
}

// 카본/네온 플러그인과 호환되는 carbon-v5-references JSON 문자열을 만든다.
export async function exportV5ReferencesJson(
    sets: readonly IllustrationReferenceSet[],
    options: { enabled: boolean, allowAnlas: boolean, exportedAt: string },
    loadImageBase64: (set: IllustrationReferenceSet, image: IllustrationReferenceImage) => Promise<string | null>,
): Promise<string> {
    const exportedSets: V5ReferencesExportSet[] = []
    for (const set of sets) {
        const images: V5ReferencesExportSet['images'] = []
        for (const image of set.images) {
            const base64 = await loadImageBase64(set, image)
            if (!base64) continue
            images.push({
                id: image.id,
                strength: image.strength,
                width: image.width,
                height: image.height,
                data: base64,
            })
        }
        exportedSets.push({
            id: set.id,
            kind: set.kind,
            title: set.title,
            trigger: set.trigger,
            outfit: set.outfit,
            enabled: set.enabled,
            images,
        })
    }
    const payload: V5ReferencesExportPayload = {
        format: REF_EXPORT_FORMAT,
        schema: REF_EXPORT_SCHEMA,
        enabled: options.enabled,
        allowAnlas: options.allowAnlas,
        sets: exportedSets,
        exportedAt: options.exportedAt,
    }
    return JSON.stringify(payload, null, 2)
}

export interface ParsedImportedReferenceSet {
    kind: IllustrationReferenceKind
    title: string
    trigger: string
    outfit: boolean
    enabled: boolean
    images: {
        strength: number
        width: number
        height: number
        base64: string
    }[]
}

export interface ParsedV5ReferencesImport {
    enabled?: boolean
    allowAnlas?: boolean
    sets: ParsedImportedReferenceSet[]
}

// 카본/네온 carbon-v5-references JSON 파일을 검증하고 파싱한다.
export function parseV5ReferencesImportJson(rawJson: string): ParsedV5ReferencesImport {
    let parsed: unknown
    try {
        parsed = JSON.parse(rawJson)
    } catch {
        throw new Error('참고 사진 JSON 파일 형식이 올바르지 않습니다.')
    }
    if (!parsed || typeof parsed !== 'object') {
        throw new Error('참고 사진 JSON 최상위 객체가 없습니다.')
    }
    const obj = parsed as Record<string, unknown>
    if (obj.format !== REF_EXPORT_FORMAT) {
        throw new Error(`지원하지 않는 참고 사진 파일 형식입니다(${String(obj.format ?? '없음')}).`)
    }
    if (obj.schema !== undefined && obj.schema !== REF_EXPORT_SCHEMA) {
        throw new Error(`지원하지 않는 참고 사진 스키마 버전입니다(${String(obj.schema)}).`)
    }
    if (!Array.isArray(obj.sets)) {
        throw new Error('참고 사진 세트 목록(sets)이 없습니다.')
    }
    if (obj.sets.length > REF_MAX_SETS) {
        throw new Error(`참고 사진 세트는 최대 ${REF_MAX_SETS}개까지만 가져올 수 있습니다.`)
    }

    const sets: ParsedImportedReferenceSet[] = []
    for (const rawSet of obj.sets) {
        if (!rawSet || typeof rawSet !== 'object') continue
        const rec = rawSet as Record<string, unknown>
        const kind = VALID_REF_KINDS.includes(rec.kind as IllustrationReferenceKind)
            ? rec.kind as IllustrationReferenceKind
            : 'character'
        const title = String(rec.title ?? '').trim() || '가져온 세트'
        const trigger = String(rec.trigger ?? '').trim()
        const outfit = rec.outfit !== false
        const enabled = rec.enabled !== false
        const rawImages = Array.isArray(rec.images) ? rec.images.slice(0, REF_MAX_IMAGES) : []
        const images: ParsedImportedReferenceSet['images'] = []
        for (const rawImg of rawImages) {
            if (!rawImg || typeof rawImg !== 'object') continue
            const img = rawImg as Record<string, unknown>
            const rawData = typeof img.data === 'string' ? img.data.trim() : ''
            const cleaned = rawData.replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '').replace(/\s+/g, '')
            if (!cleaned) continue
            const rawStrength = Number(img.strength)
            const strength = Number.isFinite(rawStrength)
                ? Math.max(0, Math.min(REF_STRENGTH_MAX, rawStrength))
                : 1
            const width = Math.max(64, Math.round(Number(img.width) || 1024))
            const height = Math.max(64, Math.round(Number(img.height) || 1024))
            images.push({ strength, width, height, base64: cleaned })
        }
        sets.push({ kind, title, trigger, outfit, enabled, images })
    }

    return {
        ...(typeof obj.enabled === 'boolean' ? { enabled: obj.enabled } : {}),
        ...(typeof obj.allowAnlas === 'boolean' ? { allowAnlas: obj.allowAnlas } : {}),
        sets,
    }
}
