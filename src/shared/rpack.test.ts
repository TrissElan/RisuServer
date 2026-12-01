import { describe, expect, it } from 'vitest'
import { decodeRPack, encodeRPack } from './rpack'
import { rpackMapBase64 } from './rpackMap'

const all256 = new Uint8Array(256).map((_, i) => i)

describe('rpackMap', () => {
    it('base64 를 풀면 512바이트 (인코딩 표 256 + 디코딩 표 256)', () => {
        expect(Buffer.from(rpackMapBase64, 'base64')).toHaveLength(512)
    })

    it('앞 256바이트는 0~255 의 순열이고 뒤 256바이트는 그 역순열이다', () => {
        const map = new Uint8Array(Buffer.from(rpackMapBase64, 'base64'))
        const enc = map.slice(0, 256)
        const dec = map.slice(256, 512)
        expect(new Set(enc).size).toBe(256)
        for (let i = 0; i < 256; i++) {
            expect(dec[enc[i]]).toBe(i)
            expect(enc[dec[i]]).toBe(i)
        }
    })
})

describe('rpack', () => {
    it('모든 바이트 값이 인코딩 후 디코딩하면 원래대로', async () => {
        expect(await decodeRPack(await encodeRPack(all256))).toEqual(all256)
    })

    it('디코딩 후 인코딩해도 원래대로', async () => {
        expect(await encodeRPack(await decodeRPack(all256))).toEqual(all256)
    })

    it('길이를 유지하고 입력을 바꾸지 않는다', async () => {
        const input = new Uint8Array([1, 2, 3])
        const out = await encodeRPack(input)
        expect(out).toHaveLength(3)
        expect(input).toEqual(new Uint8Array([1, 2, 3]))
        expect(out).not.toBe(input)
    })

    it('빈 입력', async () => {
        expect(await encodeRPack(new Uint8Array(0))).toEqual(new Uint8Array(0))
        expect(await decodeRPack(new Uint8Array(0))).toEqual(new Uint8Array(0))
    })

    it('표와 같은 값으로 바꾼다 (표의 첫 바이트 기준)', async () => {
        const map = new Uint8Array(Buffer.from(rpackMapBase64, 'base64'))
        const out = await encodeRPack(new Uint8Array([0, 255]))
        expect(Array.from(out)).toEqual([map[0], map[255]])
        const back = await decodeRPack(new Uint8Array([0, 255]))
        expect(Array.from(back)).toEqual([map[256], map[511]])
    })
})
