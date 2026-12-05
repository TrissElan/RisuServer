import sharp, { type OverlayOptions, type Sharp } from 'sharp'
import { decodeBmp, type RgbaImage } from '../../shared/image/bmp'
import { decodeIco, isIco } from '../../shared/image/ico'
import { getImageType } from '../../shared/imageType'
import type { ImageProcessor, ImageSize, InlayImage, JpegEncodeOptions, RgbColor } from '../../ports/image'
import { gridCells, inlayTargetSize, letterboxRect, lossyTargetSize } from './imageSizes'

// 받는 형식: jpeg, png, gif, webp, avif, bmp, ico/cur (Chromium 이 그리는 형식). 그 밖(tiff, svg, heic 등)은 reject 한다.
// getImageType 은 ICO 를 모르고(Unknown), JPEG 은 끝의 FF D9 까지 본다. 이는 원본 분기용이라 여기서는 BMP 판별에만 쓴다.
// sharp 로 ImageProcessor 를 구현한다. canvas 와 바이트는 같을 수 없다.
// 같은 것은 출력 형식, 가로·세로, 입력을 그대로 돌려주는 때, 투명 처리, 그릴 수 없는 입력일 때의 동작이다.
// 원본: reference/src/ts/process/files/inlays.ts:84-121,264-281, reference/src/ts/process/processzip.ts:68-87,
// reference/src/ts/media/compressImage/lossyCompression.ts:1-42, reference/src/ts/process/stableDiff.ts:272-304,
// reference/src/ts/characters.ts:741-789, reference/src/ts/persona.ts:62-71
export function createSharpImageProcessor(): ImageProcessor {
    interface Loaded {
        input: Uint8Array
        raw?: { width: number; height: number; channels: 4 }
    }

    const fromRgba = (image: RgbaImage): Loaded => ({
        input: image.data,
        raw: { width: image.width, height: image.height, channels: 4 },
    })

    // 브라우저가 그리는 형식만 받는다. BMP·ICO 는 sharp 가 읽지 못해 직접 풀어 raw 로 넘긴다.
    const load = async (data: Uint8Array): Promise<Loaded> => {
        if (getImageType(data) === 'BMP') return fromRgba(decodeBmp(data))
        if (isIco(data)) {
            const ico = decodeIco(data)
            return ico.kind === 'png' ? { input: ico.data } : fromRgba(ico.image)
        }
        const meta = await sharp(data, { failOn: 'none' }).metadata()
        const format = meta.format
        if (
            format === 'jpeg' ||
            format === 'png' ||
            format === 'webp' ||
            format === 'gif' ||
            (format === 'heif' && meta.compression === 'av1')
        ) {
            return { input: data }
        }
        throw new Error('브라우저가 그리지 못하는 그림 형식: ' + String(format))
    }

    // 내용으로 형식을 판별한다. 조금 깨진 입력도 읽고, 애니메이션은 첫 장만 쓰며, EXIF 방향을 적용한다.
    const open = (l: Loaded): Sharp => sharp(l.input, l.raw ? { raw: l.raw } : { failOn: 'none' }).autoOrient()

    const sizeOf = async (l: Loaded): Promise<ImageSize> => {
        if (l.raw) return { width: l.raw.width, height: l.raw.height }
        const meta = await sharp(l.input, { failOn: 'none' }).metadata()
        const oriented = meta.autoOrient
        const width = oriented?.width ?? meta.width
        const height = oriented?.height ?? meta.height
        if (width === undefined || height === undefined) {
            throw new Error('이미지 크기를 읽을 수 없습니다')
        }
        return { width, height }
    }

    const toBytes = (buf: Buffer): Uint8Array => new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength)

    const getSize = async (data: Uint8Array): Promise<ImageSize> => sizeOf(await load(data))

    const reencodeImage = async (img: Uint8Array): Promise<Uint8Array> => {
        if (getImageType(img) === 'PNG') return img
        return toBytes(await open(await load(img)).toColourspace('srgb').png().toBuffer())
    }

    const encodeJpeg = async (data: Uint8Array, opts: JpegEncodeOptions): Promise<Uint8Array> => {
        let pipe = open(await load(data))
        if (opts.width !== undefined && opts.height !== undefined) {
            pipe = pipe.resize(opts.width, opts.height, { fit: 'fill' })
        }
        const buf = await pipe
            .flatten({ background: '#000000' })
            .toColourspace('srgb')
            .jpeg({ quality: opts.quality })
            .toBuffer()
        return toBytes(buf)
    }

    // 원본 canvas.toBlob(res,'image/jpeg') 는 품질을 주지 않아 브라우저 기본값을 쓴다. Chromium 기본 0.92 (추정)
    const reencodeJpeg = (img: Uint8Array): Promise<Uint8Array> => encodeJpeg(img, { quality: 92 })

    const lossyCompress = async (data: Uint8Array): Promise<Uint8Array> => {
        const l = await load(data)
        const { width: w, height: h } = await sizeOf(l)
        const { width, height } = lossyTargetSize(w, h)
        if (width === 0 || height === 0) return new Uint8Array(0)
        // 원본 toDataURL 의 품질 75 는 0~1 밖이라 브라우저 기본값을 쓴다. Chromium WebP 기본값 80 (추정)
        const buf = await open(l)
            .resize(width, height, { fit: 'fill' })
            .toColourspace('srgb')
            .webp({ quality: 80 })
            .toBuffer()
        return toBytes(buf)
    }

    const toInlayImage = async (data: Uint8Array): Promise<InlayImage> => {
        const l = await load(data)
        const { width: w, height: h } = await sizeOf(l)
        const { width, height } = inlayTargetSize(w, h)
        if (width === 0 || height === 0) return { png: null, width, height }
        const buf = await open(l).resize(width, height, { fit: 'fill' }).toColourspace('srgb').png().toBuffer()
        return { png: toBytes(buf), width, height }
    }

    const fitSquareOnBlack = async (data: Uint8Array, size: number): Promise<Uint8Array> => {
        const l = await load(data)
        const { width: w, height: h } = await sizeOf(l)
        const rect = letterboxRect(w, h, size)
        const base = sharp({
            create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 1 } },
        })
        if (rect.width > 0 && rect.height > 0) {
            const inner = await open(l)
                .resize(rect.width, rect.height, { fit: 'fill' })
                .toColourspace('srgb')
                .png()
                .toBuffer()
            base.composite([{ input: inner, left: rect.left, top: rect.top }])
        }
        return toBytes(await base.png().toBuffer())
    }

    // 원본은 그림 읽기가 끝난 순서로 칸을 채워 순서가 정해져 있지 않다(reference/src/ts/characters.ts:751-761). 서버판은 입력 순서로 채운다.
    const gridPng = async (images: Uint8Array[], size: number): Promise<Uint8Array> => {
        const cells = gridCells(images.length, size)
        const layers = await Promise.all(
            cells.map(async (cell, i) => {
                const l = await load(images[i] as Uint8Array)
                if (cell.width <= 0 || cell.height <= 0) {
                    // 그릴 칸이 없어도 읽을 수 없는 그림이면 reject 한다.
                    await sizeOf(l)
                    return null
                }
                const input = await open(l)
                    .resize(cell.width, cell.height, { fit: 'fill' })
                    .toColourspace('srgb')
                    .png()
                    .toBuffer()
                return { input, left: cell.left, top: cell.top }
            }),
        )
        const base = sharp({
            create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
        })
        const list: OverlayOptions[] = []
        for (const layer of layers) if (layer !== null) list.push(layer)
        if (list.length > 0) base.composite(list)
        return toBytes(await base.png().toBuffer())
    }

    const solidColorPng = async (width: number, height: number, color: RgbColor): Promise<Uint8Array> => {
        const buf = await sharp({
            create: { width, height, channels: 4, background: { r: color.r, g: color.g, b: color.b, alpha: 1 } },
        })
            .png()
            .toBuffer()
        return toBytes(buf)
    }

    const encodeWebp = async (data: Uint8Array, quality: number): Promise<Uint8Array> => {
        const l = await load(data)
        const q = Math.max(1, Math.min(100, Math.round(quality)))
        const buf = await open(l).toColourspace('srgb').webp({ quality: q }).toBuffer()
        return toBytes(buf)
    }

    const prepareReferencePng = async (data: Uint8Array, width: number, height: number): Promise<Uint8Array> => {
        const l = await load(data)
        const buf = await open(l)
            .resize(width, height, { fit: 'cover', position: 'centre' })
            .toColourspace('srgb')
            .png()
            .toBuffer()
        return toBytes(buf)
    }

    return {
        getSize,
        reencodeImage,
        reencodeJpeg,
        lossyCompress,
        encodeJpeg,
        toInlayImage,
        fitSquareOnBlack,
        gridPng,
        solidColorPng,
        encodeWebp,
        prepareReferencePng,
    }
}
