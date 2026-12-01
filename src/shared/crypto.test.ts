import { createCipheriv, createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { decryptBuffer, encryptBuffer, hasher } from './crypto'

// 원본 알고리즘을 node:crypto 로 따로 계산한 값: 키 = SHA-256(키 문자열), IV = 12바이트 0, AES-256-GCM, 결과 = 암호문 + 16바이트 태그
function expectedCipher(data: Uint8Array, keys: string): Uint8Array {
    const key = createHash('sha256').update(keys, 'utf8').digest()
    const cipher = createCipheriv('aes-256-gcm', key, Buffer.alloc(12))
    const body = Buffer.concat([cipher.update(data), cipher.final()])
    return new Uint8Array(Buffer.concat([body, cipher.getAuthTag()]))
}

describe('encryptBuffer', () => {
    it('암호문 바이트가 같은 알고리즘의 독립 계산과 일치한다', async () => {
        const data = new Uint8Array([1, 2, 3, 4, 5, 250, 0])
        const out = new Uint8Array(await encryptBuffer(data, 'secret'))
        expect(out).toEqual(expectedCipher(data, 'secret'))
        expect(out.length).toBe(data.length + 16)
    })

    it('빈 입력은 태그 16바이트뿐', async () => {
        const out = new Uint8Array(await encryptBuffer(new Uint8Array(0), 'k'))
        expect(out).toEqual(expectedCipher(new Uint8Array(0), 'k'))
        expect(out.length).toBe(16)
    })

    it('한글 키도 UTF-8 로 해시한다', async () => {
        const data = new TextEncoder().encode('안녕')
        const out = new Uint8Array(await encryptBuffer(data, '비밀번호'))
        expect(out).toEqual(expectedCipher(data, '비밀번호'))
    })

    it('같은 입력이면 같은 결과 (IV 가 고정)', async () => {
        const data = new Uint8Array([9, 9])
        expect(new Uint8Array(await encryptBuffer(data, 'k'))).toEqual(new Uint8Array(await encryptBuffer(data, 'k')))
    })

    it('Buffer 의 일부 구간(subarray)도 그 구간만 암호화한다', async () => {
        const whole = Buffer.from([0, 1, 2, 3, 4, 0])
        const part = whole.subarray(1, 5)
        expect(new Uint8Array(await encryptBuffer(part, 'k'))).toEqual(expectedCipher(new Uint8Array([1, 2, 3, 4]), 'k'))
    })
})

describe('decryptBuffer', () => {
    it('독립 계산으로 만든 암호문을 푼다', async () => {
        const data = new Uint8Array([7, 8, 9])
        const out = new Uint8Array(await decryptBuffer(expectedCipher(data, 'pw'), 'pw'))
        expect(out).toEqual(data)
    })

    it('encrypt 후 decrypt 하면 원문', async () => {
        const data = new TextEncoder().encode('hello 🌏')
        const enc = new Uint8Array(await encryptBuffer(data, 'k'))
        expect(new Uint8Array(await decryptBuffer(enc, 'k'))).toEqual(data)
    })

    it('키가 틀리면 던진다', async () => {
        const enc = new Uint8Array(await encryptBuffer(new Uint8Array([1]), 'k'))
        await expect(decryptBuffer(enc, 'other')).rejects.toBeDefined()
    })

    it('한 바이트라도 바뀌면 던진다', async () => {
        const enc = new Uint8Array(await encryptBuffer(new Uint8Array([1, 2, 3]), 'k'))
        enc[0] ^= 1
        await expect(decryptBuffer(enc, 'k')).rejects.toBeDefined()
    })

    it('태그보다 짧은 입력은 던진다', async () => {
        await expect(decryptBuffer(new Uint8Array(15), 'k')).rejects.toBeDefined()
    })
})

describe('hasher', () => {
    it('빈 입력의 SHA-256', async () => {
        expect(await hasher(new Uint8Array(0))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
    })
    it("'abc' 의 SHA-256", async () => {
        expect(await hasher(new TextEncoder().encode('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    })
    it('소문자 16진 64글자', async () => {
        expect(await hasher(new Uint8Array([0xff, 0x00]))).toMatch(/^[0-9a-f]{64}$/)
    })
})
