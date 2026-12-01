import type { ImageSize } from '../../ports/image'

export interface Rect {
    left: number
    top: number
    width: number
    height: number
}

// 원본: reference/src/ts/media/compressImage/lossyCompression.ts:14-24
export function lossyTargetSize(w: number, h: number): ImageSize {
    if (w > 3000 || h > 3000) {
        const aspect = w / h
        if (w > h) {
            return { width: 3000, height: Math.round(3000 / aspect) }
        }
        return { width: Math.round(3000 * aspect), height: 3000 }
    }
    return { width: w, height: h }
}

// 원본: reference/src/ts/process/files/inlays.ts:92-103
export function inlayTargetSize(w: number, h: number): ImageSize {
    if (w * h > 1024 * 1024) {
        const s = Math.sqrt((1024 * 1024) / (w * h))
        return { width: Math.floor(w * s), height: Math.floor(h * s) }
    }
    return { width: w, height: h }
}

// 원본: reference/src/ts/process/stableDiff.ts:285-290
// 원본의 x, y 는 .5 가 될 수 있다. 정수로 내리는 것은 서버판 결정이다.
export function letterboxRect(w: number, h: number, size: number): Rect {
    const scale = Math.min(size / w, size / h)
    const width = Math.floor(w * scale)
    const height = Math.floor(h * scale)
    return {
        left: Math.floor((size - width) / 2),
        top: Math.floor((size - height) / 2),
        width,
        height,
    }
}

// 원본: reference/src/ts/characters.ts:766-786
// 원본은 소수 좌표로 늘려 그린다. 칸 경계를 반올림하는 것은 서버판 결정이다.
// n=0 이면 원본은 numRows 가 NaN 이라 아무것도 그리지 않는다.
export function gridCells(n: number, size: number): Rect[] {
    if (n <= 0) return []
    const numCols = Math.ceil(Math.sqrt(n))
    const numRows = Math.ceil(n / numCols)
    const cw = size / numCols
    const ch = size / numRows
    const cells: Rect[] = []
    for (let i = 0; i < n; i++) {
        const col = i % numCols
        const row = Math.floor(i / numCols)
        const left = Math.round(col * cw)
        const top = Math.round(row * ch)
        cells.push({
            left,
            top,
            width: Math.round((col + 1) * cw) - left,
            height: Math.round((row + 1) * ch) - top,
        })
    }
    return cells
}
