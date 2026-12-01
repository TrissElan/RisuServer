// 브라우저가 보낸 값(언어, 시간대, 화면 크기, User-Agent)을 걸러 세션의 ClientInfo 로 만든다.
// 올바르지 않은 값은 그 항목만 버리고 이전 값을 쓴다. 처리 로직은 시간대 이름을 검사하지 않는다(AGENTS.md '연결할 때 지킬 것').
import type { ClientInfo } from '../ports/clientInfo'

// 올바른 IANA 시간대 이름이면 표준 표기를, 아니면 undefined 를 돌려준다.
export function normalizeTimeZone(value: unknown): string | undefined {
    if (typeof value !== 'string' || value === '' || value.length > 64) {
        return undefined
    }
    // 'UTC+9' 나 '+09:00' 같은 오프셋 표기는 IANA 이름이 아니다.
    if (/^[+-]/.test(value) || /^(UTC|GMT)[+-]/i.test(value)) {
        return undefined
    }
    try {
        return new Intl.DateTimeFormat('en-US', { timeZone: value }).resolvedOptions().timeZone
    } catch {
        return undefined
    }
}

// 언어 태그(예: ko-KR). 올바르지 않으면 undefined
export function normalizeLanguage(value: unknown): string | undefined {
    if (typeof value !== 'string' || value.length === 0 || value.length > 35) {
        return undefined
    }
    if (!/^[A-Za-z]{2,8}(-[A-Za-z0-9]{1,8})*$/.test(value)) {
        return undefined
    }
    try {
        return Intl.getCanonicalLocales(value)[0]
    } catch {
        return undefined
    }
}

// navigator.languages. 올바른 언어 태그만 남기고(중복 제외, 최대 32개) 표준 표기로 바꾼다. 하나도 없으면 undefined
export function normalizeLanguages(value: unknown): string[] | undefined {
    if (!Array.isArray(value)) {
        return undefined
    }
    const out: string[] = []
    for (const item of value.slice(0, 64)) {
        const tag = normalizeLanguage(item)
        if (tag !== undefined && !out.includes(tag)) {
            out.push(tag)
        }
        if (out.length >= 32) {
            break
        }
    }
    return out.length > 0 ? out : undefined
}

// navigator.userAgent. 길이 1-512, 제어 문자(U+0000-001F, U+007F)가 없는 글만 받는다.
export function normalizeUserAgent(value: unknown): string | undefined {
    if (typeof value !== 'string' || value.length === 0 || value.length > 512) {
        return undefined
    }
    if (/[\u0000-\u001f\u007f]/.test(value)) {
        return undefined
    }
    return value
}

function normalizeSize(value: unknown): number | undefined {
    if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 100000) {
        return undefined
    }
    return Math.floor(value)
}

// 값이 있을 때만 필드를 만든다(없는 값을 undefined 필드로 두지 않는다).
function userAgentField(userAgent: string | undefined): { userAgent?: string } {
    return userAgent === undefined ? {} : { userAgent }
}

function languagesField(languages: string[] | undefined): { languages?: string[] } {
    return languages === undefined ? {} : { languages }
}

// raw 는 브라우저가 보낸 JSON 값. 항목마다 올바른 것만 고쳐 쓴다.
export function mergeClientInfo(previous: ClientInfo, raw: unknown): ClientInfo {
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
        return previous
    }
    const body = raw as Record<string, unknown>
    return {
        screenWidth: normalizeSize(body.screenWidth) ?? previous.screenWidth,
        screenHeight: normalizeSize(body.screenHeight) ?? previous.screenHeight,
        language: normalizeLanguage(body.language) ?? previous.language,
        timeZone: normalizeTimeZone(body.timeZone) ?? previous.timeZone,
        ...languagesField(normalizeLanguages(body.languages) ?? previous.languages),
        ...userAgentField(normalizeUserAgent(body.userAgent) ?? previous.userAgent),
    }
}

// 첫 요청(브라우저 값을 아직 받지 못했을 때)에 쓰는 값. 언어는 Accept-Language 에서, User-Agent 는 요청 머리에서 읽는다.
export function initialClientInfo(acceptLanguage: string | undefined, userAgentHeader?: string): ClientInfo {
    let language = 'en-US'
    if (acceptLanguage) {
        const first = acceptLanguage.split(',')[0]?.split(';')[0]?.trim()
        language = normalizeLanguage(first) ?? language
    }
    return { screenWidth: 1280, screenHeight: 800, language, timeZone: 'UTC', ...userAgentField(normalizeUserAgent(userAgentHeader)) }
}
