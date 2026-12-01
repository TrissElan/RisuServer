// 정적 파일. 폴더 하나를 뿌리로 정하고, 경로가 뿌리 밖을 가리키는 요청(.., 절대 경로, 심볼릭 링크 따위)은 거절한다.
import { createReadStream } from 'node:fs'
import { promises as fs } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'

const MIME: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.txt': 'text/plain; charset=utf-8',
    '.map': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.avif': 'image/avif',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
    '.ttf': 'font/ttf',
    '.otf': 'font/otf',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.wasm': 'application/wasm',
    '.7z': 'application/x-7z-compressed',
    '.zip': 'application/zip',
}

export function mimeTypeFor(file: string): string {
    return MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream'
}

// url 경로(앞의 prefix 를 뺀 나머지)를 root 안의 실제 파일 경로로 바꾼다. 밖을 가리키거나 파일이 아니면 null.
export async function resolveStaticFile(root: string, relativeUrlPath: string): Promise<{ file: string, size: number, mtimeMs: number } | null> {
    let decoded: string
    try {
        decoded = decodeURIComponent(relativeUrlPath)
    } catch {
        return null
    }
    if (decoded.includes('\0') || decoded.includes('\\')) {
        return null
    }
    const segments = decoded.split('/').filter((s) => s !== '')
    if (segments.length === 0) {
        return null
    }
    for (const segment of segments) {
        // '..' 과 '.', 그리고 Windows 의 드라이브·스트림 표기(':')를 막는다.
        if (segment === '..' || segment === '.' || segment.includes(':')) {
            return null
        }
    }
    const absRoot = path.resolve(root)
    const candidate = path.resolve(absRoot, ...segments)
    const relative = path.relative(absRoot, candidate)
    if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) {
        return null
    }
    try {
        const [realRoot, realFile] = await Promise.all([fs.realpath(absRoot), fs.realpath(candidate)])
        const realRelative = path.relative(realRoot, realFile)
        if (realRelative === '' || realRelative.startsWith('..') || path.isAbsolute(realRelative)) {
            return null
        }
        const stat = await fs.stat(realFile)
        if (!stat.isFile()) {
            return null
        }
        return { file: realFile, size: stat.size, mtimeMs: stat.mtimeMs }
    } catch {
        return null
    }
}

// 경로가 정해진 파일 하나(예: 빌드한 CSS)의 정보. 파일이 아니거나 없으면 null
export async function statStaticFile(file: string): Promise<{ file: string, size: number, mtimeMs: number } | null> {
    try {
        const stat = await fs.stat(file)
        return stat.isFile() ? { file, size: stat.size, mtimeMs: stat.mtimeMs } : null
    } catch {
        return null
    }
}

export interface StaticOptions {
    cacheControl: string
}

// 파일 하나를 보낸다. GET 과 HEAD 만 받는다.
export function sendStaticFile(req: IncomingMessage, res: ServerResponse, found: { file: string, size: number, mtimeMs: number }, options: StaticOptions): void {
    const etag = `W/"${found.size.toString(16)}-${Math.floor(found.mtimeMs).toString(16)}"`
    const headers: Record<string, string> = {
        'content-type': mimeTypeFor(found.file),
        'cache-control': options.cacheControl,
        etag,
        'x-content-type-options': 'nosniff',
    }
    if (req.headers['if-none-match'] === etag) {
        res.writeHead(304, headers)
        res.end()
        return
    }
    headers['content-length'] = String(found.size)
    res.writeHead(200, headers)
    if (req.method === 'HEAD') {
        res.end()
        return
    }
    const stream = createReadStream(found.file)
    stream.on('error', () => {
        res.destroy()
    })
    stream.pipe(res)
}
