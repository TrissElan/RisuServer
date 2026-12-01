import { describe, expect, test } from 'vitest'
import { decodeBmp, MAX_IMAGE_PIXELS } from './bmp'

type Rgba = [number, number, number, number]

interface BmpSpec {
    header?: number
    width: number
    height: number
    bits: number
    comp?: number
    clrUsed?: number
    // R, G, B, A 순서
    masks?: number[]
    // [B, G, R]
    palette?: number[][]
    pixels: number[]
}

// 형식 규격의 오프셋 그대로 파일 바이트를 만든다.
function bmp(s: BmpSpec): Uint8Array {
    const H = s.header ?? 40
    const comp = s.comp ?? 0
    const masks = s.masks ?? []
    const extra = H === 40 && comp === 3 ? 12 : H === 40 && comp === 6 ? 16 : 0
    const entry = H === 12 ? 3 : 4
    const palette = s.palette ?? []
    const palBytes = palette.length * entry
    const offBits = 14 + H + extra + palBytes
    const out = new Uint8Array(offBits + s.pixels.length)
    const dv = new DataView(out.buffer)
    out[0] = 0x42
    out[1] = 0x4d
    dv.setUint32(2, out.length, true)
    dv.setUint32(10, offBits, true)
    dv.setUint32(14, H, true)
    if (H === 12) {
        dv.setUint16(18, s.width, true)
        dv.setUint16(20, s.height, true)
        dv.setUint16(22, 1, true)
        dv.setUint16(24, s.bits, true)
    } else {
        dv.setInt32(18, s.width, true)
        dv.setInt32(22, s.height, true)
        dv.setUint16(26, 1, true)
        dv.setUint16(28, s.bits, true)
        dv.setUint32(30, comp, true)
        dv.setUint32(46, s.clrUsed ?? 0, true)
        if (H >= 52) {
            for (let i = 0; i < Math.min(masks.length, H >= 56 ? 4 : 3); i++) dv.setUint32(14 + 40 + i * 4, masks[i] as number, true)
        }
    }
    if (extra > 0) {
        for (let i = 0; i < extra / 4; i++) dv.setUint32(14 + H + i * 4, (masks[i] ?? 0) as number, true)
    }
    palette.forEach((p, i) => {
        const o = 14 + H + extra + i * entry
        out[o] = p[0] as number
        out[o + 1] = p[1] as number
        out[o + 2] = p[2] as number
    })
    out.set(s.pixels, offBits)
    return out
}

function at(img: { width: number; data: Uint8Array }, x: number, y: number): Rgba {
    const i = (y * img.width + x) * 4
    return [img.data[i] as number, img.data[i + 1] as number, img.data[i + 2] as number, img.data[i + 3] as number]
}

const CLEAR: Rgba = [0, 0, 0, 0]
const redBlue = [
    [0, 0, 255],
    [255, 0, 0],
]

describe('decodeBmp 픽셀', () => {
    test('T1 24비트 2x2', () => {
        const file = bmp({ width: 2, height: 2, bits: 24, pixels: [0, 0, 0xff, 0xff, 0, 0, 0, 0, 0, 0xff, 0, 0xff, 0xff, 0xff, 0, 0] })
        expect(file.length).toBe(70)
        expect(new DataView(file.buffer).getUint32(10, true)).toBe(54)
        const img = decodeBmp(file)
        expect([img.width, img.height, img.data.length]).toEqual([2, 2, 16])
        expect(at(img, 0, 0)).toEqual([0, 255, 0, 255])
        expect(at(img, 1, 0)).toEqual([255, 255, 255, 255])
        expect(at(img, 0, 1)).toEqual([255, 0, 0, 255])
        expect(at(img, 1, 1)).toEqual([0, 0, 255, 255])
    })

    test('T2 위에서 아래 24비트', () => {
        const img = decodeBmp(bmp({ width: 1, height: -2, bits: 24, pixels: [0, 0, 0xff, 0, 0xff, 0, 0, 0] }))
        expect(at(img, 0, 0)).toEqual([255, 0, 0, 255])
        expect(at(img, 0, 1)).toEqual([0, 0, 255, 255])
    })

    test('T3 32비트 압축 0 알파', () => {
        const img = decodeBmp(bmp({ width: 2, height: 1, bits: 32, pixels: [0x0a, 0x14, 0x1e, 0x80, 0x28, 0x32, 0x3c, 0x00] }))
        expect(at(img, 0, 0)).toEqual([30, 20, 10, 128])
        expect(at(img, 1, 0)).toEqual(CLEAR)
    })

    test('T4 알파가 전부 0 이면 불투명', () => {
        const img = decodeBmp(bmp({ width: 1, height: 1, bits: 32, pixels: [1, 2, 3, 0] }))
        expect(at(img, 0, 0)).toEqual([3, 2, 1, 255])
    })

    test('T5 8비트 팔레트, 범위 밖 번호는 검정', () => {
        const img = decodeBmp(bmp({ width: 4, height: 1, bits: 8, clrUsed: 2, palette: [[0, 0, 255], [255, 0, 0]], pixels: [1, 0, 1, 5] }))
        expect(at(img, 0, 0)).toEqual([0, 0, 255, 255])
        expect(at(img, 1, 0)).toEqual([255, 0, 0, 255])
        expect(at(img, 2, 0)).toEqual([0, 0, 255, 255])
        expect(at(img, 3, 0)).toEqual([0, 0, 0, 255])
    })

    test('T6 1비트', () => {
        const img = decodeBmp(bmp({ width: 3, height: 1, bits: 1, palette: [[0, 0, 0], [255, 255, 255]], pixels: [0xa0, 0, 0, 0] }))
        expect(at(img, 0, 0)).toEqual([255, 255, 255, 255])
        expect(at(img, 1, 0)).toEqual([0, 0, 0, 255])
        expect(at(img, 2, 0)).toEqual([255, 255, 255, 255])
    })

    test('T7 4비트', () => {
        const img = decodeBmp(bmp({ width: 3, height: 1, bits: 4, clrUsed: 3, palette: [[0, 0, 255], [0, 255, 0], [255, 0, 0]], pixels: [0x12, 0, 0, 0] }))
        expect(at(img, 0, 0)).toEqual([0, 255, 0, 255])
        expect(at(img, 1, 0)).toEqual([0, 0, 255, 255])
        expect(at(img, 2, 0)).toEqual([255, 0, 0, 255])
    })

    test('T8 16비트 압축 0 (5-5-5)', () => {
        const img = decodeBmp(bmp({ width: 2, height: 1, bits: 16, pixels: [0x00, 0x7c, 0x01, 0x00] }))
        expect(at(img, 0, 0)).toEqual([255, 0, 0, 255])
        expect(at(img, 1, 0)).toEqual([0, 0, 8, 255])
    })

    test('T9 16비트 압축 3 (5-6-5)', () => {
        const file = bmp({ width: 2, height: 1, bits: 16, comp: 3, masks: [0xf800, 0x07e0, 0x001f], pixels: [0xe0, 0x07, 0x20, 0x00] })
        expect(new DataView(file.buffer).getUint32(10, true)).toBe(66)
        const img = decodeBmp(file)
        expect(at(img, 0, 0)).toEqual([0, 255, 0, 255])
        expect(at(img, 1, 0)).toEqual([0, 4, 0, 255])
    })

    test('T10 H108 32비트 압축 3 알파', () => {
        const file = bmp({ header: 108, width: 1, height: 1, bits: 32, comp: 3, masks: [0x00ff0000, 0x0000ff00, 0x000000ff, 0xff000000], pixels: [0x11, 0x22, 0x33, 0x80] })
        expect(new DataView(file.buffer).getUint32(10, true)).toBe(122)
        expect(at(decodeBmp(file), 0, 0)).toEqual([51, 34, 17, 128])
    })

    test('T11 OS/2 머리 24비트', () => {
        const file = bmp({ header: 12, width: 2, height: 1, bits: 24, pixels: [0, 0, 0xff, 0, 0xff, 0, 0, 0] })
        expect(new DataView(file.buffer).getUint32(10, true)).toBe(26)
        const img = decodeBmp(file)
        expect(at(img, 0, 0)).toEqual([255, 0, 0, 255])
        expect(at(img, 1, 0)).toEqual([0, 255, 0, 255])
    })

    test('T12 OS/2 머리 8비트(팔레트 3바이트)', () => {
        const file = bmp({ header: 12, width: 2, height: 1, bits: 8, palette: redBlue, pixels: [1, 0, 0, 0] })
        expect(new DataView(file.buffer).getUint32(10, true)).toBe(32)
        const img = decodeBmp(file)
        expect(at(img, 0, 0)).toEqual([0, 0, 255, 255])
        expect(at(img, 1, 0)).toEqual([255, 0, 0, 255])
    })
})

describe('decodeBmp RLE', () => {
    const pal = [[0, 0, 255], [255, 0, 0]]

    test('T13 RLE8 반복·줄 끝·절대 모드', () => {
        const img = decodeBmp(bmp({ width: 4, height: 2, bits: 8, comp: 1, palette: pal, pixels: [3, 1, 0, 0, 0, 3, 0, 1, 0, 0, 0, 1] }))
        const red: Rgba = [255, 0, 0, 255]
        const blue: Rgba = [0, 0, 255, 255]
        expect([0, 1, 2, 3].map((x) => at(img, x, 0))).toEqual([red, blue, red, CLEAR])
        expect([0, 1, 2, 3].map((x) => at(img, x, 1))).toEqual([blue, blue, blue, CLEAR])
    })

    test('T14 RLE8 이동', () => {
        const img = decodeBmp(bmp({ width: 3, height: 2, bits: 8, comp: 1, palette: pal, pixels: [0, 2, 1, 1, 1, 1, 0, 1] }))
        expect(at(img, 1, 0)).toEqual([0, 0, 255, 255])
        const others: Rgba[] = []
        for (let y = 0; y < 2; y++) for (let x = 0; x < 3; x++) if (!(x === 1 && y === 0)) others.push(at(img, x, y))
        expect(others).toEqual([CLEAR, CLEAR, CLEAR, CLEAR, CLEAR])
    })

    test('T15 RLE4', () => {
        const img = decodeBmp(
            bmp({ width: 4, height: 1, bits: 4, comp: 2, palette: [[0, 0, 255], [0, 255, 0], [255, 0, 0]], pixels: [4, 0x12, 0, 1] }),
        )
        const green: Rgba = [0, 255, 0, 255]
        const blue: Rgba = [0, 0, 255, 255]
        expect([0, 1, 2, 3].map((x) => at(img, x, 0))).toEqual([green, blue, green, blue])
    })
})

describe('decodeBmp 오류', () => {
    const t1 = bmp({ width: 2, height: 2, bits: 24, pixels: [0, 0, 0xff, 0xff, 0, 0, 0, 0, 0, 0xff, 0, 0xff, 0xff, 0xff, 0, 0] })
    const pal256 = Array.from({ length: 256 }, () => [0, 0, 0])
    const pal2 = [[0, 0, 255], [255, 0, 0]]

    test('MAX_IMAGE_PIXELS 값', () => {
        expect(MAX_IMAGE_PIXELS).toBe(0x3fff * 0x3fff)
    })

    test.each<[string, () => Uint8Array, RegExp]>([
        ['BM + 0 14개', () => Uint8Array.from([0x42, 0x4d, ...new Array<number>(14).fill(0)]), /읽을 바이트가 모자랍니다\(머리 크기\)/],
        ['잘린 파일', () => t1.subarray(0, t1.length - 1), /픽셀 데이터가 모자랍니다/],
        ['가로 0', () => bmp({ width: 0, height: 1, bits: 24, pixels: [0, 0, 0, 0] }), /가로나 세로가 0 입니다/],
        ['세로 0', () => bmp({ width: 1, height: 0, bits: 24, pixels: [0, 0, 0, 0] }), /가로나 세로가 0 입니다/],
        ['가로 -1', () => bmp({ width: -1, height: 1, bits: 24, pixels: [0, 0, 0, 0] }), /가로나 세로가 0 입니다/],
        ['가로 65536', () => bmp({ width: 65536, height: 1, bits: 24, pixels: [0, 0, 0, 0] }), /가로나 세로가 너무 큽니다/],
        ['픽셀 상한', () => bmp({ width: 20000, height: 20000, bits: 8, comp: 1, palette: pal256, pixels: [0, 1] }), /픽셀 수가 상한을 넘습니다/],
        ['비트 수 7', () => bmp({ width: 1, height: 1, bits: 7, pixels: [0, 0, 0, 0] }), /압축\/비트 수 조합 0\/7/],
        ['압축 1 + 24비트', () => bmp({ width: 1, height: 1, bits: 24, comp: 1, pixels: [0, 1] }), /조합 1\/24/],
        ['압축 4', () => bmp({ width: 1, height: 1, bits: 24, comp: 4, pixels: [0, 0, 0, 0] }), /조합 4\/24/],
        ['RLE8 세로 -2', () => bmp({ width: 1, height: -2, bits: 8, comp: 1, palette: pal2, pixels: [0, 1] }), /RLE 는 아래에서 위 순서의 일반 BMP 만 받습니다/],
        ['머리 크기 20', () => bmp({ header: 20, width: 1, height: 1, bits: 24, pixels: new Array<number>(16).fill(0) }), /지원하지 않는 머리 크기 20/],
        ['RLE8 끝 표시 없음', () => bmp({ width: 4, height: 2, bits: 8, comp: 1, palette: pal2, pixels: [1, 1] }), /그림 끝 표시 없이 끝났습니다/],
        ['마스크 겹침', () => bmp({ width: 1, height: 1, bits: 16, comp: 3, masks: [0xf800, 0xf800, 0x001f], pixels: [0, 0, 0, 0] }), /마스크끼리 겹칩니다/],
    ])('%s', (_name, make, re) => {
        const bytes = make()
        expect(() => decodeBmp(bytes)).toThrow(re)
    })
})
