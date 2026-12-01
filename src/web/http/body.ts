// 요청 본문 읽기와 응답 쓰기 도우미.
import type { IncomingMessage, ServerResponse } from 'node:http'

export class BodyTooLargeError extends Error {}

// 본문 전체를 모은다. limit 를 넘으면 BodyTooLargeError(나머지는 읽어서 버리지 않고 연결을 끊게 둔다).
export async function readBody(req: IncomingMessage, limit: number): Promise<Uint8Array> {
    const declared = Number(req.headers['content-length'])
    if (Number.isFinite(declared) && declared > limit) {
        throw new BodyTooLargeError('본문이 너무 크다')
    }
    const chunks: Uint8Array[] = []
    let total = 0
    for await (const chunk of req) {
        const part = chunk as Uint8Array
        total += part.byteLength
        if (total > limit) {
            throw new BodyTooLargeError('본문이 너무 크다')
        }
        chunks.push(part)
    }
    const out = new Uint8Array(total)
    let offset = 0
    for (const part of chunks) {
        out.set(part, offset)
        offset += part.byteLength
    }
    return out
}

export class JsonBodyError extends Error {}

// JSON 본문을 읽는다. Content-Type 이 application/json 이 아니거나 JSON 이 아니면 JsonBodyError.
export async function readJson(req: IncomingMessage, limit: number): Promise<unknown> {
    const type = String(req.headers['content-type'] ?? '').toLowerCase()
    if (!type.startsWith('application/json')) {
        throw new JsonBodyError('Content-Type 이 application/json 이어야 한다')
    }
    const bytes = await readBody(req, limit)
    try {
        return JSON.parse(new TextDecoder().decode(bytes))
    } catch {
        throw new JsonBodyError('JSON 이 아니다')
    }
}

// 폼(application/x-www-form-urlencoded)을 읽는다.
export async function readForm(req: IncomingMessage, limit: number): Promise<URLSearchParams> {
    const type = String(req.headers['content-type'] ?? '').toLowerCase()
    if (!type.startsWith('application/x-www-form-urlencoded')) {
        throw new JsonBodyError('Content-Type 이 application/x-www-form-urlencoded 이어야 한다')
    }
    const bytes = await readBody(req, limit)
    return new URLSearchParams(new TextDecoder().decode(bytes))
}

export function sendJson(res: ServerResponse, status: number, body: unknown, headers: Record<string, string | string[]> = {}): void {
    const text = JSON.stringify(body)
    res.writeHead(status, {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        ...headers,
    })
    res.end(text)
}

export function sendHtml(res: ServerResponse, status: number, html: string, headers: Record<string, string | string[]> = {}): void {
    res.writeHead(status, {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        ...headers,
    })
    res.end(html)
}

export function sendText(res: ServerResponse, status: number, text: string, headers: Record<string, string | string[]> = {}): void {
    res.writeHead(status, {
        'content-type': 'text/plain; charset=utf-8',
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
        ...headers,
    })
    res.end(text)
}

export function redirect(res: ServerResponse, location: string, headers: Record<string, string | string[]> = {}): void {
    res.writeHead(303, { location, 'cache-control': 'no-store', ...headers })
    res.end()
}
