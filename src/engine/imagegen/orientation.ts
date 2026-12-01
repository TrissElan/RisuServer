import type { ImageOrientation } from '../contracts/imagegen'

// 원본: reference/src/ts/process/stableDiff.ts:958-980 (applyImageOrientation)
// 가로면 긴 변을 너비에, 세로면 긴 변을 높이에 둔다.
export function applyImageOrientation(width: number, height: number, orientation?: ImageOrientation) {
    if (!orientation) {
        return { height, width }
    }

    const longerEdge = Math.max(height, width)
    const shorterEdge = Math.min(height, width)

    if (orientation === 'landscape') {
        return {
            height: shorterEdge,
            width: longerEdge,
        }
    }

    return {
        height: longerEdge,
        width: shorterEdge,
    }
}
