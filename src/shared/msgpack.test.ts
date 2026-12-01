import { describe, expect, it } from 'vitest'
import { decode, encode, Packr, Unpackr } from './msgpack'

const bytes = (b: Uint8Array) => Array.from(b)
const rep = (n: number, v = 0x61) => new Array<number>(n).fill(v)

describe('msgpack 문자열 인코딩', () => {
    it('fixstr', () => {
        expect(bytes(encode('abc'))).toEqual([0xa3, 0x61, 0x62, 0x63])
        expect(bytes(encode('a'.repeat(31)))).toEqual([0xbf, ...rep(31)])
    })
    it('str8', () => {
        expect(bytes(encode('a'.repeat(32)))).toEqual([0xd9, 0x20, ...rep(32)])
        expect(bytes(encode('a'.repeat(255)))).toEqual([0xd9, 0xff, ...rep(255)])
    })
    it('str16', () => {
        expect(bytes(encode('a'.repeat(256)))).toEqual([0xda, 0x01, 0x00, ...rep(256)])
        const e = encode('a'.repeat(65535))
        expect(bytes(e.subarray(0, 3))).toEqual([0xda, 0xff, 0xff])
        expect(e.length).toBe(65538)
    })
    it('str32', () => {
        const e = encode('a'.repeat(65536))
        expect(bytes(e.subarray(0, 5))).toEqual([0xdb, 0x00, 0x01, 0x00, 0x00])
        expect(e.length).toBe(65541)
    })
    it('한글과 이모지', () => {
        expect(bytes(encode('가'))).toEqual([0xa3, 0xea, 0xb0, 0x80])
        const a = encode('가'.repeat(11))
        expect(bytes(a.subarray(0, 2))).toEqual([0xd9, 0x21])
        expect(a.length).toBe(35)
        const b = encode('가'.repeat(86))
        expect(bytes(b.subarray(0, 3))).toEqual([0xda, 0x01, 0x02])
        expect(b.length).toBe(261)
        expect(bytes(encode('한글😀'))).toEqual([0xaa, 0xed, 0x95, 0x9c, 0xea, 0xb8, 0x80, 0xf0, 0x9f, 0x98, 0x80])
    })
    it('왕복', () => {
        for (const s of ['x'.repeat(64), 'x'.repeat(100), 'x'.repeat(70000), '한글😀'.repeat(20), '가'.repeat(86)]) {
            expect(decode(encode(s))).toBe(s)
        }
    })
})

describe('Packr / Unpackr', () => {
    it('structuredClone 옵션은 Map·Set 을 되돌려 준다 (msgpackr 1.12.1 pack.js 의 options.structuredClone)', () => {
        const options = { structuredClone: true }
        const value = { m: new Map([['k', 1]]), s: new Set([1, 2]) }
        const back = new Unpackr(options).decode(new Packr(options).encode(value))
        expect(back.m).toBeInstanceOf(Map)
        expect(back.s).toBeInstanceOf(Set)
        expect(Array.from(back.m)).toEqual([['k', 1]])
        expect(Array.from(back.s)).toEqual([1, 2])
    })
    it('useRecords false 는 일반 맵으로 인코딩한다', () => {
        const e = new Packr({ useRecords: false }).encode({ a: 1 })
        expect(bytes(e)).toEqual([0xde, 0x00, 0x01, 0xa1, 0x61, 0x01])
        expect(new Unpackr({ useRecords: false, int64AsType: 'number' }).decode(e)).toEqual({ a: 1 })
    })
})
