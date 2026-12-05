// 서버 내장 삽화 생성 파이프라인(NovelAI V5/V4.5 기준) 데이터 모델과 기본값.
// 파라미터 기본값은 삽화 모듈(아르곤·카본) 기준을 따른다.

export type IllustrationPlacement = 'paragraph' | 'top' | 'bottom'
export type IllustrationDisplayWidth = 'auto' | 'narrow' | 'medium' | 'wide' | 'large'
export type IllustrationSizeMode = 'three' | 'two' | 'fixed' | 'free'
export type IllustrationPositionMode = 'risu' | 'nai'
export type IllustrationOrientation = 'portrait' | 'landscape' | 'square'
export type IllustrationReferenceKind = 'character' | 'style' | 'outfit' | 'combined'

export interface IllustrationStylePreset {
    id: string
    name: string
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

export interface MessageIllustration {
    id: string
    // blobStore 에 저장된 이미지 에셋 키(예: assets/ill_<id>.webp)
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
}

export const DEFAULT_ILLUSTRATION_INSTRUCTION = `You are a visual scene director for NovelAI V5 anime illustrations.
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

export function defaultIllustrationSettings(): IllustrationSettings {
    return {
        enabled: true,
        autoGenerate: false,
        promptModelId: '',
        promptInstruction: DEFAULT_ILLUSTRATION_INSTRUCTION,
        placement: 'paragraph',
        displayWidth: 'auto',
        sizeMode: 'three',
        positionMode: 'risu',
        maxPerMessage: 1,
        activeStylePresetId: '',
        stylePresets: [],
        extraPositive: '',
        extraNegative: '',
        referencesEnabled: false,
        referenceSets: [],
    }
}

const VALID_PLACEMENTS: readonly IllustrationPlacement[] = ['paragraph', 'top', 'bottom']
const VALID_WIDTHS: readonly IllustrationDisplayWidth[] = ['auto', 'narrow', 'medium', 'wide', 'large']
const VALID_SIZE_MODES: readonly IllustrationSizeMode[] = ['three', 'two', 'fixed', 'free']
const VALID_POSITION_MODES: readonly IllustrationPositionMode[] = ['risu', 'nai']

export function normalizeIllustrationSettings(raw?: Partial<IllustrationSettings> | null): IllustrationSettings {
    const base = defaultIllustrationSettings()
    if (!raw || typeof raw !== 'object') {
        return base
    }
    const maxPer = typeof raw.maxPerMessage === 'number' && Number.isFinite(raw.maxPerMessage)
        ? Math.max(1, Math.min(3, Math.trunc(raw.maxPerMessage)))
        : base.maxPerMessage
    return {
        enabled: typeof raw.enabled === 'boolean' ? raw.enabled : base.enabled,
        autoGenerate: typeof raw.autoGenerate === 'boolean' ? raw.autoGenerate : base.autoGenerate,
        promptModelId: typeof raw.promptModelId === 'string' ? raw.promptModelId : base.promptModelId,
        promptInstruction: typeof raw.promptInstruction === 'string' && raw.promptInstruction.trim() !== ''
            ? raw.promptInstruction
            : base.promptInstruction,
        placement: VALID_PLACEMENTS.includes(raw.placement as IllustrationPlacement) ? raw.placement as IllustrationPlacement : base.placement,
        displayWidth: VALID_WIDTHS.includes(raw.displayWidth as IllustrationDisplayWidth) ? raw.displayWidth as IllustrationDisplayWidth : base.displayWidth,
        sizeMode: VALID_SIZE_MODES.includes(raw.sizeMode as IllustrationSizeMode) ? raw.sizeMode as IllustrationSizeMode : base.sizeMode,
        positionMode: VALID_POSITION_MODES.includes(raw.positionMode as IllustrationPositionMode) ? raw.positionMode as IllustrationPositionMode : base.positionMode,
        maxPerMessage: maxPer,
        activeStylePresetId: typeof raw.activeStylePresetId === 'string' ? raw.activeStylePresetId : base.activeStylePresetId,
        stylePresets: Array.isArray(raw.stylePresets) ? raw.stylePresets : base.stylePresets,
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
