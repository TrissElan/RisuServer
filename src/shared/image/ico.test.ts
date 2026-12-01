import { describe, expect, test } from 'vitest'
import { decodeIco, isIco } from './ico'

type Rgba = [number, number, number, number]

interface Entry {
    w: number
    h: number
    colors?: number
    bits: number
    data: Uint8Array
}

// 종류 1(아이콘) 또는 2(커서). 데이터는 디렉터리 뒤에 차례로 놓는다.
function icoFile(type: number, entries: Entry[]): Uint8Array {
    const dirEnd = 6 + 16 * entries.length
    const total = dirEnd + entries.reduce((n, e) => n + e.data.length, 0)
    const out = new Uint8Array(total)
    const dv = new DataView(out.buffer)
    dv.setUint16(2, type, true)
    dv.setUint16(4, entries.length, true)
    let pos = dirEnd
    entries.forEach((e, i) => {
        const o = 6 + 16 * i
        out[o] = e.w
        out[o + 1] = e.h
        out[o + 2] = e.colors ?? 0
        dv.setUint16(o + 6, e.bits, true)
        dv.setUint32(o + 8, e.data.length, true)
        dv.setUint32(o + 12, pos, true)
        out.set(e.data, pos)
        pos += e.data.length
    })
    return out
}

function fakePng(marker: number): Uint8Array {
    return Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, marker])
}

// 정보 머리 40 바이트로 시작하는 DIB(파일 머리 없음). 세로는 머리에 적는 값 그대로.
function dib(w: number, hdrHeight: number, bits: number, comp: number, color: number[], and: number[]): Uint8Array {
    const out = new Uint8Array(40 + color.length + and.length)
    const dv = new DataView(out.buffer)
    dv.setUint32(0, 40, true)
    dv.setInt32(4, w, true)
    dv.setInt32(8, hdrHeight, true)
    dv.setUint16(12, 1, true)
    dv.setUint16(14, bits, true)
    dv.setUint32(16, comp, true)
    out.set(color, 40)
    out.set(and, 40 + color.length)
    return out
}

function at(img: { width: number; data: Uint8Array }, x: number, y: number): Rgba {
    const i = (y * img.width + x) * 4
    return [img.data[i] as number, img.data[i + 1] as number, img.data[i + 2] as number, img.data[i + 3] as number]
}

function rgba(bytes: Uint8Array) {
    const r = decodeIco(bytes)
    if (r.kind !== 'rgba') throw new Error('rgba 가 아님')
    return r.image
}

describe('decodeIco', () => {
    test('I1 PNG 항목', () => {
        const data = fakePng(7)
        const r = decodeIco(icoFile(1, [{ w: 1, h: 1, bits: 32, data }]))
        expect(r.kind).toBe('png')
        if (r.kind === 'png') expect(Array.from(r.data)).toEqual(Array.from(data))
    })

    test('I2 BMP 항목 2x2 24비트 + AND 마스크', () => {
        const d = dib(2, 4, 24, 0, [0, 0, 0xff, 0, 0xff, 0, 0, 0, 0xff, 0, 0, 0xff, 0xff, 0xff, 0, 0], [0x40, 0, 0, 0, 0, 0, 0, 0])
        const img = rgba(icoFile(1, [{ w: 2, h: 2, bits: 24, data: d }]))
        expect([img.width, img.height]).toEqual([2, 2])
        expect(at(img, 0, 0)).toEqual([0, 0, 255, 255])
        expect(at(img, 1, 0)).toEqual([255, 255, 255, 255])
        expect(at(img, 0, 1)).toEqual([255, 0, 0, 255])
        expect(at(img, 1, 1)).toEqual([0, 0, 0, 0])
    })

    test('I3 32비트 알파를 쓰면 AND 마스크는 무시', () => {
        const d = dib(1, 2, 32, 0, [1, 2, 3, 0xc8], [0x80, 0, 0, 0])
        expect(at(rgba(icoFile(1, [{ w: 1, h: 1, bits: 32, data: d }])), 0, 0)).toEqual([3, 2, 1, 200])
    })

    test('I4 알파가 전부 0 이면 AND 마스크를 쓴다', () => {
        const open = dib(1, 2, 32, 0, [1, 2, 3, 0], [0, 0, 0, 0])
        expect(at(rgba(icoFile(1, [{ w: 1, h: 1, bits: 32, data: open }])), 0, 0)).toEqual([3, 2, 1, 255])
        const masked = dib(1, 2, 32, 0, [1, 2, 3, 0], [0x80, 0, 0, 0])
        expect(at(rgba(icoFile(1, [{ w: 1, h: 1, bits: 32, data: masked }])), 0, 0)).toEqual([0, 0, 0, 0])
    })

    const pick = (entries: Entry[], type = 1): number => {
        const r = decodeIco(icoFile(type, entries))
        if (r.kind !== 'png') throw new Error('png 가 아님')
        return r.data[8] as number
    }
    const A = 0x41
    const B = 0x42
    const C = 0x43
    const D = 0x44

    test('I5 고르기', () => {
        expect(
            pick([
                { w: 1, h: 1, bits: 32, data: fakePng(A) },
                { w: 2, h: 2, bits: 8, data: fakePng(B) },
                { w: 2, h: 2, bits: 32, data: fakePng(C) },
                { w: 2, h: 2, bits: 32, data: fakePng(D) },
            ]),
        ).toBe(C)
        expect(
            pick([
                { w: 255, h: 255, bits: 32, data: fakePng(0x58) },
                { w: 0, h: 0, bits: 1, data: fakePng(0x59) },
            ]),
        ).toBe(0x59)
        expect(
            pick([
                { w: 2, h: 2, bits: 2, data: fakePng(0x50) },
                { w: 2, h: 2, bits: 0, colors: 16, data: fakePng(0x51) },
            ]),
        ).toBe(0x51)
    })

    test('I6 커서는 비트 수를 0 으로 본다', () => {
        // 아이콘은 비트 수가 큰 쪽(B, 32)을 고른다.
        const entries: Entry[] = [
            { w: 2, h: 2, bits: 1, data: fakePng(A) },
            { w: 2, h: 2, bits: 32, data: fakePng(B) },
        ]
        expect(pick(entries, 1)).toBe(B)
        // 커서는 둘 다 0 이라 같으므로 앞의 것(A)
        expect(pick(entries, 2)).toBe(A)
        // 커서: A 는 0, B 는 비트 수가 0 이고 색 수 16 이라 4비트가 되어 B
        expect(
            pick(
                [
                    { w: 2, h: 2, bits: 32, data: fakePng(A) },
                    { w: 2, h: 2, bits: 1, colors: 16, data: fakePng(B) },
                ],
                2,
            ),
        ).toBe(B)
    })

    test('오류', () => {
        const ok = icoFile(1, [{ w: 1, h: 1, bits: 32, data: fakePng(1) }])
        const withHeader = (edit: (dv: DataView) => void): Uint8Array => {
            const c = ok.slice()
            edit(new DataView(c.buffer))
            return c
        }
        // 시험 바이트는 expect 밖에서 먼저 만든다.
        const negative = dib(1, -2, 32, 0, [1, 2, 3, 4], [0, 0, 0, 0])
        // 8비트 RLE. 팔레트 256칸(1024바이트)과 AND 마스크를 채워 RLE 검사에서만 던져지게 한다.
        const rle = dib(1, 2, 8, 1, [...new Array<number>(1024).fill(0), 0, 1], [0, 0, 0, 0])
        const cases: Array<[string, Uint8Array, RegExp]> = [
            ['예약 값 1', withHeader((dv) => dv.setUint16(0, 1, true)), /예약 값이 0 이 아닙니다/],
            ['종류 3', withHeader((dv) => dv.setUint16(2, 3, true)), /종류가 아이콘·커서가 아닙니다/],
            ['항목 수 0', withHeader((dv) => dv.setUint16(4, 0, true)), /ICO: 항목이 없습니다/],
            ['14바이트로 자름', ok.subarray(0, 6 + 8), /디렉터리가 잘렸습니다/],
            ['크기 1000', withHeader((dv) => dv.setUint32(6 + 8, 1000, true)), /항목 위치나 크기가 맞지 않습니다/],
            ['세로 -2', icoFile(1, [{ w: 1, h: 1, bits: 32, data: negative }]), /ICO 안의 세로가 0 이하입니다/],
            ['DIB 압축 1', icoFile(1, [{ w: 1, h: 1, bits: 8, data: rle }]), /RLE 는 아래에서 위 순서의 일반 BMP 만 받습니다/],
        ]
        for (const [name, bytes, re] of cases) {
            expect(() => decodeIco(bytes), name).toThrow(re)
        }
    })
})

describe('isIco', () => {
    test('서명', () => {
        expect(isIco(Uint8Array.of(0, 0, 1, 0))).toBe(true)
        expect(isIco(Uint8Array.of(0, 0, 2, 0))).toBe(true)
        expect(isIco(Uint8Array.of(0, 0, 3, 0))).toBe(false)
        expect(isIco(Uint8Array.of(0, 0, 1))).toBe(false)
    })
})
