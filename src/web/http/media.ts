// 에셋·인레이를 내려 줄 때 쓰는 도우미: 확장자로 content-type 정하기, Range 머리 읽기.

const MEDIA_TYPES: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    avif: 'image/avif',
    svg: 'image/svg+xml',
    mp3: 'audio/mpeg',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    m4a: 'audio/mp4',
    mp4: 'video/mp4',
    webm: 'video/webm',
}

// 키의 확장자로 content-type 을 정한다. 모르는 확장자면 undefined.
export function mediaContentType(key: string): string | undefined {
    const dot = key.lastIndexOf('.')
    const slash = key.lastIndexOf('/')
    if (dot < 0 || dot < slash) {
        return undefined
    }
    const ext = key.slice(dot + 1).toLowerCase()
    return Object.prototype.hasOwnProperty.call(MEDIA_TYPES, ext) ? MEDIA_TYPES[ext] : undefined
}

export type RangeResult =
    // Range 를 무시하고 전체를 보낸다(머리가 없거나, 여러 구간이거나, 모양이 틀렸다)
    | { kind: 'none' }
    // 이 구간(양 끝 포함)을 206 으로 보낸다
    | { kind: 'range', start: number, end: number }
    // 맞출 수 없다(416)
    | { kind: 'unsatisfiable' }

// Range 머리 하나('bytes=a-b', 'bytes=a-', 'bytes=-n')를 읽는다.
export function parseRange(header: string | undefined, size: number): RangeResult {
    if (header === undefined) {
        return { kind: 'none' }
    }
    const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
    if (!match || (match[1] === '' && match[2] === '')) {
        return { kind: 'none' }
    }
    if (match[1] === '') {
        // 끝에서 n 바이트
        const suffix = Number(match[2])
        if (!Number.isSafeInteger(suffix)) {
            return { kind: 'none' }
        }
        if (suffix === 0 || size === 0) {
            return { kind: 'unsatisfiable' }
        }
        return { kind: 'range', start: Math.max(size - suffix, 0), end: size - 1 }
    }
    const start = Number(match[1])
    const end = match[2] === '' ? size - 1 : Number(match[2])
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || (match[2] !== '' && end < start)) {
        return { kind: 'none' }
    }
    if (start >= size) {
        return { kind: 'unsatisfiable' }
    }
    return { kind: 'range', start, end: Math.min(end, size - 1) }
}
