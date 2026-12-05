// 서버 내장 삽화 생성 파이프라인(NovelAI V5/V4.5 기준) 데이터 모델과 기본값.
// 파라미터·연출 기준은 첨부된 아르곤·카본 삽화 구성을 바탕으로 서버 내장 구조에 맞춘다.

export type IllustrationPlacement = 'paragraph' | 'top' | 'bottom'
export type IllustrationDisplayWidth = 'auto' | 'narrow' | 'medium' | 'wide' | 'large'
export type IllustrationSizeMode = 'three' | 'two' | 'fixed' | 'free'
export type IllustrationPositionMode = 'risu' | 'nai'
export type IllustrationSeedMode = 'random' | 'response' | 'chat'
export type IllustrationOrientation = 'portrait' | 'landscape' | 'square'
export type IllustrationReferenceKind = 'character' | 'style' | 'outfit' | 'combined'

export interface IllustrationStylePreset {
    id: string
    name: string
    // {prompt} 자리가 있으면 그 자리에 장면 태그를 끼워 넣고, 없으면 앞에 붙인다.
    positive: string
    negative: string
}

export interface IllustrationReferenceImage {
    id: string
    // blobStore 에 저장된 PNG 에셋 키(예: assets/illref_<id>.png)
    assetId: string
    strength: number
    width: number
    height: number
}

export interface IllustrationReferenceSet {
    id: string
    kind: IllustrationReferenceKind
    title: string
    // 트리거 조건식(예: alice&{school uniform|gym uniform})
    trigger: string
    // character / combined 세트에서 의상도 함께 참조할지
    outfit: boolean
    enabled: boolean
    images: IllustrationReferenceImage[]
}

export interface IllustrationSettings {
    // 채팅 말풍선에 삽화 기능(수동 버튼·표시)을 켤지
    enabled: boolean
    // 채팅 응답 완료 시 자동으로 삽화를 생성할지
    autoGenerate: boolean
    // 모델 관리(unifiedModels)에 등록된 Text 모델 id (별도 요청으로 그림 설명 추출)
    promptModelId: string
    // 장면 -> 그림 설명 변환 지시문
    promptInstruction: string
    // 채팅 내 삽화 표시 위치: 문단 사이(기본) / 본문 위 / 본문 아래
    placement: IllustrationPlacement
    // 채팅 내 삽화 표시 폭: 자동(세로360/사각500/가로640) / 좁음 / 보통 / 넓음 / 거대
    displayWidth: IllustrationDisplayWidth
    // 크기 결정 모드: 세로·가로·사각 / 세로·가로 / 고정 / 완전자율(64px~1MP)
    sizeMode: IllustrationSizeMode
    // 인물 좌표 모드: risu(좌표 전송) / nai(좌표 미전송)
    positionMode: IllustrationPositionMode
    // 시드 고정 모드: 매번 랜덤 / 같은 응답 고정 / 같은 채팅방 고정
    seedMode: IllustrationSeedMode
    // 채팅방별 등장인물 외형·복장 기억 메모를 자동 축적·재사용할지
    chunkMemoryEnabled: boolean
    // 태그 자동 보정 규칙(한 줄에 `찾을태그 => 바꿀태그` 또는 `제거할태그 =>`)
    tagReplaceRules: string
    // 자동 생성 시 응답 1건당 최대 생성 개수(1~3)
    maxPerMessage: number
    // 현재 선택된 그림체 프리셋 id (빈 문자열이면 미사용)
    activeStylePresetId: string
    stylePresets: IllustrationStylePreset[]
    // 전역 추가 긍정/부정 태그
    extraPositive: string
    extraNegative: string
    // V5 참고 사진(Anlas 자동 소모) 활성화 여부
    referencesEnabled: boolean
    referenceSets: IllustrationReferenceSet[]
}

export interface MessageIllustrationCharacter {
    name?: string
    prompt: string
    uc: string
    center?: { x: number, y: number }
}

export interface MessageIllustrationPrompt {
    basePrompt: string
    globalUc: string
    characters: MessageIllustrationCharacter[]
    orientation: IllustrationOrientation
    width?: number
    height?: number
    stylePresetId?: string
}

export interface MessageIllustrationVariant {
    assetId: string
    width: number
    height: number
    seed?: number
    model?: string
    createdAt: number
    // 실제 NovelAI에 전송된 최종 프롬프트(디버깅·확인용)
    finalBasePrompt?: string
    finalGlobalUc?: string
    finalCharacters?: { name?: string, prompt: string, uc: string, center?: { x: number, y: number } }[]
}

export interface MessageIllustration {
    id: string
    // 현재 선택된 이미지 에셋 키(예: assets/ill_<id>.webp)
    assetId: string
    width: number
    height: number
    // 1-based 문단 번호(문단 사이 배치 시 해당 문단 직후에 표시. 없으면 말풍선 아래)
    afterParagraph?: number
    prompt: MessageIllustrationPrompt
    seed?: number
    model?: string
    createdAt: number
    status?: 'generating' | 'done' | 'error'
    error?: string
    // 재생성 후보 이력(이전 그림 보존 및 좌우 전환)
    variants?: MessageIllustrationVariant[]
    selectedVariant?: number
    // 마지막으로 NovelAI에 실제 전송된 최종 프롬프트
    finalBasePrompt?: string
    finalGlobalUc?: string
    finalCharacters?: { name?: string, prompt: string, uc: string, center?: { x: number, y: number } }[]
}

export const DEFAULT_ILLUSTRATION_EXTRA_NEGATIVE =
    'lowres, worst quality, bad quality, jpeg artifacts, artistic error, scan artifacts, film grain, chromatic aberration, watermark, signature, artist name, logo, subtitles, captions, bad anatomy, bad proportions, bad hands, extra digits, fewer digits, mutated, deformed, blurry, multiple views'

export function defaultIllustrationStylePresets(): IllustrationStylePreset[] {
    return [
        {
            id: 'preset-anime-default',
            name: '애니 기본 (고품질)',
            positive: 'masterpiece, best quality, very aesthetic, absurdres, highres, year 2025, year 2026, anime coloring, detailed lighting, {prompt}, no text',
            negative: 'simple background, flat color, unfinished, sketch, chibi, 4koma, 2koma, comic',
        },
        {
            id: 'preset-semireal',
            name: '반실사 (게임 CG)',
            positive: 'masterpiece, best quality, very aesthetic, highres, game cg, high detail, novel illustration, semi-realistic, detailed lighting, rich colors, {prompt}, -2::flat color, simple illustration::, no text',
            negative: 'chibi, flat color, sketch, 4koma, 2koma, monochrome, greyscale, unfinished',
        },
        {
            id: 'preset-webtoon',
            name: '웹툰 (소프트 셀)',
            positive: 'masterpiece, best illustration, year 2024, year 2025, anime coloring, clean lineart, soft cel shading, restrained highlights, 1.1::rich color::, {prompt}, no text',
            negative: '3d, photo, realistic, oil painting, painterly, thick lips, chibi, sketch',
        },
        {
            id: 'preset-cute',
            name: '귀여움 (부드러운 선화)',
            positive: 'masterpiece, best quality, very aesthetic, highres, highly detailed, soft outlines, pastel tones, delicate lighting, year 2025, {prompt}, -0.8::thick outlines::, no text',
            negative: '3d, realistic, photo, gritty, dark horror, chibi, unfinished',
        },
    ]
}

export const DEFAULT_ILLUSTRATION_INSTRUCTION = `You are a visual scene director for NovelAI V5 illustrations.
Read the character profiles, active lorebook, user persona, visual appearance memory, recent context, and the numbered paragraphs of the latest story response.
Output ONLY valid JSON (no markdown fences, no commentary).

Output schema:
{
  "illustrations": [
    {
      "afterParagraph": 1,
      "orientation": "portrait" | "landscape" | "square",
      "basePrompt": "English danbooru tags for character count (e.g. 1girl, 1boy), shot framing, camera angle, lighting, background, mood, and overall interaction/action",
      "globalUc": "scene-specific negative tags (e.g. 0.6::nsfw:: for SFW scenes, or 0.6::removed_clothes:: to prevent bleed)",
      "characters": [
        {
          "name": "character name",
          "prompt": "girl/boy/man/woman, exact hair/eyes/body traits from profile & memory, current outfit or undressed state, expression, gaze direction, pose, action",
          "uc": "character-specific negative tags (e.g. 0.6::previous_outfit::)",
          "center": { "x": 0.5, "y": 0.5 }
        }
      ]
    }
  ],
  "memoryUpdates": {
    "CharacterName": "concise persistent appearance & outfit tags to remember for future scenes (optional)"
  }
}

Core directing rules:
1. Faithful to the actual scene: Depict what is literally happening in the chosen paragraph(s) — exact posture, interaction, facial emotion, physical contact, clothing state, and setting. Never sanitize or substitute a generic standing portrait.
2. Continuity & appearance consistency: Always inherit hair color/style, eye color, body build, scars/marks, accessories, and current clothing state from the provided Character Profile, Lorebook, Persona, and Visual Appearance Memory. Carry forward ongoing changes (torn/removed clothes, sweat, tears, blush, injuries). If an old outfit was removed or changed, omit it from positive and optionally put a weak negation (0.6::old_outfit::) in uc.
3. Separate background vs characters:
   - "basePrompt" MUST start with accurate visible people count (e.g. "1girl, solo" or "1girl, 1boy") matching the number of visible people in "characters", followed by framing/camera ("close-up", "cowboy shot", "full body", "from above", "from below", "pov", "dutch angle", "depth of field"), overall action, lighting, and background.
   - Each visible person gets their own entry in "characters" with normalized center coordinates x, y in [0.1, 0.9] (x: left=0 to right=1, y: top=0 to bottom=1; e.g. 0.25 and 0.75 for two people side by side).
   - Inside each "characters" entry, start with singular "girl", "boy", "woman", or "man" — do NOT put count tags like "1girl" or "1boy" inside character slots (count tags belong ONLY in "basePrompt").
   - Direct gaze naturally toward the interacting partner or subject; use "looking at viewer" only for explicit POV/camera eye contact.
4. SFW vs NSFW accuracy:
   - For ordinary non-sexual scenes with no undressing, add weak "0.6::nsfw::" to "globalUc" so unintended nudity does not appear.
   - For erotic/sexual/nudity scenes, include "nsfw, uncensored" and explicit accurate danbooru tags for the exact position, anatomy, clothing state, fluids, and expression described in the text.
5. Placement & style:
   - Set "afterParagraph" to the 1-based paragraph number right after the depicted beat.
   - Do NOT include artist names or generic quality/style boilerplate (handled by the user's style preset).
   - Output concise comma-separated English danbooru tags only.
   - Update "memoryUpdates" only when a character's core appearance is newly established or persistently changed.`

export function defaultIllustrationSettings(): IllustrationSettings {
    const presets = defaultIllustrationStylePresets()
    return {
        enabled: true,
        autoGenerate: false,
        promptModelId: '',
        promptInstruction: DEFAULT_ILLUSTRATION_INSTRUCTION,
        placement: 'paragraph',
        displayWidth: 'auto',
        sizeMode: 'three',
        positionMode: 'risu',
        seedMode: 'random',
        chunkMemoryEnabled: true,
        tagReplaceRules: '',
        maxPerMessage: 1,
        activeStylePresetId: presets[0]?.id ?? '',
        stylePresets: presets,
        extraPositive: '',
        extraNegative: DEFAULT_ILLUSTRATION_EXTRA_NEGATIVE,
        referencesEnabled: false,
        referenceSets: [],
    }
}

const VALID_PLACEMENTS: readonly IllustrationPlacement[] = ['paragraph', 'top', 'bottom']
const VALID_WIDTHS: readonly IllustrationDisplayWidth[] = ['auto', 'narrow', 'medium', 'wide', 'large']
const VALID_SIZE_MODES: readonly IllustrationSizeMode[] = ['three', 'two', 'fixed', 'free']
const VALID_POSITION_MODES: readonly IllustrationPositionMode[] = ['risu', 'nai']
const VALID_SEED_MODES: readonly IllustrationSeedMode[] = ['random', 'response', 'chat']

// 구버전 기본 지시문(v1). 사용자가 수정하지 않고 구버전 기본값을 그대로 쓰고 있으면 새 연출 지시문으로 자동 갱신한다.
const LEGACY_V1_ILLUSTRATION_INSTRUCTION = `You are a visual scene director for NovelAI V5 anime illustrations.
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

function isLegacyV1Instruction(text: string): boolean {
    return text.replace(/\r\n/g, '\n').trim() === LEGACY_V1_ILLUSTRATION_INSTRUCTION
}

export function normalizeIllustrationSettings(raw?: Partial<IllustrationSettings> | null): IllustrationSettings {
    const base = defaultIllustrationSettings()
    if (!raw || typeof raw !== 'object') {
        return base
    }
    const maxPer = typeof raw.maxPerMessage === 'number' && Number.isFinite(raw.maxPerMessage)
        ? Math.max(1, Math.min(3, Math.trunc(raw.maxPerMessage)))
        : base.maxPerMessage
    const hasPresets = Array.isArray(raw.stylePresets)
    const rawInstruction = typeof raw.promptInstruction === 'string' ? raw.promptInstruction : ''
    const resolvedInstruction = rawInstruction.trim() === '' || isLegacyV1Instruction(rawInstruction)
        ? base.promptInstruction
        : rawInstruction
    return {
        enabled: typeof raw.enabled === 'boolean' ? raw.enabled : base.enabled,
        autoGenerate: typeof raw.autoGenerate === 'boolean' ? raw.autoGenerate : base.autoGenerate,
        promptModelId: typeof raw.promptModelId === 'string' ? raw.promptModelId : base.promptModelId,
        promptInstruction: resolvedInstruction,
        placement: VALID_PLACEMENTS.includes(raw.placement as IllustrationPlacement) ? raw.placement as IllustrationPlacement : base.placement,
        displayWidth: VALID_WIDTHS.includes(raw.displayWidth as IllustrationDisplayWidth) ? raw.displayWidth as IllustrationDisplayWidth : base.displayWidth,
        sizeMode: VALID_SIZE_MODES.includes(raw.sizeMode as IllustrationSizeMode) ? raw.sizeMode as IllustrationSizeMode : base.sizeMode,
        positionMode: VALID_POSITION_MODES.includes(raw.positionMode as IllustrationPositionMode) ? raw.positionMode as IllustrationPositionMode : base.positionMode,
        seedMode: VALID_SEED_MODES.includes(raw.seedMode as IllustrationSeedMode) ? raw.seedMode as IllustrationSeedMode : base.seedMode,
        chunkMemoryEnabled: typeof raw.chunkMemoryEnabled === 'boolean' ? raw.chunkMemoryEnabled : base.chunkMemoryEnabled,
        tagReplaceRules: typeof raw.tagReplaceRules === 'string' ? raw.tagReplaceRules : base.tagReplaceRules,
        maxPerMessage: maxPer,
        activeStylePresetId: typeof raw.activeStylePresetId === 'string'
            ? raw.activeStylePresetId
            : (hasPresets ? '' : base.activeStylePresetId),
        stylePresets: hasPresets ? raw.stylePresets! : base.stylePresets,
        extraPositive: typeof raw.extraPositive === 'string' ? raw.extraPositive : base.extraPositive,
        extraNegative: typeof raw.extraNegative === 'string' ? raw.extraNegative : base.extraNegative,
        referencesEnabled: typeof raw.referencesEnabled === 'boolean' ? raw.referencesEnabled : base.referencesEnabled,
        referenceSets: Array.isArray(raw.referenceSets) ? raw.referenceSets : base.referenceSets,
    }
}

export function resolveIllustrationDisplayWidthPx(
    displayWidth: IllustrationDisplayWidth,
    width: number,
    height: number,
): number {
    switch (displayWidth) {
        case 'narrow': return 360
        case 'medium': return 500
        case 'wide': return 640
        case 'large': return 960
        case 'auto':
        default: {
            if (width > height) return 640
            if (height > width) return 360
            return 500
        }
    }
}
