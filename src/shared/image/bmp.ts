// 위에서 아래 순서, 한 픽셀 4바이트 RGBA, 미리 곱하지 않은 값. data.length === width*height*4.
export interface RgbaImage {
    width: number
    height: number
    data: Uint8Array
}

// sharp 의 limitInputPixels 기본값(0x3FFF * 0x3FFF)과 같은 상한.
export const MAX_IMAGE_PIXELS = 268402689

// 가로·세로 한 변의 상한(Chromium 의 크기 상한, 추정)
const MAX_SIDE = 65535

interface DibResult {
    image: RgbaImage
    // 알파 마스크가 있고, 알파가 0 이 아닌 픽셀이 하나라도 있었는가(알파 전부 0 → 255 로 바꾸기 전 기준)
    alphaUsed: boolean
    // 색 데이터가 끝나는 위치
    colorEnd: number
    // 실제 세로(ICO 는 머리 값의 절반)
    rows: number
}

interface ChannelMask {
    mask: number
    shift: number
    bits: number
}

function need(bytes: Uint8Array, offset: number, length: number, what: string): void {
    if (offset < 0 || offset + length > bytes.length) {
        throw new Error('BMP: 읽을 바이트가 모자랍니다(' + what + ')')
    }
}

function viewOf(bytes: Uint8Array): DataView {
    return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}

function makeChannel(mask: number): ChannelMask {
    const m = mask >>> 0
    if (m === 0) return { mask: 0, shift: 0, bits: 0 }
    let shift = 0
    while (((m >>> shift) & 1) === 0) shift++
    const v = m >>> shift
    // 이어진 1 비트들인지(v 가 2^n - 1 꼴)
    if ((v & (v + 1)) !== 0) {
        throw new Error('BMP: 마스크가 이어진 비트가 아닙니다')
    }
    return { mask: m, shift, bits: 32 - Math.clz32(v) }
}

// 마스크 비트 수 n 에 따라 8비트 값으로 바꾼다.
function toByte(value: number, bits: number): number {
    if (bits === 8) return value
    if (bits > 8) return value >>> (bits - 8)
    return Math.round((value * 255) / (2 ** bits - 1))
}

function channelOf(px: number, ch: ChannelMask): number {
    if (ch.bits === 0) return 0
    return toByte(((px & ch.mask) >>> 0) >>> ch.shift, ch.bits)
}

const VALID_HEADER_SIZES = [12, 40, 52, 56, 108, 124]

function validPair(compression: number, bits: number, os2: boolean): boolean {
    switch (compression) {
        case 0:
            return os2 ? [1, 4, 8, 24].includes(bits) : [1, 4, 8, 16, 24, 32].includes(bits)
        case 1:
            return bits === 8
        case 2:
            return bits === 4
        case 3:
        case 6:
            return bits === 16 || bits === 32
        default:
            return false
    }
}

// DIB 풀이. infoOffset 은 정보 머리의 시작 위치.
// ico 이면 세로는 2배이고 뒤에 AND 마스크가 붙는다(마스크 처리는 호출한 쪽).
function decodeDib(bytes: Uint8Array, infoOffset: number, ico: boolean, bfOffBits: number): DibResult {
    const dv = viewOf(bytes)
    need(bytes, infoOffset, 4, '머리 크기')
    const headerSize = dv.getUint32(infoOffset, true)
    if (!VALID_HEADER_SIZES.includes(headerSize)) {
        throw new Error('BMP: 지원하지 않는 머리 크기 ' + headerSize)
    }
    need(bytes, infoOffset, headerSize, '정보 머리')

    const os2 = headerSize === 12
    let width: number
    let height: number
    let bits: number
    let compression = 0
    let clrUsed = 0
    if (os2) {
        width = dv.getUint16(infoOffset + 4, true)
        height = dv.getUint16(infoOffset + 6, true)
        bits = dv.getUint16(infoOffset + 10, true)
    } else {
        width = dv.getInt32(infoOffset + 4, true)
        height = dv.getInt32(infoOffset + 8, true)
        bits = dv.getUint16(infoOffset + 14, true)
        compression = dv.getUint32(infoOffset + 16, true)
        clrUsed = dv.getUint32(infoOffset + 32, true)
    }

    if (!validPair(compression, bits, os2)) {
        throw new Error('BMP: 지원하지 않는 압축/비트 수 조합 ' + compression + '/' + bits)
    }

    // 마스크
    const useMasks = compression === 3 || compression === 6
    let maskExtra = 0
    let rawR = 0
    let rawG = 0
    let rawB = 0
    let rawA = 0
    if (useMasks) {
        if (headerSize >= 52) {
            rawR = dv.getUint32(infoOffset + 40, true)
            rawG = dv.getUint32(infoOffset + 44, true)
            rawB = dv.getUint32(infoOffset + 48, true)
            if (headerSize >= 56) rawA = dv.getUint32(infoOffset + 52, true)
        } else if (headerSize === 40) {
            maskExtra = compression === 3 ? 12 : 16
            need(bytes, infoOffset + 40, maskExtra, '마스크')
            rawR = dv.getUint32(infoOffset + 40, true)
            rawG = dv.getUint32(infoOffset + 44, true)
            rawB = dv.getUint32(infoOffset + 48, true)
            if (compression === 6) rawA = dv.getUint32(infoOffset + 52, true)
        }
    } else if (bits === 16) {
        rawR = 0x7c00
        rawG = 0x03e0
        rawB = 0x001f
        rawA = 0
    } else if (bits === 32) {
        rawR = 0x00ff0000
        rawG = 0x0000ff00
        rawB = 0x000000ff
        rawA = 0xff000000
    }

    // 크기
    let rows = Math.abs(height)
    const topDown = height < 0
    if (ico) {
        if (height <= 0) throw new Error('BMP: ICO 안의 세로가 0 이하입니다')
        rows = Math.floor(height / 2)
    }
    if (width < 1 || rows === 0) throw new Error('BMP: 가로나 세로가 0 입니다')
    if (width > MAX_SIDE || rows > MAX_SIDE) throw new Error('BMP: 가로나 세로가 너무 큽니다')
    if (width * rows > MAX_IMAGE_PIXELS) throw new Error('BMP: 픽셀 수가 상한을 넘습니다')
    const isRle = compression === 1 || compression === 2
    if (isRle && (topDown || ico)) throw new Error('BMP: RLE 는 아래에서 위 순서의 일반 BMP 만 받습니다')

    // 마스크 값 확인
    let chR: ChannelMask = { mask: 0, shift: 0, bits: 0 }
    let chG = chR
    let chB = chR
    let chA = chR
    if (bits === 16 || bits === 32) {
        if (useMasks) {
            if (bits === 16 && (rawR > 0xffff || rawG > 0xffff || rawB > 0xffff || rawA > 0xffff)) {
                throw new Error('BMP: 16비트 마스크가 0xFFFF 를 넘습니다')
            }
            chR = makeChannel(rawR)
            chG = makeChannel(rawG)
            chB = makeChannel(rawB)
            chA = makeChannel(rawA)
            if (
                (chR.mask & chG.mask) !== 0 ||
                (chR.mask & chB.mask) !== 0 ||
                (chG.mask & chB.mask) !== 0 ||
                (chR.mask & chA.mask) !== 0 ||
                (chG.mask & chA.mask) !== 0 ||
                (chB.mask & chA.mask) !== 0
            ) {
                throw new Error('BMP: 마스크끼리 겹칩니다')
            }
        } else {
            chR = makeChannel(rawR)
            chG = makeChannel(rawG)
            chB = makeChannel(rawB)
            chA = makeChannel(rawA)
        }
    }

    // 팔레트
    const palStart = infoOffset + headerSize + maskExtra
    const entrySize = os2 ? 3 : 4
    let palCount = 0
    if (bits <= 8) {
        const full = 2 ** bits
        palCount = clrUsed !== 0 ? clrUsed : full
        if (palCount > full) palCount = full
        // 규칙: ICO 가 아니고 bfOffBits 가 0 이 아니며 팔레트 시작 이상일 때, clrUsed 가 0 이거나 OS/2 머리(12바이트)이면 팔레트 칸 수를 floor((bfOffBits - 팔레트 시작) / 칸 크기)와 원래 칸 수 중 작은 값으로 줄인다. 이 규칙이 있어야 T12·T13~T15 시험의 파일이 읽힌다. Chromium 이 같은 방식인지는 확인하지 못한 추정이다.
        if (!ico && bfOffBits !== 0 && bfOffBits >= palStart && (os2 || clrUsed === 0)) {
            palCount = Math.min(palCount, Math.floor((bfOffBits - palStart) / entrySize))
        }
    }
    const palEnd = palStart + palCount * entrySize
    if (palEnd > bytes.length) throw new Error('BMP: 팔레트가 파일 밖으로 나갑니다')
    const palette = new Uint8Array(palCount * 3)
    for (let i = 0; i < palCount; i++) {
        const o = palStart + i * entrySize
        palette[i * 3] = bytes[o + 2] as number
        palette[i * 3 + 1] = bytes[o + 1] as number
        palette[i * 3 + 2] = bytes[o] as number
    }

    // 픽셀 시작
    let pixelStart: number
    if (ico) {
        pixelStart = palEnd
    } else if (bfOffBits === 0) {
        pixelStart = palEnd
    } else if (bfOffBits < palEnd) {
        throw new Error('BMP: 픽셀 시작 위치가 팔레트 안에 있습니다')
    } else {
        pixelStart = bfOffBits
    }

    const total = width * rows * 4

    const setIndexed = (out: Uint8Array, o: number, idx: number): void => {
        if (idx >= palCount) {
            out[o] = 0
            out[o + 1] = 0
            out[o + 2] = 0
        } else {
            out[o] = palette[idx * 3] as number
            out[o + 1] = palette[idx * 3 + 1] as number
            out[o + 2] = palette[idx * 3 + 2] as number
        }
        out[o + 3] = 255
    }

    if (isRle) {
        const out = new Uint8Array(total)
        let pos = pixelStart
        let x = 0
        let r = 0
        const put = (px: number, idx: number): void => {
            if (px >= width || r >= rows) return
            setIndexed(out, ((rows - 1 - r) * width + px) * 4, idx)
        }
        for (;;) {
            if (r >= rows) break
            if (pos + 2 > bytes.length) throw new Error('BMP: RLE 데이터가 그림 끝 표시 없이 끝났습니다')
            const b0 = bytes[pos] as number
            const b1 = bytes[pos + 1] as number
            pos += 2
            if (b0 > 0) {
                for (let i = 0; i < b0; i++) {
                    const idx = compression === 1 ? b1 : i % 2 === 0 ? b1 >> 4 : b1 & 15
                    put(x + i, idx)
                }
                x += b0
            } else if (b1 === 0) {
                x = 0
                r += 1
            } else if (b1 === 1) {
                break
            } else if (b1 === 2) {
                if (pos + 2 > bytes.length) throw new Error('BMP: RLE 이동 값이 모자랍니다')
                x += bytes[pos] as number
                r += bytes[pos + 1] as number
                pos += 2
            } else {
                const dataBytes = compression === 1 ? b1 : Math.ceil(b1 / 2)
                if (pos + dataBytes > bytes.length) throw new Error('BMP: RLE 절대 모드 데이터가 모자랍니다')
                for (let i = 0; i < b1; i++) {
                    let idx: number
                    if (compression === 1) {
                        idx = bytes[pos + i] as number
                    } else {
                        const v = bytes[pos + (i >> 1)] as number
                        idx = i % 2 === 0 ? v >> 4 : v & 15
                    }
                    put(x + i, idx)
                }
                x += b1
                pos += dataBytes
                if (dataBytes % 2 === 1) pos += 1
            }
        }
        finish(out)
        return { image: { width, height: rows, data: out }, alphaUsed: false, colorEnd: pos, rows }
    }

    const stride = Math.floor((bits * width + 31) / 32) * 4
    const colorEnd = pixelStart + stride * rows
    if (colorEnd > bytes.length) throw new Error('BMP: 픽셀 데이터가 모자랍니다(잘린 파일)')

    const out = new Uint8Array(total)
    const hasAlphaMask = bits >= 16 && chA.mask !== 0
    let alphaUsed = false
    let anyAlpha = false
    for (let k = 0; k < rows; k++) {
        const y = topDown ? k : rows - 1 - k
        const rowStart = pixelStart + k * stride
        for (let x = 0; x < width; x++) {
            const o = (y * width + x) * 4
            if (bits <= 8) {
                const bitPos = x * bits
                const byte = bytes[rowStart + (bitPos >> 3)] as number
                const shift = 8 - bits - (bitPos & 7)
                setIndexed(out, o, (byte >> shift) & ((1 << bits) - 1))
            } else if (bits === 24) {
                const p = rowStart + x * 3
                out[o] = bytes[p + 2] as number
                out[o + 1] = bytes[p + 1] as number
                out[o + 2] = bytes[p] as number
                out[o + 3] = 255
            } else {
                const px = bits === 16 ? dv.getUint16(rowStart + x * 2, true) : dv.getUint32(rowStart + x * 4, true)
                out[o] = channelOf(px, chR)
                out[o + 1] = channelOf(px, chG)
                out[o + 2] = channelOf(px, chB)
                out[o + 3] = hasAlphaMask ? channelOf(px, chA) : 255
                if (hasAlphaMask && out[o + 3] !== 0) anyAlpha = true
            }
        }
    }
    if (hasAlphaMask) {
        alphaUsed = anyAlpha
        if (!anyAlpha) {
            // 알파가 전부 0 인 BMP 는 불투명으로 그린다(Chromium, 추정)
            for (let i = 3; i < total; i += 4) out[i] = 255
        }
    }
    finish(out)
    return { image: { width, height: rows, data: out }, alphaUsed, colorEnd, rows }
}

// 알파가 0 인 픽셀은 R,G,B 도 0 으로 둔다(Chromium 은 미리 곱한 알파로 저장, 추정).
function finish(out: Uint8Array): void {
    for (let i = 0; i < out.length; i += 4) {
        if (out[i + 3] === 0) {
            out[i] = 0
            out[i + 1] = 0
            out[i + 2] = 0
        }
    }
}

// 원본: 없음(브라우저가 하던 일). 원본이 BMP 를 그림으로 그리는 자리: reference/src/ts/media/compressImage/compressImage.ts:10-13, reference/src/ts/media/imageType.ts:3-46
export function decodeBmp(bytes: Uint8Array): RgbaImage {
    need(bytes, 0, 14, '파일 머리')
    if (bytes[0] !== 0x42 || bytes[1] !== 0x4d) throw new Error('BMP: BM 서명이 아닙니다')
    const bfOffBits = viewOf(bytes).getUint32(10, true)
    return decodeDib(bytes, 14, false, bfOffBits).image
}

// ICO 항목 안의 DIB(파일 머리 없음, 세로는 2배, 뒤에 AND 마스크). 원본: 없음(브라우저가 하던 일).
export function decodeIcoDib(bytes: Uint8Array): RgbaImage {
    const res = decodeDib(bytes, 0, true, 0)
    const { image, rows } = res
    // 알파가 실제로 쓰였으면 AND 마스크는 읽지 않는다.
    if (res.alphaUsed) return image
    const width = image.width
    const maskStride = Math.floor((width + 31) / 32) * 4
    if (res.colorEnd + maskStride * rows > bytes.length) throw new Error('BMP: AND 마스크가 모자랍니다')
    for (let k = 0; k < rows; k++) {
        const y = rows - 1 - k
        const rowStart = res.colorEnd + k * maskStride
        for (let x = 0; x < width; x++) {
            const bit = ((bytes[rowStart + (x >> 3)] as number) >> (7 - (x & 7))) & 1
            if (bit === 1) {
                const o = (y * width + x) * 4
                image.data[o] = 0
                image.data[o + 1] = 0
                image.data[o + 2] = 0
                image.data[o + 3] = 0
            }
        }
    }
    return image
}
