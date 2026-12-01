import { decodeIcoDib, type RgbaImage } from './bmp'

export type IcoImage = { kind: 'png'; data: Uint8Array } | { kind: 'rgba'; image: RgbaImage }

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

// 00 00 01 00(아이콘) 또는 00 00 02 00(커서)로 시작하는지. 원본: 없음(Chromium 의 형식 알아보기, 추정)
export function isIco(bytes: Uint8Array): boolean {
    return (
        bytes.length >= 4 &&
        bytes[0] === 0 &&
        bytes[1] === 0 &&
        (bytes[2] === 1 || bytes[2] === 2) &&
        bytes[3] === 0
    )
}

interface IcoEntry {
    width: number
    height: number
    bits: number
    size: number
    offset: number
}

// 고르기(추정: Chromium 은 넓이 가로*세로가 큰 것, 같으면 비트 수가 큰 것을 첫 프레임으로 쓴다. 그래도 같으면 앞의 것).
// 비트 수 0 이고 색 수 c>0 이면 비트 수 = (c-1) 의 비트 길이(추정: Chromium). 커서는 비트 수를 0 으로 본다(추정).
// 고른 항목을 못 풀면 다른 항목으로 넘어가지 않고 오류(추정).
// 원본: 없음(브라우저가 하던 일)
export function decodeIco(bytes: Uint8Array): IcoImage {
    if (bytes.length < 6) throw new Error('ICO: 머리가 모자랍니다')
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const reserved = dv.getUint16(0, true)
    const type = dv.getUint16(2, true)
    const count = dv.getUint16(4, true)
    if (reserved !== 0) throw new Error('ICO: 예약 값이 0 이 아닙니다')
    if (type !== 1 && type !== 2) throw new Error('ICO: 종류가 아이콘·커서가 아닙니다')
    if (count < 1) throw new Error('ICO: 항목이 없습니다')
    if (6 + 16 * count > bytes.length) throw new Error('ICO: 디렉터리가 잘렸습니다')

    let best: IcoEntry | null = null
    for (let i = 0; i < count; i++) {
        const o = 6 + 16 * i
        const w = (bytes[o] as number) || 256
        const h = (bytes[o + 1] as number) || 256
        const colors = bytes[o + 2] as number
        let bits = type === 2 ? 0 : dv.getUint16(o + 6, true)
        if (bits === 0 && colors > 0) bits = 32 - Math.clz32(colors - 1)
        const entry: IcoEntry = { width: w, height: h, bits, size: dv.getUint32(o + 8, true), offset: dv.getUint32(o + 12, true) }
        if (best === null) {
            best = entry
            continue
        }
        const area = entry.width * entry.height
        const bestArea = best.width * best.height
        if (area > bestArea || (area === bestArea && entry.bits > best.bits)) best = entry
    }
    if (best === null) throw new Error('ICO: 항목이 없습니다')
    if (best.size === 0 || best.offset + best.size > bytes.length) throw new Error('ICO: 항목 위치나 크기가 맞지 않습니다')
    const piece = bytes.subarray(best.offset, best.offset + best.size)
    if (piece.length >= 8 && PNG_SIGNATURE.every((v, i) => piece[i] === v)) {
        return { kind: 'png', data: piece }
    }
    return { kind: 'rgba', image: decodeIcoDib(piece) }
}
