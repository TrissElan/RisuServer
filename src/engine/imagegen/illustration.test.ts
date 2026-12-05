import * as fflate from 'fflate'
import { describe, expect, it, vi } from 'vitest'
import {
    DEFAULT_ILLUSTRATION_INSTRUCTION,
    defaultIllustrationSettings,
    normalizeIllustrationSettings,
    type IllustrationReferenceSet,
} from '../../domain/illustration'
import { createEmptyUnifiedModel } from '../../domain/unifiedModel'
import {
    applyStyleTemplate,
    applyTagReplaceRules,
    buildIllustrationDirectorMessages,
    composeIllustrationPrompts,
    deriveIllustrationSeed,
    normalizeCharacterSlotPrompt,
    parseIllustrationDirectorOutput,
    parseIllustrationDirectorResponse,
    parseTagReplaceRules,
    splitMessageParagraphs,
} from './illustrationPrompt'
import {
    buildNovelAiIllustrationBody,
    clampQuotaSize,
    generateNovelAiIllustration,
    resolveIllustrationDimensions,
} from './novelaiIllustration'
import {
    REF_EXPORT_FORMAT,
    applyV5ReferencesToParams,
    evaluateReferenceTrigger,
    exportV5ReferencesJson,
    extractPromptTagSet,
    parseReferenceTrigger,
    parseV5ReferencesImportJson,
    referenceBucketFor,
    selectV5ReferenceSets,
    testV5ReferenceMatch,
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

    it('추론(<Thoughts>/<think>) 블록이나 본문 앞쪽 예시 중괄호가 섞여 있어도 실제 JSON만 추출한다', () => {
        const withThoughts = `<Thoughts>
The schema is { "illustrations": [ { "characters": [...] } ] }.
Let's carefully describe the scene.
</Thoughts>
Here is the output:
\`\`\`json
{"illustrations":[{"afterParagraph":2,"orientation":"portrait","basePrompt":"1girl, 1boy, alleyway, wall","globalUc":"","characters":[{"name":"Sae-a","prompt":"twintails, blushing","uc":"","center":{"x":0.4,"y":0.5}}]}]}
\`\`\``
        const specs1 = parseIllustrationDirectorResponse(withThoughts, 2, 5)
        expect(specs1).toHaveLength(1)
        expect(specs1[0].prompt.basePrompt).toBe('1girl, 1boy, alleyway, wall')
        expect(specs1[0].prompt.characters[0].name).toBe('Sae-a')

        const withProseBraces = `Format note: {"illustrations": [{"characters": [...]}]}
Actual result: {"illustrations":[{"afterParagraph":1,"orientation":"landscape","basePrompt":"1girl, sunset, rooftop","globalUc":"0.6::nsfw::","characters":[]}]}`
        const specs2 = parseIllustrationDirectorResponse(withProseBraces, 1, 3)
        expect(specs2).toHaveLength(1)
        expect(specs2[0].prompt.basePrompt).toBe('1girl, sunset, rooftop')
    })

    it('그림체 프리셋의 {prompt} 치환과 태그 보정 규칙을 적용한다', () => {
        expect(applyStyleTemplate('masterpiece, {prompt}, no text', '1girl, smile')).toBe('masterpiece, 1girl, smile, no text')
        expect(applyStyleTemplate('masterpiece, 1.2::{prompt}::, no text', '')).toBe('masterpiece, no text')

        const rules = parseTagReplaceRules('# 주석\nsimple_background => detailed background\nchibi =>\n')
        expect(applyTagReplaceRules('1girl, simple background, 1.1::chibi::, smile', rules)).toBe('1girl, detailed background, smile')

        const composed = composeIllustrationPrompts(
            {
                basePrompt: '1girl, simple background, smile',
                globalUc: 'text',
                characters: [{ name: 'Alice', prompt: 'chibi, blonde hair', uc: '' }],
                orientation: 'square',
            },
            { id: 's1', name: '애니', positive: 'masterpiece, {prompt}, no text', negative: 'lowres' },
            'warm lighting',
            'watermark',
            'simple background => detailed background\nchibi =>',
        )
        expect(composed.basePrompt).toBe('masterpiece, 1girl, detailed background, smile, no text, warm lighting')
        expect(composed.globalUc).toBe('lowres, text, watermark')
        expect(composed.characters[0].prompt).toBe('blonde hair')
        expect(normalizeCharacterSlotPrompt('1girl, blue hair, 1.2::1boy::')).toBe('girl, blue hair, 1.2::boy::')
    })

    it('매우 긴 캐릭터 카드에서도 외형(Appearance) 섹션을 우선 보존하고 구버전 기본 지시문을 자동 갱신한다', () => {
        const longProfile = `### 1. Basic Information\n${'A'.repeat(12000)}\n### 2. Appearance\nSilver long twintails, violet eyes, navy ribbon\n### 3. Background\n${'B'.repeat(12000)}`
        const msgs = buildIllustrationDirectorMessages({
            instruction: 'SYS',
            messageText: '문단1',
            characterProfile: longProfile,
            maxCount: 1,
            sizeMode: 'three',
        })
        expect(msgs[1].content).toContain('Silver long twintails, violet eyes, navy ribbon')

        const legacyV1 = `You are a visual scene director for NovelAI V5 anime illustrations.
Read the numbered paragraphs of the latest story response and output ONLY valid JSON (no markdown fences, no commentary).

Output schema:
{
  "illustrations": [
    {
      "afterParagraph": 1,
      "orientation": "portrait" | "landscape" | "square",
      "basePrompt": "danbooru-style English tags for composition, lighting, background, mood, camera angle, character count (e.g. 1girl, solo, indoors, window, warm sunlight)",
      "globalUc": "negative tags to avoid (e.g. lowres, bad anatomy, text, watermark)",
      "characters": [
        {
          "name": "character name",
          "prompt": "appearance, hair, eyes, outfit, expression, pose, action tags",
          "uc": "character-specific negative tags if needed",
          "center": { "x": 0.5, "y": 0.5 }
        }
      ]
    }
  ]
}

Rules:
- Pick the most vivid, emotionally striking, or visually dramatic moment(s) in the response.
- Set "afterParagraph" to the 1-based paragraph number right after the depicted moment.
- Output at most the requested number of illustrations.
- Use concise English danbooru tags separated by commas. Do not include artist/style tags (handled by the user's style preset).
- For each visible character, include a "characters" entry with normalized center coordinates x, y in [0.1, 0.9] (x: left=0 to right=1, y: top=0 to bottom=1).
- Choose "portrait" for vertical character focus, "landscape" for wide scenes or multiple characters side by side, "square" for balanced framing.`
        expect(normalizeIllustrationSettings({ promptInstruction: legacyV1 }).promptInstruction).toBe(DEFAULT_ILLUSTRATION_INSTRUCTION)
        expect(normalizeIllustrationSettings({ promptInstruction: '사용자 커스텀 지시문' }).promptInstruction).toBe('사용자 커스텀 지시문')
    })

    it('풍부한 맥락(프로필·로어북·페르소나·장기기억·외형기억·지정문단)과 memoryUpdates·시드 고정 모드를 처리한다', () => {
        const msgs = buildIllustrationDirectorMessages({
            instruction: 'SYS',
            messageText: '문단1\n\n문단2',
            characterName: 'Alice',
            userName: 'User',
            characterProfile: 'Silver hair, red eyes',
            personaContext: 'Tall boy wearing glasses',
            lorebookContext: 'Old Victorian library',
            memoryContext: 'Met yesterday in the rain',
            visualMemory: { Alice: 'silver hair, red eyes, school uniform' },
            targetParagraph: 2,
            maxCount: 3,
            sizeMode: 'three',
        })
        expect(msgs[1].content).toContain('Silver hair, red eyes')
        expect(msgs[1].content).toContain('Tall boy wearing glasses')
        expect(msgs[1].content).toContain('Old Victorian library')
        expect(msgs[1].content).toContain('Met yesterday in the rain')
        expect(msgs[1].content).toContain('- Alice: silver hair, red eyes, school uniform')
        expect(msgs[1].content).toContain('[Paragraph 2]')

        const out = parseIllustrationDirectorOutput(
            JSON.stringify({
                illustrations: [{ afterParagraph: 2, orientation: 'portrait', basePrompt: '1girl', globalUc: '', characters: [] }],
                memoryUpdates: { Alice: 'silver hair, red eyes, casual hoodie' },
            }),
            1,
            2,
        )
        expect(out.memoryUpdates).toEqual({ Alice: 'silver hair, red eyes, casual hoodie' })

        const rand = { random: () => 0.5 }
        const sChat1 = deriveIllustrationSeed('chat', 'chat-1', 1, rand)
        const sChat2 = deriveIllustrationSeed('chat', 'chat-1', 5, rand)
        expect(sChat1).toBe(sChat2)
        const sResp1 = deriveIllustrationSeed('response', 'chat-1', 1, rand)
        const sResp2 = deriveIllustrationSeed('response', 'chat-1', 2, rand)
        expect(sResp1).not.toBe(sResp2)
    })
})

describe('V5 참고 사진 트리거·우선순위·버킷·JSON 호환', () => {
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

    it('참고 사진 조건 테스트와 carbon-v5-references JSON 내보내기·불러오기가 왕복 호환된다', async () => {
        const sets: IllustrationReferenceSet[] = [
            { id: 'c1', kind: 'character', title: '앨리스', trigger: 'alice&{school uniform|casual}', outfit: true, enabled: true, images: [{ id: 'i1', assetId: 'assets/illref_1.png', strength: 1.2, width: 1024, height: 1024 }] },
            { id: 'bad', kind: 'style', title: '문법오류', trigger: 'alice&{broken', outfit: false, enabled: true, images: [{ id: 'i2', assetId: 'assets/illref_2.png', strength: 1, width: 1024, height: 1024 }] },
        ]
        const test = testV5ReferenceMatch(sets, '1girl, alice, school uniform')
        expect(test.matchedSets.map((s) => s.id)).toEqual(['c1'])
        expect(test.estimatedAnlas).toBe(5)
        expect(test.invalidTriggers).toHaveLength(1)

        const json = await exportV5ReferencesJson(
            [sets[0]],
            { enabled: true, allowAnlas: true, exportedAt: '2026-12-05T00:00:00.000Z' },
            async () => 'AQIDBA==',
        )
        expect(json).toContain(REF_EXPORT_FORMAT)
        const parsed = parseV5ReferencesImportJson(json)
        expect(parsed.enabled).toBe(true)
        expect(parsed.allowAnlas).toBe(true)
        expect(parsed.sets).toHaveLength(1)
        expect(parsed.sets[0].title).toBe('앨리스')
        expect(parsed.sets[0].images[0].base64).toBe('AQIDBA==')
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
        expect(p.negative_prompt).toBeUndefined()
        expect(p.v4_negative_prompt).toBeUndefined()
        expect(p.ucPreset).toBeUndefined()
        expect(p.characterPrompts).toHaveLength(1)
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
