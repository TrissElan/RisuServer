// 원본 Node 서버(reference/server/node/server.cjs)가 프록시로 요청을 대신 보낼 때 쓰던 규칙들. 순수 함수만 둔다.
import { isIP } from 'node:net'

// 원본: reference/server/node/server.cjs:92-93, 102
export const PROXY_STREAM_DEFAULT_TIMEOUT_MS = 600000
// 원본: reference/server/node/server.cjs:92-93, 102
export const PROXY_STREAM_MAX_TIMEOUT_MS = 3600000
// 원본: reference/server/node/server.cjs:92-93, 102
export const PROXY_STREAM_MAX_BODY_BASE64_BYTES = 8 * 1024 * 1024

// 원본: reference/server/node/server.cjs:229-235
export function normalizeProxyStreamTimeoutMs(timeoutMs: number): number {
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
        return PROXY_STREAM_DEFAULT_TIMEOUT_MS
    }
    const parsed = Math.max(1, Math.floor(timeoutMs))
    return Math.min(PROXY_STREAM_MAX_TIMEOUT_MS, parsed)
}

// 원본: reference/server/node/server.cjs:245-274
function isPrivateIPv4Host(hostname: string): boolean {
    const parts = hostname.split('.')
    if (parts.length !== 4) {
        return false
    }
    const octets = parts.map((part) => Number.parseInt(part, 10))
    if (octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)) {
        return false
    }
    const [a, b] = octets
    if (a === 10) {
        return true
    }
    if (a === 127) {
        return true
    }
    if (a === 0) {
        return true
    }
    if (a === 192 && b === 168) {
        return true
    }
    if (a === 172 && b >= 16 && b <= 31) {
        return true
    }
    if (a === 169 && b === 254) {
        return true
    }
    return false
}

// 원본: reference/server/node/server.cjs:276-305 (서버 쪽 판정. 브라우저 쪽 src/shared/net/localNetwork.ts 의 판정과 다르다)
export function isServerLocalNetworkHost(hostname: unknown): boolean {
    if (typeof hostname !== 'string' || hostname.trim() === '') {
        return false
    }

    const normalizedHost = hostname.toLowerCase().replace(/\.$/, '').split('%')[0]
    if (normalizedHost === 'localhost' || normalizedHost === '::1' || normalizedHost.endsWith('.local')) {
        return true
    }

    if (isIP(normalizedHost) === 4) {
        return isPrivateIPv4Host(normalizedHost)
    }

    if (isIP(normalizedHost) === 6) {
        if (normalizedHost.startsWith('::ffff:')) {
            const mapped = normalizedHost.substring(7)
            return isIP(mapped) === 4 && isPrivateIPv4Host(mapped)
        }
        if (normalizedHost.startsWith('fc') || normalizedHost.startsWith('fd')) {
            return true
        }
        if (/^fe[89ab]/.test(normalizedHost)) {
            return true
        }
        return normalizedHost === '::1'
    }

    return false
}

// 원본: reference/server/node/server.cjs:307-325. 사설망 http(s) 주소만 통과시키고 계정·암호 부분을 지운다. 아니면 null.
export function sanitizeTargetUrl(raw: unknown): string | null {
    if (typeof raw !== 'string' || raw.trim() === '') {
        return null
    }
    try {
        const parsed = new URL(raw)
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
            return null
        }
        if (!isServerLocalNetworkHost(parsed.hostname)) {
            return null
        }
        parsed.username = ''
        parsed.password = ''
        return parsed.toString()
    } catch {
        return null
    }
}

// 원본: reference/server/node/server.cjs:327-346. 문자열 값만 남기고 서버가 직접 정하는 헤더를 지운다(키는 소문자 그대로만 비교한다).
export function normalizeForwardHeaders(input: unknown): Record<string, string> {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
        return {}
    }
    const normalized: Record<string, string> = {}
    for (const [key, value] of Object.entries(input)) {
        if (typeof value === 'string') {
            normalized[key] = value
        }
    }
    delete normalized['risu-auth']
    delete normalized['risu-timeout-ms']
    delete normalized['host']
    delete normalized['connection']
    delete normalized['content-length']
    return normalized
}

// 원본: reference/server/node/server.cjs:348-357
export function normalizeProxyResponseHeaders(headers: Record<string, string | string[] | undefined> | undefined): Record<string, string> {
    const normalized: Record<string, string> = {}
    for (const [key, value] of Object.entries(headers || {})) {
        if (value === undefined) {
            continue
        }
        normalized[key.toLowerCase()] = Array.isArray(value) ? value.join(', ') : String(value)
    }
    return normalized
}

// 원본: reference/src/ts/network/proxyJobWs.ts:30-36
export function formatProxyStreamErrorMessage(status: number | undefined, message: string): string {
    const text = message ?? ''
    if (status === 504 || status === 524 || text.includes('Cloudflare') || text.includes('Gateway time-out') || text.includes('A timeout occurred')) {
        return `Cloudflare/origin timeout (${status ?? 'unknown'}). The origin server did not start sending response in time.`
    }
    return text || `Proxy stream failed (${status ?? 'unknown'})`
}

// 원본: reference/server/node/server.cjs:813-818, 881-886 (프록시가 응답 머리에서 지우는 것)
export function filterProxyResponseHeaders(upstream: Headers): Headers {
    const head = new Headers(upstream)
    head.delete('content-security-policy')
    head.delete('content-security-policy-report-only')
    head.delete('clear-site-data')
    head.delete('Cache-Control')
    head.delete('Content-Encoding')
    return head
}

// Express 기본 오류 쪽이 내던 응답(본문이 HTML). 원본 프록시가 오류를 넘길 때(next(err)) 브라우저가 받던 모양이다.
// 원본: reference/server/node/server.cjs:30-44, 844, 911 (next(err) 뒤 express 4.22.3 기본 오류 처리기가 돌려주는 HTML)
export function expressErrorResponse(status: number, message: string): Response {
    const escaped = message
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
    const html = '<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>Error</title>\n</head>\n<body>\n<pre>' + escaped + '</pre>\n</body>\n</html>\n'
    return new Response(html, {
        status,
        headers: {
            'x-powered-by': 'Express',
            'content-security-policy': "default-src 'none'",
            'x-content-type-options': 'nosniff',
            'content-type': 'text/html; charset=utf-8',
        },
    })
}

// express.json (strict) 가 본문을 읽고 JSON.stringify(req.body) 로 다시 쓰는 것과 같은 결과.
// 본문이 없으면 {} 가 된다. 객체나 배열이 아닌 JSON 은 서버가 400 으로 거절한다(null 을 돌려준다).
// 원본: reference/server/node/server.cjs:27 (express.json, body-parser 1.20.9 strict), 807 (JSON.stringify(req.body))
export function expressJsonRoundTrip(bodyText: string | undefined): string | null {
    if (bodyText === undefined || bodyText === '') {
        return '{}'
    }
    if (!/^[\x20\x09\x0a\x0d]*[[{]/.test(bodyText)) {
        return null
    }
    try {
        return JSON.stringify(JSON.parse(bodyText))
    } catch {
        return null
    }
}
