import { describe, expect, it } from 'vitest'
import * as fflate from 'fflate'
import { dosDateTime, patchCentralDirectoryTimes, patchLocalHeaderTime, writeDosDateTime } from './zipDosTime'

const p = (year: number, month: number, day: number, hour: number, minute: number, second: number) => ({ year, month, day, hour, minute, second })

describe('dosDateTime', () => {
    it('손으로 계산한 값', () => {
        expect(dosDateTime(p(2026, 3, 4, 5, 6, 7))).toBe(0x5C6428C3)
        expect(dosDateTime(p(2026, 3, 29, 1, 30, 0))).toBe(0x5C7D0BC0)
        expect(dosDateTime(p(2026, 3, 4, 5, 6, 59))).toBe(0x5C6428DD)
        expect(dosDateTime(p(1980, 1, 1, 0, 0, 0))).toBe(0x00210000)
        // y<<25 가 부호 비트를 넘는다. >>>0 으로 양수가 되어야 한다.
        expect(dosDateTime(p(2099, 12, 31, 23, 59, 58))).toBe(0xEF9FBF7D)
    })

    it('범위 밖이면 fflate 와 같은 오류를 던진다', () => {
        for (const x of [p(1979, 12, 31, 23, 59, 59), p(2100, 1, 1, 0, 0, 0)]) {
            let caught: any
            try { dosDateTime(x) } catch (e) { caught = e }
            expect(caught).toBeInstanceOf(Error)
            expect(caught.message).toBe('date not in range 1980-2099')
            expect(caught.code).toBe(10)
        }
    })
})

describe('writeDosDateTime', () => {
    it('0 바이트도 덮어쓴다', () => {
        const buf = new Uint8Array(7).fill(0xFF)
        writeDosDateTime(buf, 2, 0x00210000)
        expect(Array.from(buf)).toEqual([0xFF, 0xFF, 0x00, 0x00, 0x21, 0x00, 0xFF])
    })
})

describe('zip 조각 고쳐 쓰기', () => {
    function makeChunks() {
        const chunks: { dat: Uint8Array, final: boolean }[] = []
        const zip = new fflate.Zip()
        zip.ondata = (_e, dat, final) => { chunks.push({ dat: Uint8Array.from(dat), final }) }
        for (const [name, content] of [['a.txt', 'a'], ['한글.txt', 'b']] as const) {
            const f = new fflate.ZipDeflate(name, { level: 0 })
            f.mtime = Date.UTC(2000, 5, 15, 12)
            zip.add(f)
            f.push(new TextEncoder().encode(content), true)
        }
        zip.end()
        return chunks
    }

    it('로컬 머리의 +10..13 만 바뀌고 원래 조각은 그대로다', () => {
        const chunks = makeChunks()
        const c = chunks[0].dat
        const before = Array.from(c)
        const out = patchLocalHeaderTime(c, 0x5C7D0BC0)
        expect(Array.from(out.subarray(10, 14))).toEqual([0xC0, 0x0B, 0x7D, 0x5C])
        const expected = before.slice()
        expected.splice(10, 4, 0xC0, 0x0B, 0x7D, 0x5C)
        expect(Array.from(out)).toEqual(expected)
        expect(Array.from(c)).toEqual(before)
    })

    it('중앙 디렉터리 항목마다 +12..15 가 바뀌고 전체가 풀린다', () => {
        const chunks = makeChunks()
        const finalChunk = chunks.find((c) => c.final)!.dat
        const localIdx = chunks.findIndex((c) => c.dat[0] === 0x50 && c.dat[1] === 0x4B && c.dat[2] === 0x03 && c.dat[3] === 0x04)
        expect(localIdx).toBe(0)
        const cd = patchCentralDirectoryTimes(finalChunk, [0x5C7D0BC0, 0x00210000])
        expect(Array.from(cd.subarray(12, 16))).toEqual([0xC0, 0x0B, 0x7D, 0x5C])
        // 둘째 항목 위치 = 46 + 'a.txt' 5바이트
        expect(Array.from(cd.subarray(51 + 12, 51 + 16))).toEqual([0x00, 0x00, 0x21, 0x00])
        // 로컬 머리도 고쳐 이어 붙인 전체가 풀린다
        const parts: Uint8Array[] = []
        let first = true
        for (const c of chunks) {
            if (c.final) parts.push(cd)
            else if (c.dat[0] === 0x50 && c.dat[1] === 0x4B && c.dat[2] === 0x03 && c.dat[3] === 0x04 && c.dat.length >= 30) {
                parts.push(patchLocalHeaderTime(c.dat, first ? 0x5C7D0BC0 : 0x00210000)); first = false
            } else parts.push(c.dat)
        }
        const files = fflate.unzipSync(new Uint8Array(Buffer.concat(parts)))
        expect(Object.keys(files)).toEqual(['a.txt', '한글.txt'])
    })

    it('값 개수가 맞지 않거나 서명이 틀리면 던진다', () => {
        const finalChunk = makeChunks().find((c) => c.final)!.dat
        expect(() => patchCentralDirectoryTimes(finalChunk, [1])).toThrow('zip 중앙 디렉터리 항목 수가 맞지 않는다')
        expect(() => patchCentralDirectoryTimes(finalChunk, [1, 2, 3])).toThrow('zip 중앙 디렉터리 항목이 아니다')
        expect(() => patchCentralDirectoryTimes(new Uint8Array(30), [1])).toThrow('zip 중앙 디렉터리 항목이 아니다')
        expect(() => patchLocalHeaderTime(new Uint8Array(30), 1)).toThrow('zip 로컬 파일 머리가 아니다')
        expect(() => patchLocalHeaderTime(Uint8Array.of(0x50, 0x4B, 0x03, 0x04), 1)).toThrow('zip 로컬 파일 머리가 아니다')
    })
})
