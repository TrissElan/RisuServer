import sharp, { type Sharp } from 'sharp'
import { describe, expect, test } from 'vitest'
import type { CardImageProcessor } from '../../formats/card/common/interfaces'
import { getImageType } from '../../shared/imageType'
import { createSharpImageProcessor } from './sharpImageProcessor'

type Rgba = [number, number, number, number]

const SLOW = 30000

function solidRaw(w: number, h: number, c: Rgba): Buffer {
    const buf = Buffer.alloc(w * h * 4)
    for (let i = 0; i < w * h; i++) {
        buf[i * 4] = c[0]
        buf[i * 4 + 1] = c[1]
        buf[i * 4 + 2] = c[2]
        buf[i * 4 + 3] = c[3]
    }
    return buf
}

function base(w: number, h: number, c: Rgba): Sharp {
    return sharp(solidRaw(w, h, c), { raw: { width: w, height: h, channels: 4 } })
}

async function png(w: number, h: number, c: Rgba): Promise<Uint8Array> {
    return new Uint8Array(await base(w, h, c).png().toBuffer())
}

async function readPixels(out: Uint8Array) {
    const { data, info } = await sharp(out).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    const at = (x: number, y: number): Rgba => {
        const i = (y * info.width + x) * 4
        return [data[i]!, data[i + 1]!, data[i + 2]!, data[i + 3]!]
    }
    return { data, info, at }
}

const garbage = Uint8Array.of(1, 2, 3)
const bmpLike = Uint8Array.from([0x42, 0x4d, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])

describe('타입 맞춤과 떼어 쓰기', () => {
    test('CardImageProcessor 의 두 메서드에 그대로 넘길 수 있다', () => {
        const _p: Pick<CardImageProcessor, 'reencodeImage' | 'reencodeJpeg'> = createSharpImageProcessor()
        expect(_p).toBeTruthy()
    })

    test('메서드를 떼어 불러도 동작한다', async () => {
        const { reencodeImage } = createSharpImageProcessor()
        const jpg = new Uint8Array(await base(4, 4, [10, 20, 30, 255]).jpeg().toBuffer())
        const out = await reencodeImage(jpg)
        expect(getImageType(out)).toBe('PNG')
    })
})

describe('reencodeImage', () => {
    const p = createSharpImageProcessor()

    test('PNG 입력은 같은 참조로 돌려준다', async () => {
        const input = await png(10, 10, [1, 2, 3, 255])
        expect(await p.reencodeImage(input)).toBe(input)
    })

    test('JPEG 는 같은 크기 PNG', async () => {
        const jpg = new Uint8Array(await base(30, 20, [200, 10, 10, 255]).jpeg().toBuffer())
        const out = await p.reencodeImage(jpg)
        expect(getImageType(out)).toBe('PNG')
        const meta = await sharp(out).metadata()
        expect([meta.width, meta.height]).toEqual([30, 20])
    })

    test('투명 WEBP 는 투명을 유지한 PNG', async () => {
        const raw = solidRaw(10, 10, [0, 0, 0, 0])
        raw[(5 * 10 + 5) * 4] = 255
        raw[(5 * 10 + 5) * 4 + 3] = 255
        const webp = new Uint8Array(
            await sharp(raw, { raw: { width: 10, height: 10, channels: 4 } })
                .webp({ lossless: true })
                .toBuffer(),
        )
        const out = await p.reencodeImage(webp)
        expect(getImageType(out)).toBe('PNG')
        const px = await readPixels(out)
        expect(px.at(0, 0)[3]).toBe(0)
        expect(px.at(5, 5)).toEqual([255, 0, 0, 255])
    })

    test('EXIF 방향 6 은 가로세로가 바뀐다', async () => {
        const jpg = new Uint8Array(await base(30, 20, [9, 9, 9, 255]).jpeg().withMetadata({ orientation: 6 }).toBuffer())
        const out = await p.reencodeImage(jpg)
        const meta = await sharp(out).metadata()
        expect([meta.width, meta.height]).toEqual([20, 30])
    })

    test('읽을 수 없으면 reject', async () => {
        await expect(p.reencodeImage(garbage)).rejects.toThrow()
    })

    test('깨진 BMP 는 reject', async () => {
        await expect(p.reencodeImage(bmpLike)).rejects.toThrow()
    })
})

describe('reencodeJpeg', () => {
    const p = createSharpImageProcessor()

    test('완전 투명은 검은 바탕', async () => {
        const out = await p.reencodeJpeg(await png(8, 8, [255, 255, 255, 0]))
        expect(getImageType(out)).toBe('JPEG')
        const px = await readPixels(out)
        expect([px.info.width, px.info.height]).toEqual([8, 8])
        for (let i = 0; i < 64; i++) {
            expect(px.data[i * 4]!).toBeLessThanOrEqual(3)
            expect(px.data[i * 4 + 1]!).toBeLessThanOrEqual(3)
            expect(px.data[i * 4 + 2]!).toBeLessThanOrEqual(3)
        }
    })

    test('반투명 빨강은 검정 위에 섞인다', async () => {
        const out = await p.reencodeJpeg(await png(8, 8, [255, 0, 0, 128]))
        const [r, g, b] = (await readPixels(out)).at(4, 4)
        expect(Math.abs(r - 128)).toBeLessThanOrEqual(8)
        expect(g).toBeLessThanOrEqual(8)
        expect(b).toBeLessThanOrEqual(8)
    })

    test('읽을 수 없으면 reject', async () => {
        await expect(p.reencodeJpeg(garbage)).rejects.toThrow()
    })
})

describe('encodeJpeg', () => {
    const p = createSharpImageProcessor()

    test('가로세로를 주면 비율을 무시하고 늘린다', async () => {
        const out = await p.encodeJpeg(await png(100, 60, [10, 200, 10, 255]), { quality: 70, width: 48, height: 48 })
        expect(getImageType(out)).toBe('JPEG')
        const meta = await sharp(out).metadata()
        expect([meta.width, meta.height]).toEqual([48, 48])
    })

    test('가로세로가 없으면 같은 크기', async () => {
        const out = await p.encodeJpeg(await png(100, 60, [10, 200, 10, 255]), { quality: 60 })
        const meta = await sharp(out).metadata()
        expect([meta.width, meta.height]).toEqual([100, 60])
    })
})

describe('lossyCompress', () => {
    const p = createSharpImageProcessor()

    test.each([
        [4000, 2000, 3000, 1500],
        [2000, 4000, 1500, 3000],
        [3000, 3000, 3000, 3000],
    ])(
        '%ix%i -> WEBP %ix%i',
        async (w, h, ew, eh) => {
            const out = await p.lossyCompress(await png(w, h, [30, 60, 90, 255]))
            expect(getImageType(out)).toBe('WEBP')
            const meta = await sharp(out).metadata()
            expect([meta.width, meta.height]).toEqual([ew, eh])
        },
        SLOW,
    )

    test(
        '10000x1 은 높이가 0 이 되어 빈 배열',
        async () => {
            const out = await p.lossyCompress(await png(10000, 1, [30, 60, 90, 255]))
            expect(out.length).toBe(0)
        },
        SLOW,
    )

    test('투명 PNG 는 알파를 유지한 WEBP', async () => {
        const out = await p.lossyCompress(await png(20, 20, [0, 0, 0, 0]))
        expect(getImageType(out)).toBe('WEBP')
        expect((await sharp(out).metadata()).hasAlpha).toBe(true)
    })

    test('작은 JPEG 는 같은 크기 WEBP', async () => {
        const jpg = new Uint8Array(await base(20, 10, [100, 100, 100, 255]).jpeg().toBuffer())
        const out = await p.lossyCompress(jpg)
        expect(getImageType(out)).toBe('WEBP')
        const meta = await sharp(out).metadata()
        expect([meta.width, meta.height]).toEqual([20, 10])
    })

    test('읽을 수 없으면 reject', async () => {
        await expect(p.lossyCompress(garbage)).rejects.toThrow()
    })
})

describe('toInlayImage', () => {
    const p = createSharpImageProcessor()

    test('1024*1024 이하면 크기 그대로', async () => {
        const jpg = new Uint8Array(await base(200, 100, [100, 50, 20, 255]).jpeg().toBuffer())
        const r = await p.toInlayImage(jpg)
        expect([r.width, r.height]).toEqual([200, 100])
        expect(r.png).not.toBeNull()
        expect(getImageType(r.png!)).toBe('PNG')
        const meta = await sharp(r.png!).metadata()
        expect([meta.width, meta.height]).toEqual([200, 100])
    })

    test(
        '2048x2048 은 1024x1024',
        async () => {
            const r = await p.toInlayImage(await png(2048, 2048, [1, 2, 3, 255]))
            expect([r.width, r.height]).toEqual([1024, 1024])
            const meta = await sharp(r.png!).metadata()
            expect([meta.width, meta.height]).toEqual([1024, 1024])
        },
        SLOW,
    )

    test(
        '3000x1000 은 1773x591',
        async () => {
            const r = await p.toInlayImage(await png(3000, 1000, [1, 2, 3, 255]))
            expect([r.width, r.height]).toEqual([1773, 591])
            const meta = await sharp(r.png!).metadata()
            expect([meta.width, meta.height]).toEqual([1773, 591])
        },
        SLOW,
    )

    test('16비트 PNG 는 8비트로 내보낸다', async () => {
        const input = new Uint8Array(await base(10, 10, [1, 2, 3, 255]).toColourspace('rgb16').png().toBuffer())
        expect((await sharp(input).metadata()).depth).toBe('ushort')
        const r = await p.toInlayImage(input)
        expect((await sharp(r.png!).metadata()).depth).toBe('uchar')
    })

    test('읽을 수 없으면 reject', async () => {
        await expect(p.toInlayImage(garbage)).rejects.toThrow()
    })
})

describe('fitSquareOnBlack', () => {
    const p = createSharpImageProcessor()

    test(
        '200x100 흰색은 1472 정사각형 가운데에 놓인다',
        async () => {
            const out = await p.fitSquareOnBlack(await png(200, 100, [255, 255, 255, 255]), 1472)
            expect(getImageType(out)).toBe('PNG')
            const px = await readPixels(out)
            expect([px.info.width, px.info.height]).toEqual([1472, 1472])
            expect(px.at(700, 200).slice(0, 3)).toEqual([0, 0, 0])
            expect(px.at(700, 1300).slice(0, 3)).toEqual([0, 0, 0])
            expect(px.at(700, 700).slice(0, 3)).toEqual([255, 255, 255])
        },
        SLOW,
    )

    test('완전 투명 입력은 불투명 검정', async () => {
        const out = await p.fitSquareOnBlack(await png(10, 10, [255, 0, 0, 0]), 64)
        const px = await readPixels(out)
        for (let i = 0; i < 64 * 64; i++) {
            expect([px.data[i * 4], px.data[i * 4 + 1], px.data[i * 4 + 2], px.data[i * 4 + 3]]).toEqual([0, 0, 0, 255])
        }
    })

    test('읽을 수 없으면 reject', async () => {
        await expect(p.fitSquareOnBlack(garbage, 64)).rejects.toThrow()
    })
})

describe('gridPng', () => {
    const p = createSharpImageProcessor()
    const red: Rgba = [255, 0, 0, 255]
    const green: Rgba = [0, 255, 0, 255]
    const blue: Rgba = [0, 0, 255, 255]

    test('0개는 투명한 256x256', async () => {
        const out = await p.gridPng([], 256)
        expect(getImageType(out)).toBe('PNG')
        const px = await readPixels(out)
        expect([px.info.width, px.info.height]).toEqual([256, 256])
        for (let i = 0; i < 256 * 256; i++) expect(px.data[i * 4 + 3]).toBe(0)
    })

    test('1개', async () => {
        const out = await p.gridPng([await png(10, 10, red)], 256)
        expect((await readPixels(out)).at(128, 128)).toEqual(red)
    })

    test('2개', async () => {
        const out = await p.gridPng([await png(10, 10, red), await png(10, 10, blue)], 256)
        const px = await readPixels(out)
        expect(px.at(64, 128)).toEqual(red)
        expect(px.at(192, 128)).toEqual(blue)
    })

    test('3개', async () => {
        const out = await p.gridPng([await png(10, 10, red), await png(10, 10, green), await png(10, 10, blue)], 256)
        const px = await readPixels(out)
        expect(px.at(64, 64)).toEqual(red)
        expect(px.at(192, 64)).toEqual(green)
        expect(px.at(64, 192)).toEqual(blue)
        expect(px.at(192, 192)[3]).toBe(0)
    })

    test('하나라도 읽을 수 없으면 reject', async () => {
        await expect(p.gridPng([await png(10, 10, red), garbage], 256)).rejects.toThrow()
    })
})

describe('solidColorPng', () => {
    test('256x256 단색', async () => {
        const p = createSharpImageProcessor()
        const out = await p.solidColorPng(256, 256, { r: 100, g: 116, b: 139 })
        expect(getImageType(out)).toBe('PNG')
        const px = await readPixels(out)
        expect([px.info.width, px.info.height]).toEqual([256, 256])
        for (let i = 0; i < 256 * 256; i++) {
            expect([px.data[i * 4], px.data[i * 4 + 1], px.data[i * 4 + 2], px.data[i * 4 + 3]]).toEqual([100, 116, 139, 255])
        }
    })
})

describe('getSize', () => {
    const p = createSharpImageProcessor()

    test('PNG', async () => {
        expect(await p.getSize(await png(30, 20, [1, 2, 3, 255]))).toEqual({ width: 30, height: 20 })
    })

    test('EXIF 방향 6 은 가로세로가 바뀐다', async () => {
        const jpg = new Uint8Array(await base(30, 20, [9, 9, 9, 255]).jpeg().withMetadata({ orientation: 6 }).toBuffer())
        expect(await p.getSize(jpg)).toEqual({ width: 20, height: 30 })
    })

    test('두 장짜리 GIF 는 한 장 크기', async () => {
        const frames = [await png(10, 7, [255, 0, 0, 255]), await png(10, 7, [0, 0, 255, 255])]
        const gif = new Uint8Array(await sharp(frames, { join: { animated: true } }).gif().toBuffer())
        expect(getImageType(gif)).toBe('GIF')
        expect((await sharp(gif, { pages: -1 }).metadata()).pages).toBe(2)
        expect(await p.getSize(gif)).toEqual({ width: 10, height: 7 })
    })

    test('읽을 수 없으면 reject', async () => {
        await expect(p.getSize(garbage)).rejects.toThrow()
    })
})

// 형식 규격 계산값(BMP 24비트 2x2, 파일 70바이트, 시작 54)
const BMP_T1 = Uint8Array.from(
    [
        '424d 46000000 00000000 36000000',
        '28000000 02000000 02000000 0100 1800 00000000 10000000 00000000 00000000 00000000 00000000',
        '0000ffff00000000 00ff00ffffff0000',
    ]
        .join('')
        .replace(/ /g, '')
        .match(/../g)!
        .map((h) => parseInt(h, 16)),
)

function icoOf(entries: { w: number; h: number; bits: number; data: Uint8Array }[]): Uint8Array {
    const dirEnd = 6 + 16 * entries.length
    const out = new Uint8Array(dirEnd + entries.reduce((n, e) => n + e.data.length, 0))
    const dv = new DataView(out.buffer)
    dv.setUint16(2, 1, true)
    dv.setUint16(4, entries.length, true)
    let pos = dirEnd
    entries.forEach((e, i) => {
        const o = 6 + 16 * i
        out[o] = e.w
        out[o + 1] = e.h
        dv.setUint16(o + 6, e.bits, true)
        dv.setUint32(o + 8, e.data.length, true)
        dv.setUint32(o + 12, pos, true)
        out.set(e.data, pos)
        pos += e.data.length
    })
    return out
}

// ICO 안의 DIB: 2x2 24비트, 머리 세로 4, AND 마스크 (1,1) 투명
const ICO_DIB = (() => {
    const color = [0, 0, 0xff, 0, 0xff, 0, 0, 0, 0xff, 0, 0, 0xff, 0xff, 0xff, 0, 0]
    const and = [0x40, 0, 0, 0, 0, 0, 0, 0]
    const out = new Uint8Array(40 + color.length + and.length)
    const dv = new DataView(out.buffer)
    dv.setUint32(0, 40, true)
    dv.setInt32(4, 2, true)
    dv.setInt32(8, 4, true)
    dv.setUint16(12, 1, true)
    dv.setUint16(14, 24, true)
    out.set(color, 40)
    out.set(and, 40 + color.length)
    return out
})()

describe('BMP·ICO·형식 한정', () => {
    const p = createSharpImageProcessor()

    test('BMP: getSize, reencodeImage, lossyCompress', async () => {
        expect(BMP_T1.length).toBe(70)
        expect(await p.getSize(BMP_T1)).toEqual({ width: 2, height: 2 })
        const px = await readPixels(await p.reencodeImage(BMP_T1))
        expect(px.at(0, 0)).toEqual([0, 255, 0, 255])
        expect(px.at(1, 0)).toEqual([255, 255, 255, 255])
        expect(px.at(0, 1)).toEqual([255, 0, 0, 255])
        expect(px.at(1, 1)).toEqual([0, 0, 255, 255])
        const out = await p.lossyCompress(BMP_T1)
        expect(getImageType(out)).toBe('WEBP')
        const meta = await sharp(out).metadata()
        expect([meta.width, meta.height]).toEqual([2, 2])
    })

    test('ICO + PNG 항목', async () => {
        const ico = icoOf([{ w: 3, h: 2, bits: 32, data: await png(3, 2, [255, 0, 0, 255]) }])
        expect(await p.getSize(ico)).toEqual({ width: 3, height: 2 })
        expect((await readPixels(await p.reencodeImage(ico))).at(0, 0)).toEqual([255, 0, 0, 255])
    })

    test('ICO + BMP 항목', async () => {
        const ico = icoOf([{ w: 2, h: 2, bits: 24, data: ICO_DIB }])
        const px = await readPixels(await p.reencodeImage(ico))
        expect(px.at(0, 0)).toEqual([0, 0, 255, 255])
        expect(px.at(1, 1)[3]).toBe(0)
    })

    test('여러 항목 ICO 는 큰 쪽', async () => {
        const ico = icoOf([
            { w: 16, h: 16, bits: 32, data: await png(16, 16, [255, 0, 0, 255]) },
            { w: 32, h: 32, bits: 32, data: await png(32, 32, [0, 0, 255, 255]) },
        ])
        expect(await p.getSize(ico)).toEqual({ width: 32, height: 32 })
        const r = await p.toInlayImage(ico)
        expect((await readPixels(r.png!)).at(0, 0)).toEqual([0, 0, 255, 255])
    })

    test('AVIF 는 읽는다', async () => {
        const avif = new Uint8Array(await base(8, 8, [10, 20, 30, 255]).avif().toBuffer())
        expect(await p.getSize(avif)).toEqual({ width: 8, height: 8 })
    })

    const svg = new TextEncoder().encode(
        '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><rect width="4" height="4" fill="red"/></svg>',
    )
    const makeTiff = async (): Promise<Uint8Array> => new Uint8Array(await base(4, 4, [1, 2, 3, 255]).tiff().toBuffer())

    test.each(['tiff', 'svg'])('%s 는 모든 메서드에서 reject', async (kind) => {
        const img = kind === 'tiff' ? await makeTiff() : svg
        await expect(p.getSize(img)).rejects.toThrow()
        await expect(p.reencodeImage(img)).rejects.toThrow()
        await expect(p.reencodeJpeg(img)).rejects.toThrow()
        await expect(p.lossyCompress(img)).rejects.toThrow()
        await expect(p.encodeJpeg(img, { quality: 70 })).rejects.toThrow()
        await expect(p.toInlayImage(img)).rejects.toThrow()
        await expect(p.fitSquareOnBlack(img, 64)).rejects.toThrow()
        await expect(p.gridPng([img], 256)).rejects.toThrow()
    })
})
