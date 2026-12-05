// 채팅 응답 문단 분리, 별도 Text AI 용 그림 설명 지시 구성, 응답 JSON 파싱, 그림체 프리셋 결합.
import type {
    IllustrationOrientation,
    IllustrationSettings,
    IllustrationStylePreset,
    MessageIllustrationCharacter,
    MessageIllustrationPrompt,
} from '../../domain/illustration'
import type { OpenAIChat } from '../../domain/chat'

export interface ParsedIllustrationSpec {
    afterParagraph?: number
    prompt: MessageIllustrationPrompt
}

// 채팅 메시지 본문을 빈 줄 기준으로 문단 배열로 나눈다(빈 문단 제외).
export function splitMessageParagraphs(text: string): string[] {
    const normalized = String(text ?? '').replace(/\r\n/g, '\n').trim()
    if (!normalized) {
        return []
    }
    return normalized
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter((p) => p.length > 0)
}

export interface BuildDirectorPromptInput {
    instruction: string
    messageText: string
    recentContext?: { role: 'user' | 'char', text: string }[]
    characterName?: string
    userName?: string
    maxCount: number
    sizeMode: IllustrationSettings['sizeMode']
}

// 별도 Text AI 모델에 보낼 메시지 목록을 만든다.
export function buildIllustrationDirectorMessages(input: BuildDirectorPromptInput): OpenAIChat[] {
    const paragraphs = splitMessageParagraphs(input.messageText)
    const numbered = paragraphs.length > 0
        ? paragraphs.map((p, i) => `[Paragraph ${i + 1}]\n${p}`).join('\n\n')
        : `[Paragraph 1]\n${input.messageText}`

    const contextBlock = (input.recentContext ?? [])
        .slice(-4)
        .map((m) => `${m.role === 'user' ? (input.userName || 'User') : (input.characterName || 'Character')}: ${m.text.slice(0, 600)}`)
        .join('\n\n')

    const sizeHint = input.sizeMode === 'free'
        ? 'Optional "width" and "height" (multiples of 64, total pixels <= 1048576) may be included when custom aspect ratio fits the scene.'
        : input.sizeMode === 'two'
            ? 'Choose "orientation" from "portrait" or "landscape".'
            : input.sizeMode === 'fixed'
                ? 'Orientation will use the user default size.'
                : 'Choose "orientation" from "portrait", "landscape", or "square".'

    const userContent = [
        contextBlock ? `Recent context (for visual continuity only):\n${contextBlock}\n` : '',
        `Latest response to illustrate (create at most ${Math.max(1, Math.min(3, input.maxCount))} illustration(s)):`,
        numbered,
        '',
        `Size rule: ${sizeHint}`,
        'Return ONLY valid JSON matching the schema.',
    ].filter(Boolean).join('\n')

    return [
        { role: 'system', content: input.instruction },
        { role: 'user', content: userContent },
    ]
}

function clampCoord(v: unknown): number {
    const n = Number(v)
    if (!Number.isFinite(n)) return 0.5
    return Math.max(0.05, Math.min(0.95, n))
}

function normalizeOrientation(raw: unknown): IllustrationOrientation {
    const s = String(raw ?? '').trim().toLowerCase()
    if (s === 'portrait' || s === 'vertical') return 'portrait'
    if (s === 'landscape' || s === 'horizontal') return 'landscape'
    return 'square'
}

function extractJsonObject(raw: string): unknown {
    const trimmed = String(raw ?? '').trim()
    if (!trimmed) {
        throw new Error('그림 설명 AI 응답이 비어 있습니다.')
    }
    // ```json ... ``` 코드 펜스 제거
    const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
    const candidate = fenced ? fenced[1].trim() : trimmed
    try {
        return JSON.parse(candidate)
    } catch {
        const start = candidate.indexOf('{')
        const end = candidate.lastIndexOf('}')
        if (start >= 0 && end > start) {
            return JSON.parse(candidate.slice(start, end + 1))
        }
        throw new Error('그림 설명 AI 응답에서 JSON을 해석하지 못했습니다.')
    }
}

export function parseIllustrationDirectorResponse(
    rawText: string,
    maxCount: number,
    paragraphCount: number,
): ParsedIllustrationSpec[] {
    const parsed = extractJsonObject(rawText) as Record<string, unknown>
    const listRaw = Array.isArray(parsed?.illustrations)
        ? parsed.illustrations
        : (typeof parsed?.basePrompt === 'string' || typeof parsed?.base_prompt === 'string')
            ? [parsed]
            : []

    const specs: ParsedIllustrationSpec[] = []
    const limit = Math.max(1, Math.min(3, maxCount))

    for (const item of listRaw) {
        if (specs.length >= limit) break
        if (!item || typeof item !== 'object') continue
        const rec = item as Record<string, unknown>
        const basePrompt = String(rec.basePrompt ?? rec.base_prompt ?? '').trim()
        if (!basePrompt) continue
        const globalUc = String(rec.globalUc ?? rec.global_uc ?? '').trim()
        const orientation = normalizeOrientation(rec.orientation)
        const rawChars = Array.isArray(rec.characters) ? rec.characters : []
        const characters: MessageIllustrationCharacter[] = []
        for (const c of rawChars) {
            if (!c || typeof c !== 'object') continue
            const cr = c as Record<string, unknown>
            const prompt = String(cr.prompt ?? '').trim()
            if (!prompt) continue
            const uc = String(cr.uc ?? '').trim()
            const name = typeof cr.name === 'string' && cr.name.trim() ? cr.name.trim() : undefined
            let center: { x: number, y: number } | undefined
            if (cr.center && typeof cr.center === 'object') {
                const ctr = cr.center as Record<string, unknown>
                if (ctr.x !== undefined && ctr.y !== undefined) {
                    center = { x: clampCoord(ctr.x), y: clampCoord(ctr.y) }
                }
            }
            characters.push({ name, prompt, uc, center })
        }

        const rawPara = Number(rec.afterParagraph ?? rec.after_paragraph)
        let afterParagraph: number | undefined
        if (Number.isInteger(rawPara) && rawPara >= 1) {
            afterParagraph = paragraphCount > 0 ? Math.min(paragraphCount, rawPara) : rawPara
        }

        const rawW = Number(rec.width)
        const rawH = Number(rec.height)
        const width = Number.isFinite(rawW) && rawW >= 64 ? rawW : undefined
        const height = Number.isFinite(rawH) && rawH >= 64 ? rawH : undefined

        specs.push({
            afterParagraph,
            prompt: {
                basePrompt,
                globalUc,
                characters,
                orientation,
                ...(width !== undefined && height !== undefined ? { width, height } : {}),
            },
        })
    }

    if (specs.length === 0) {
        throw new Error('유효한 그림 설명을 추출하지 못했습니다.')
    }
    return specs
}

function joinTags(parts: readonly (string | undefined)[]): string {
    return parts
        .map((p) => (p ?? '').trim().replace(/^,+|,+$/g, '').trim())
        .filter((p) => p.length > 0)
        .join(', ')
}

export function composeIllustrationPrompts(
    prompt: MessageIllustrationPrompt,
    stylePreset: IllustrationStylePreset | undefined,
    extraPositive: string,
    extraNegative: string,
): { basePrompt: string, globalUc: string } {
    return {
        basePrompt: joinTags([stylePreset?.positive, prompt.basePrompt, extraPositive]),
        globalUc: joinTags([stylePreset?.negative, prompt.globalUc, extraNegative]),
    }
}
