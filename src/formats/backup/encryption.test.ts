import { createCipheriv, createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
    decryptBackupDatabase,
    encodeEncryptionMeta,
    encryptBackupDatabase,
    parseEncryptionMeta,
} from './encryption'

const enc = (s: string) => new TextEncoder().encode(s)

describe('encryption meta', () => {
    it('{"time":..,"type":"account"} 순서로 쓴다', () => {
        expect(new TextDecoder().decode(encodeEncryptionMeta(1700000000000))).toBe('{"time":1700000000000,"type":"account"}')
    })

    it('쓴 것을 읽는다', () => {
        expect(parseEncryptionMeta(encodeEncryptionMeta(123))).toEqual({ status: 'encrypted', time: 123 })
    })

    it('type 이 다르거나 time 이 없거나 0 이면 invalid', () => {
        expect(parseEncryptionMeta(enc('{"type":"none","time":5}'))).toEqual({ status: 'invalid' })
        expect(parseEncryptionMeta(enc('{"type":"account"}'))).toEqual({ status: 'invalid' })
        expect(parseEncryptionMeta(enc('{"type":"account","time":0}'))).toEqual({ status: 'invalid' })
    })

    it('JSON 이 아니거나 null 이면 unreadable', () => {
        expect(parseEncryptionMeta(enc('not json')).status).toBe('unreadable')
        expect(parseEncryptionMeta(enc('null')).status).toBe('unreadable')
    })
})

describe('encryptBackupDatabase', () => {
    it('키의 SHA-256 을 AES-256-GCM 키로, 0 으로 채운 12바이트 IV 로 암호화한 것(암호문 + 태그 16바이트)과 같다', async () => {
        const key = 'my-secret-key'
        const plain = enc('hello backup database')
        const cipher = createCipheriv('aes-256-gcm', createHash('sha256').update(key).digest(), Buffer.alloc(12))
        const expected = Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()])
        expect([...await encryptBackupDatabase(plain, key)]).toEqual([...expected])
    })

    it('같은 키로 되돌린다', async () => {
        const plain = new Uint8Array([0, 1, 2, 3, 250, 251])
        const out = await decryptBackupDatabase(await encryptBackupDatabase(plain, 'k'), 'k')
        expect([...out]).toEqual([...plain])
    })

    it('키가 틀리면 던진다', async () => {
        const encrypted = await encryptBackupDatabase(enc('data'), 'right')
        await expect(decryptBackupDatabase(encrypted, 'wrong')).rejects.toThrow()
    })

    it('깨진 암호문이면 던진다', async () => {
        const encrypted = await encryptBackupDatabase(enc('data'), 'k')
        encrypted[0] ^= 1
        await expect(decryptBackupDatabase(encrypted, 'k')).rejects.toThrow()
    })
})
