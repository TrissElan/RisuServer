import { expect, test } from 'vitest'
import { getImageType } from './imageType'

// 아래 아홉 개는 reference/src/ts/media/tests/imageType.test.ts 에서 옮겼다.
test('should detect JPEG', () => {
    // JPEG starts with FF D8, ends with FF D9
    const jpeg = new Uint8Array([0xff, 0xd8, 0x00, 0x00, 0xff, 0xd9])
    expect(getImageType(jpeg)).toBe('JPEG')
})

test('should detect PNG', () => {
    // PNG magic bytes: 89 50 4E 47 0D 0A 1A 0A
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
    expect(getImageType(png)).toBe('PNG')
})

test('should detect GIF87a', () => {
    // GIF87a: 47 49 46 38 37 61
    const gif87a = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x37, 0x61])
    expect(getImageType(gif87a)).toBe('GIF')
})

test('should detect GIF89a', () => {
    // GIF89a: 47 49 46 38 39 61
    const gif89a = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61])
    expect(getImageType(gif89a)).toBe('GIF')
})

test('should detect BMP', () => {
    // BMP starts with 42 4D ("BM")
    const bmp = new Uint8Array([0x42, 0x4d, 0x00, 0x00])
    expect(getImageType(bmp)).toBe('BMP')
})

test('should detect AVIF', () => {
    // AVIF: bytes 4-11 are "ftypavif"
    const avif = new Uint8Array([
        0x00,
        0x00,
        0x00,
        0x00, // size (bytes 0-3)
        0x66,
        0x74,
        0x79,
        0x70, // "ftyp" (bytes 4-7)
        0x61,
        0x76,
        0x69,
        0x66, // "avif" (bytes 8-11)
    ])
    expect(getImageType(avif)).toBe('AVIF')
})

test('should detect WEBP', () => {
    // WEBP: "RIFF" at 0-3, "WEBP" at 8-11
    const webp = new Uint8Array([
        0x52,
        0x49,
        0x46,
        0x46, // "RIFF" (bytes 0-3)
        0x00,
        0x00,
        0x00,
        0x00, // file size (bytes 4-7)
        0x57,
        0x45,
        0x42,
        0x50, // "WEBP" (bytes 8-11)
    ])
    expect(getImageType(webp)).toBe('WEBP')
})

test('should return Unknown for unrecognized format', () => {
    const unknown = new Uint8Array([0x00, 0x01, 0x02, 0x03])
    expect(getImageType(unknown)).toBe('Unknown')
})

test('should return Unknown for empty array', () => {
    const empty = new Uint8Array([])
    expect(getImageType(empty)).toBe('Unknown')
})

// 아래부터는 원본 코드를 따라 손으로 만든 경계 입력이다.
test('JPEG: 끝 두 바이트가 FF D9 가 아니면 JPEG 가 아니다', () => {
    expect(getImageType(new Uint8Array([0xff, 0xd8, 0x00, 0x00]))).toBe('Unknown')
})

test('JPEG: FF D8 두 바이트뿐이면 끝 두 바이트가 FF D8 이라 Unknown', () => {
    // arr.length - 2 = 0 → arr[0] = 0xff, arr.length - 1 = 1 → arr[1] = 0xd8 ≠ 0xd9
    expect(getImageType(new Uint8Array([0xff, 0xd8]))).toBe('Unknown')
})

test('PNG: 서명이 한 바이트 모자라면 Unknown', () => {
    expect(getImageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a]))).toBe('Unknown')
})

test('GIF: 여섯 번째 바이트가 a 가 아니면 Unknown', () => {
    expect(getImageType(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x62]))).toBe('Unknown')
    expect(getImageType(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x38, 0x61]))).toBe('Unknown')
})

test('BMP 검사가 AVIF/WEBP 보다 먼저라, BM 으로 시작하면 BMP', () => {
    const bytes = new Uint8Array([0x42, 0x4d, 0, 0, 0x66, 0x74, 0x79, 0x70, 0x61, 0x76, 0x69, 0x66])
    expect(getImageType(bytes)).toBe('BMP')
})

test('WEBP: RIFF 뒤 8~11 바이트가 WEBP 가 아니면 Unknown (예: WAVE)', () => {
    const wave = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45])
    expect(getImageType(wave)).toBe('Unknown')
})
