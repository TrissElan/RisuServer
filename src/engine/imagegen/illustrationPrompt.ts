// 채팅 응답 문단 분리, 별도 Text AI 용 그림 설명 지시 구성, 응답 JSON 파싱, 그림체 템플릿·태그 보정·시드 계산.
import type {
    IllustrationOrientation,
    IllustrationSeedMode,
    IllustrationSettings,
    IllustrationStylePreset,
    MessageIllustrationCharacter,
    MessageIllustrationPrompt,
} from '../../domain/illustration'
import type { OpenAIChat } from '../../domain/chat'
import { extractThoughtsFromMessage } from '../../domain/thoughts'
import type { RandomSource } from '../../ports/random'
import { randomInt } from './randomInt'

export interface ParsedIllustrationSpec {
    afterParagraph?: number
    prompt: MessageIllustrationPrompt
}

export interface ParsedIllustrationDirectorOutput {
    specs: ParsedIllustrationSpec[]
    memoryUpdates: Record<string, string>
}

export interface TagReplaceRule {
    find: string
    replace: string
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
    characterProfile?: string
    lorebookContext?: string
    personaContext?: string
    memoryContext?: string
    visualMemory?: Record<string, string>
    previousIllustrations?: string[]
    targetParagraph?: number
    maxCount: number
    sizeMode: IllustrationSettings['sizeMode']
}

function trimSection(value: string | undefined, maxLen: number): string {
    const s = String(value ?? '').trim()
    if (!s) return ''
    return s.length > maxLen ? `${s.slice(0, maxLen).trimEnd()}...` : s
}

// 캐릭터 카드가 매우 길 때 외형·신체·복장·기본 정보 섹션이 잘리지 않도록 우선 보존한다.
function selectCharacterProfile(value: string | undefined, maxLen: number): string {
    const s = String(value ?? '').trim()
    if (!s || s.length <= maxLen) return s

    const headingRe = /^(#{1,4}\s+.+)$/gm
    const matches = [...s.matchAll(headingRe)]
    if (matches.length < 2) {
        return trimSection(s, maxLen)
    }

    const blocks: { heading: string, body: string, priority: boolean }[] = []
    if (matches[0].index! > 0) {
        blocks.push({ heading: '', body: s.slice(0, matches[0].index!).trim(), priority: true })
    }
    const priorityRe = /basic|appearance|visual|physical|body|outfit|cloth|costume|sexual|외모|외형|신체|복장|의상|기본/i
    for (let i = 0; i < matches.length; i++) {
        const start = matches[i].index!
        const end = i + 1 < matches.length ? matches[i + 1].index! : s.length
        const heading = matches[i][1]
        const body = s.slice(start, end).trim()
        blocks.push({ heading, body, priority: priorityRe.test(heading) })
    }

    const ordered = [
        ...blocks.filter((b) => b.priority),
        ...blocks.filter((b) => !b.priority),
    ]
    const out: string[] = []
    let used = 0
    for (const block of ordered) {
        if (!block.body) continue
        const sep = out.length > 0 ? 2 : 0
        if (used + sep + block.body.length <= maxLen) {
            out.push(block.body)
            used += sep + block.body.length
        } else {
            const remain = maxLen - used - sep
            if (remain > 200) {
                out.push(`${block.body.slice(0, remain).trimEnd()}...`)
            }
            break
        }
    }
    return out.join('\n\n')
}

// 별도 Text AI 모델에 보낼 메시지 목록을 만든다.
export function buildIllustrationDirectorMessages(input: BuildDirectorPromptInput): OpenAIChat[] {
    const paragraphs = splitMessageParagraphs(input.messageText)
    const numbered = paragraphs.length > 0
        ? paragraphs.map((p, i) => `[Paragraph ${i + 1}]\n${p}`).join('\n\n')
        : `[Paragraph 1]\n${input.messageText}`

    const sections: string[] = []

    const charProfile = selectCharacterProfile(input.characterProfile, 16000)
    if (charProfile) {
        sections.push(`Character Profile (${input.characterName || 'Character'}):\n${charProfile}`)
    }

    const personaCtx = trimSection(input.personaContext, 3000)
    if (personaCtx) {
        sections.push(`User Persona (${input.userName || 'User'}):\n${personaCtx}`)
    }

    const loreCtx = trimSection(input.lorebookContext, 8000)
    if (loreCtx) {
        sections.push(`Active World Info / Lorebook:\n${loreCtx}`)
    }

    const memCtx = trimSection(input.memoryContext, 4000)
    if (memCtx) {
        sections.push(`Story Memory Summaries:\n${memCtx}`)
    }

    if (input.visualMemory && Object.keys(input.visualMemory).length > 0) {
        const lines = Object.entries(input.visualMemory)
            .filter(([k, v]) => k.trim() !== '' && String(v ?? '').trim() !== '')
            .map(([k, v]) => `- ${k.trim()}: ${String(v).trim()}`)
        if (lines.length > 0) {
            sections.push(`Visual Appearance Memory (carry forward unless explicitly changed in text):\n${lines.join('\n')}`)
        }
    }

    const prevIlls = (input.previousIllustrations ?? [])
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(-3)
    if (prevIlls.length > 0) {
        sections.push(`Recent Illustration Framing (keep appearance consistent, vary camera/composition naturally):\n${prevIlls.map((p, i) => `${i + 1}. ${p.slice(0, 300)}`).join('\n')}`)
    }

    const contextBlock = (input.recentContext ?? [])
        .slice(-8)
        .map((m) => `${m.role === 'user' ? (input.userName || 'User') : (input.characterName || 'Character')}: ${m.text.slice(0, 1500)}`)
        .join('\n\n')
    if (contextBlock) {
        sections.push(`Recent conversation (for visual & state continuity):\n${contextBlock}`)
    }

    const sizeHint = input.sizeMode === 'free'
        ? 'Optional "width" and "height" (multiples of 64, total pixels <= 1048576) may be included when custom aspect ratio fits the scene.'
        : input.sizeMode === 'two'
            ? 'Choose "orientation" from "portrait" or "landscape".'
            : input.sizeMode === 'fixed'
                ? 'Orientation will use the user default size.'
                : 'Choose "orientation" from "portrait", "landscape", or "square".'

    const hasTargetPara = typeof input.targetParagraph === 'number'
        && Number.isInteger(input.targetParagraph)
        && input.targetParagraph >= 1
        && (paragraphs.length === 0 || input.targetParagraph <= paragraphs.length)

    const limit = hasTargetPara ? 1 : Math.max(1, Math.min(3, input.maxCount))
    const targetHint = hasTargetPara
        ? `Target paragraph rule: Illustrate specifically the scene in [Paragraph ${input.targetParagraph}] and set "afterParagraph" to ${input.targetParagraph}.`
        : ''

    sections.push([
        `Latest response to illustrate (create at most ${limit} illustration(s)):`,
        numbered,
    ].join('\n'))

    sections.push([
        targetHint,
        `Size rule: ${sizeHint}`,
        'Return ONLY valid JSON matching the schema.',
    ].filter(Boolean).join('\n'))

    return [
        { role: 'system', content: input.instruction },
        { role: 'user', content: sections.join('\n\n') },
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

function isIllustrationPayload(value: unknown): value is Record<string, unknown> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false
    const rec = value as Record<string, unknown>
    return Array.isArray(rec.illustrations)
        || typeof rec.basePrompt === 'string'
        || typeof rec.base_prompt === 'string'
}

function stripReasoningBlocks(raw: string): string {
    let cleaned = extractThoughtsFromMessage(raw).stripped
    cleaned = cleaned
        .replace(/<thought>[\s\S]*?<\/thought>/gi, '')
        .replace(/<thinking>[\s\S]*?<\/thinking>/gi, '')
        .trim()
    return cleaned
}

// 문자열 리터럴("...")과 이스케이프(\")를 존중하면서 균형 잡힌 {...} 구간들을 찾는다.
function findBalancedJsonObjects(text: string): string[] {
    const results: string[] = []
    const stack: number[] = []
    let inString = false
    let escaped = false
    for (let i = 0; i < text.length; i++) {
        const ch = text[i]
        if (inString) {
            if (escaped) {
                escaped = false
            } else if (ch === '\\') {
                escaped = true
            } else if (ch === '"') {
                inString = false
            }
            continue
        }
        if (ch === '"') {
            inString = true
        } else if (ch === '{') {
            stack.push(i)
        } else if (ch === '}' && stack.length > 0) {
            const start = stack.pop()!
            results.push(text.slice(start, i + 1))
        }
    }
    return results
}

function tryParseJsonObject(candidate: string): Record<string, unknown> | null {
    try {
        const parsed = JSON.parse(candidate)
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
            ? parsed as Record<string, unknown>
            : null
    } catch {
        return null
    }
}

function extractJsonObject(raw: string): unknown {
    const cleaned = stripReasoningBlocks(String(raw ?? ''))
    if (!cleaned) {
        throw new Error('그림 설명 AI 응답이 비어 있습니다.')
    }

    const direct = tryParseJsonObject(cleaned)
    if (direct && isIllustrationPayload(direct)) {
        return direct
    }

    // 여러 코드 펜스가 있을 수 있으므로 뒤쪽 블록부터 우선 파싱한다.
    const fencedBlocks: string[] = []
    for (const match of cleaned.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) {
        const inner = (match[1] ?? '').trim()
        if (inner) fencedBlocks.push(inner)
    }
    let fallbackObj: Record<string, unknown> | null = direct
    for (let i = fencedBlocks.length - 1; i >= 0; i--) {
        const parsed = tryParseJsonObject(fencedBlocks[i])
        if (!parsed) continue
        if (isIllustrationPayload(parsed)) return parsed
        if (!fallbackObj) fallbackObj = parsed
    }

    // 펜스 밖이나 산문 섞인 응답에서 균형 잡힌 {...} 객체를 뒤에서부터 찾는다.
    const candidates = findBalancedJsonObjects(cleaned)
    for (let i = candidates.length - 1; i >= 0; i--) {
        const parsed = tryParseJsonObject(candidates[i])
        if (!parsed) continue
        if (isIllustrationPayload(parsed)) return parsed
        if (!fallbackObj) fallbackObj = parsed
    }

    if (fallbackObj) {
        return fallbackObj
    }
    throw new Error('그림 설명 AI 응답에서 유효한 JSON을 해석하지 못했습니다.')
}

export function parseIllustrationDirectorOutput(
    rawText: string,
    maxCount: number,
    paragraphCount: number,
): ParsedIllustrationDirectorOutput {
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

    const memoryUpdates: Record<string, string> = {}
    const rawMem = parsed?.memoryUpdates ?? parsed?.memory_updates
    if (rawMem && typeof rawMem === 'object' && !Array.isArray(rawMem)) {
        for (const [k, v] of Object.entries(rawMem as Record<string, unknown>)) {
            const key = k.trim()
            const val = typeof v === 'string' ? v.trim() : ''
            if (key && val) {
                memoryUpdates[key] = val.slice(0, 600)
            }
        }
    }

    return { specs, memoryUpdates }
}

export function parseIllustrationDirectorResponse(
    rawText: string,
    maxCount: number,
    paragraphCount: number,
): ParsedIllustrationSpec[] {
    return parseIllustrationDirectorOutput(rawText, maxCount, paragraphCount).specs
}

function joinTags(parts: readonly (string | undefined)[]): string {
    return parts
        .map((p) => (p ?? '').trim().replace(/^,+|,+$/g, '').trim())
        .filter((p) => p.length > 0)
        .join(', ')
}

// 그림체 프리셋 문자열에 {prompt} 자리가 있으면 그 위치에 끼워 넣고, 없으면 앞에 결합한다.
export function applyStyleTemplate(template: string | undefined, prompt: string): string {
    const t = String(template ?? '').trim()
    const p = String(prompt ?? '').trim().replace(/^,+|,+$/g, '').trim()
    if (!t) return p
    if (/\{prompt\}/i.test(t)) {
        if (!p) {
            return t
                .replace(/[+-]?\d+(?:\.\d+)?::\s*\{prompt\}\s*::/gi, '')
                .replace(/\{prompt\}/gi, '')
                .replace(/,\s*,+\s*/g, ', ')
                .replace(/^[\s,]+|[\s,]+$/g, '')
        }
        return t
            .replace(/\{prompt\}/gi, p)
            .replace(/,\s*,+\s*/g, ', ')
            .replace(/^[\s,]+|[\s,]+$/g, '')
    }
    return joinTags([t, p])
}

function normalizeTagKey(tag: string): string {
    return tag.toLowerCase().replaceAll('_', ' ').replace(/\s+/g, ' ').trim()
}

// 한 줄에 `찾을태그 => 바꿀태그` 또는 `제거할태그 =>` 형식의 보정 규칙을 해석한다.
export function parseTagReplaceRules(raw: string | undefined): TagReplaceRule[] {
    const rules: TagReplaceRule[] = []
    for (const line of String(raw ?? '').split(/\r?\n/)) {
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) continue
        const arrowIdx = trimmed.indexOf('=>')
        if (arrowIdx < 0) continue
        const find = trimmed.slice(0, arrowIdx).trim()
        const replace = trimmed.slice(arrowIdx + 2).trim()
        if (!find) continue
        rules.push({ find, replace })
    }
    return rules
}

// NovelAI 가중치 구문(1.2::tag::)을 유지하면서 쉼표 단위 태그 치환/제거를 적용한다.
export function applyTagReplaceRules(text: string, rules: readonly TagReplaceRule[]): string {
    if (!text.trim() || rules.length === 0) {
        return text
    }
    const normalizedRules = rules.map((r) => ({
        findKey: normalizeTagKey(r.find),
        replace: r.replace,
    }))
    const parts = text.split(',')
    const output: string[] = []
    let pendingPrefix = ''

    for (const rawPart of parts) {
        const trimmed = rawPart.trim()
        if (!trimmed) continue

        let prefix = ''
        let suffix = ''
        let core = trimmed

        const preMatch = core.match(/^([+-]?\d+(?:\.\d+)?::\s*)/)
        if (preMatch) {
            prefix = preMatch[1]
            core = core.slice(prefix.length)
        }
        const sufMatch = core.match(/(\s*::)$/)
        if (sufMatch) {
            suffix = sufMatch[1]
            core = core.slice(0, core.length - suffix.length)
        }

        const key = normalizeTagKey(core)
        let matched = false
        let replaced = core
        for (const rule of normalizedRules) {
            if (rule.findKey === key) {
                matched = true
                replaced = rule.replace
                break
            }
        }

        if (matched && replaced === '') {
            if (prefix && !suffix) {
                pendingPrefix += prefix
            } else if (!prefix && suffix && output.length > 0) {
                output[output.length - 1] = `${output[output.length - 1]}${suffix}`
            }
            continue
        }

        const combinedPrefix = pendingPrefix + prefix
        pendingPrefix = ''
        output.push(`${combinedPrefix}${replaced.trim()}${suffix}`)
    }

    return output.join(', ')
}

// 개별 인물 슬롯 안의 중복 인원수 태그(1girl/1boy/1other)를 NovelAI V5 규격(girl/boy/other)으로 정리한다.
export function normalizeCharacterSlotPrompt(prompt: string): string {
    return prompt
        .split(',')
        .map((part) => {
            const trimmed = part.trim()
            if (!trimmed) return ''
            const m = trimmed.match(/^([+-]?\d+(?:\.\d+)?::\s*)?(1)(girl|boy|other)(\s*::)?$/i)
            if (!m) return trimmed
            return `${m[1] ?? ''}${m[3].toLowerCase()}${m[4] ?? ''}`
        })
        .filter(Boolean)
        .join(', ')
}

export function composeIllustrationPrompts(
    prompt: MessageIllustrationPrompt,
    stylePreset: IllustrationStylePreset | undefined,
    extraPositive: string,
    extraNegative: string,
    tagReplaceRulesRaw?: string,
): { basePrompt: string, globalUc: string, characters: MessageIllustrationCharacter[] } {
    const rules = parseTagReplaceRules(tagReplaceRulesRaw)
    const composedBase = joinTags([
        applyStyleTemplate(stylePreset?.positive, prompt.basePrompt),
        extraPositive,
    ])
    const composedUc = joinTags([
        applyStyleTemplate(stylePreset?.negative, prompt.globalUc),
        extraNegative,
    ])
    const basePrompt = applyTagReplaceRules(composedBase, rules)
    const globalUc = applyTagReplaceRules(composedUc, rules)
    const characters = (prompt.characters ?? []).map((c) => ({
        ...c,
        prompt: applyTagReplaceRules(normalizeCharacterSlotPrompt(c.prompt), rules),
        uc: applyTagReplaceRules(c.uc, rules),
    }))
    return { basePrompt, globalUc, characters }
}

function fnv1aUint32(input: string): number {
    let hash = 0x811c9dc5
    for (let i = 0; i < input.length; i++) {
        hash ^= input.charCodeAt(i)
        hash = Math.imul(hash, 0x01000193)
    }
    return hash >>> 0
}

// 시드 고정 모드에 따라 일관된 시드(chat/response) 또는 랜덤 시드를 계산한다.
export function deriveIllustrationSeed(
    mode: IllustrationSeedMode,
    scopeKey: string,
    messageIndex: number,
    random: RandomSource,
): number {
    if (mode === 'chat') {
        return fnv1aUint32(`chat:${scopeKey}`)
    }
    if (mode === 'response') {
        return fnv1aUint32(`resp:${scopeKey}:${messageIndex}`)
    }
    return randomInt(random, 0, 2 ** 32 - 1)
}
