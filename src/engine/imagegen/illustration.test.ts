import * as fflate from 'fflate'
import { describe, expect, it, vi } from 'vitest'
import { defaultIllustrationSettings, type IllustrationReferenceSet } from '../../domain/illustration'
import { createEmptyUnifiedModel } from '../../domain/unifiedModel'
import {
    buildIllustrationDirectorMessages,
    composeIllustrationPrompts,
    parseIllustrationDirectorResponse,
    splitMessageParagraphs,
} from './illustrationPrompt'
import {
    buildNovelAiIllustrationBody,
    clampQuotaSize,
    generateNovelAiIllustration,
    resolveIllustrationDimensions,
} from './novelaiIllustration'
import {
    applyV5ReferencesToParams,
    evaluateReferenceTrigger,
    extractPromptTagSet,
    parseReferenceTrigger,
    referenceBucketFor,
    selectV5ReferenceSets,
} from './v5References'

describe('삽화 그림 설명 파싱 및 문단 분리', () => {
    it('빈 줄 기준으로 문단을 분리하고 번호를 붙여 지시 메시지를 만든다', () => {
        const text = '첫째 문단입니다.\n\n둘째 문단입니다.\n이어지는 줄.\n\n셋째 문단입니다.'
        expect(splitMessageParagraphs(text)).toEqual([
            '첫째 문단입니다.',
            '둘째 문단입니다.\n이어지는 줄.',
            '셋째 문단입니다.',
        ])
        const msgs = buildIllustrationDirectorMessages({
            instruction: 'SYS',
            messageText: text,
            maxCount: 2,
            sizeMode: 'three',
        })
        expect(msgs[0]).toEqual({ role: 'system', content: 'SYS' })
        expect(msgs[1].content).toContain('[Paragraph 1]')
        expect(msgs[1].content).toContain('[Paragraph 3]')
    })

    it('코드 펜스 안의 JSON 응답을 파싱하고 문단 번호와 개수를 제한한다', () => {
        const raw = '```json\n{"illustrations":[{"afterParagraph":2,"orientation":"portrait","basePrompt":"1girl, window","globalUc":"lowres","characters":[{"name":"Alice","prompt":"blonde hair","uc":"hat","center":{"x":0.3,"y":0.5}}]},{"afterParagraph":99,"orientation":"landscape","basePrompt":"city","globalUc":"","characters":[]}]}\n```'
        const specs = parseIllustrationDirectorResponse(raw, 2, 3)
        expect(specs).toHaveLength(2)
        expect(specs[0].afterParagraph).toBe(2)
        expect(specs[0].prompt.orientation).toBe('portrait')
        expect(specs[0].prompt.characters[0].center).toEqual({ x: 0.3, y: 0.5 })
        expect(specs[1].afterParagraph).toBe(3)
    })

    it('그림체 프리셋과 전역 추가 태그를 결합한다', () => {
        const composed = composeIllustrationPrompts(
            { basePrompt: '1girl, smile', globalUc: 'text', characters: [], orientation: 'square' },
            { id: 's1', name: '반실사', positive: 'masterpiece', negative: 'lowres' },
            'warm lighting',
            'watermark',
        )
        expect(composed.basePrompt).toBe('masterpiece, 1girl, smile, warm lighting')
        expect(composed.globalUc).toBe('lowres, text, watermark')
    })
})

describe('V5 참고 사진 트리거·우선순위·버킷', () => {
    it('AND/OR/중괄호 트리거 조건식을 평가하고 가중치·밑줄·대소문자를 정규화한다', () => {
        const tree = parseReferenceTrigger('Alice & {school_uniform | gym uniform}')
        const tags1 = extractPromptTagSet(['1.2::alice::, school uniform, indoors'])
        const tags2 = extractPromptTagSet(['alice, casual dress'])
        expect(evaluateReferenceTrigger(tree, tags1)).toBe(true)
        expect(evaluateReferenceTrigger(tree, tags2)).toBe(false)
    })

    it('우선순위(종합+의상 -> 캐릭터 -> 의상 -> 그림체)에 따라 중복 파트를 제외하고 선택한다', () => {
        const sets: IllustrationReferenceSet[] = [
            { id: 'c1', kind: 'character', title: '캐릭+의상', trigger: 'alice', outfit: true, enabled: true, images: [{ id: 'i1', assetId: 'assets/illref_1.png', strength: 1, width: 1024, height: 1024 }] },
            { id: 'o1', kind: 'outfit', title: '의상만', trigger: 'alice', outfit: false, enabled: true, images: [{ id: 'i2', assetId: 'assets/illref_2.png', strength: 1, width: 1024, height: 1024 }] },
            { id: 'st1', kind: 'style', title: '그림체', trigger: 'alice', outfit: false, enabled: true, images: [{ id: 'i3', assetId: 'assets/illref_3.png', strength: 0.8, width: 1024, height: 1024 }] },
        ]
        const chosen = selectV5ReferenceSets(sets, ['alice, 1girl'])
        expect(chosen.map((s) => s.id)).toEqual(['c1', 'st1'])
    })

    it('버킷 크기는 64의 배수이면서 1MP 이내로 계산되고 요청 파라미터에 주입된다', async () => {
        const bucket = referenceBucketFor(1920, 1080)
        expect(bucket.width % 64).toBe(0)
        expect(bucket.height % 64).toBe(0)
        expect(bucket.width * bucket.height).toBeLessThanOrEqual(1048576)

        const params: Record<string, unknown> = {}
        const sets: IllustrationReferenceSet[] = [
            { id: 'c1', kind: 'character', title: '앨리스', trigger: 'alice', outfit: true, enabled: true, images: [{ id: 'i1', assetId: 'assets/illref_1.png', strength: 1.5, width: 1024, height: 1024 }] },
        ]
        const res = await applyV5ReferencesToParams(params, sets, async () => 'BASE64PNG')
        expect(res).toEqual({ count: 1, anlas: 5 })
        expect(params.director_reference_images).toEqual(['BASE64PNG'])
        expect(params.director_reference_strength_values).toEqual([1.5])
        expect(params.director_reference_secondary_strength_values).toEqual([0])
    })
})

describe('NovelAI V5/V4.5 요청 조립 및 WebP 변환', () => {
    it('1MP 초과 자유 크기를 비율을 유지해 1MP 이내로 클램핑한다', () => {
        const clamped = clampQuotaSize(2000, 1000)
        expect(clamped).not.toBeNull()
        expect(clamped!.width * clamped!.height).toBeLessThanOrEqual(1048576)
        expect(clamped!.width).toBeGreaterThan(clamped!.height)
    })

    it('크기 모드와 강제 설정에 따라 크기를 결정한다', () => {
        const model = createEmptyUnifiedModel('m1', 'image')
        expect(resolveIllustrationDimensions(model, { sizeMode: 'three' }, { orientation: 'portrait' })).toEqual({ width: 832, height: 1216 })
        expect(resolveIllustrationDimensions({ ...model, naiForceSize: true, naiWidth: 1024, naiHeight: 1024 }, { sizeMode: 'three' }, { orientation: 'portrait' })).toEqual({ width: 1024, height: 1024 })
    })

    it('V5 Full 고속 생성 시 medium 모델·14스텝·부정 태그 접기가 적용된다', async () => {
        const model = { ...createEmptyUnifiedModel('m1', 'image'), model: 'nai-diffusion-5-full', naiMedium: true, naiMediumNegativeWeight: 1.5 }
        const settings = defaultIllustrationSettings()
        const built = await buildNovelAiIllustrationBody({
            model,
            settings,
            basePrompt: '1girl, park',
            globalUc: 'lowres',
            prompt: { basePrompt: '1girl, park', globalUc: 'lowres', characters: [{ prompt: 'smiling', uc: 'angry', center: { x: 0.25, y: 0.5 } }], orientation: 'square' },
            seed: 12345,
        })
        expect(built.body.model).toBe('nai-diffusion-5-full-medium')
        expect(built.body.use_new_shared_trial).toBe(true)
        const p = built.body.parameters as Record<string, any>
        expect(p.params_version).toBe(4)
        expect(p.steps).toBe(14)
        expect(p.sampler).toBe('k_euler_ancestral')
        expect(p.negative_prompt).toBe('')
        expect(built.body.input).toContain('-1.5::lowres::')
        expect(p.v4_prompt.caption.char_captions[0].char_caption).toContain('-1.5::angry::')
    })

    it('ZIP 응답을 풀어 WebP 품질 압축 후 반환한다', async () => {
        const fakePng = new Uint8Array([137, 80, 78, 71])
        const zipBytes = fflate.zipSync({ 'image_0.png': fakePng })
        const encodeWebp = vi.fn(async () => new Uint8Array([82, 73, 70, 70]))
        const model = createEmptyUnifiedModel('m1', 'image')
        const res = await generateNovelAiIllustration(
            {
                http: {
                    globalFetch: async () => ({ ok: true, status: 200, data: zipBytes, headers: {} }),
                },
                image: { encodeWebp },
                random: { random: () => 0.5 },
            },
            {
                url: 'https://image.novelai.net/ai/generate-image',
                apiKey: 'pst-test',
                model,
                settings: defaultIllustrationSettings(),
                basePrompt: '1girl',
                globalUc: 'lowres',
                prompt: { basePrompt: '1girl', globalUc: 'lowres', characters: [], orientation: 'square' },
            },
        )
        expect(encodeWebp).toHaveBeenCalledWith(fakePng, 85)
        expect(res.ext).toBe('webp')
        expect(res.bytes).toEqual(new Uint8Array([82, 73, 70, 70]))
    })
})
