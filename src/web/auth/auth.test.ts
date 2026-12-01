import { createHash } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { createClock, createMemoryBlobStore } from '../../app/session/session.testkit'
import { createDeviceAuth, hashToken, KNOWN_KEY } from './deviceAuth'
import { createPasswordStore, digestPassword, PASSWORD_KEY } from './passwordStore'
import { createRateLimiter } from './rateLimiter'

describe('비밀번호 해시', () => {
    it('SHA-256 16진수다(원본 /api/crypto 와 같다)', () => {
        // 표준 시험 값: SHA-256("abc"), SHA-256("")
        expect(digestPassword('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
        expect(digestPassword('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
        // 글자를 UTF-8 바이트로 바꿔 해시한다(원본 Buffer.from(data, 'utf-8'))
        expect(digestPassword('비밀')).toBe(createHash('sha256').update(new Uint8Array([0xeb, 0xb9, 0x84, 0xeb, 0xb0, 0x80])).digest('hex'))
    })
})

describe('비밀번호 저장', () => {
    it('저장 형식은 해시 글자이고, 한 번 정하면 바꾸지 못하고, 다시 읽어도 같다', async () => {
        const store = createMemoryBlobStore()
        const password = createPasswordStore(store)
        await password.load()
        expect(password.isSet()).toBe(false)
        expect(password.verify('x')).toBe(false)
        await password.set('pw')
        expect(new TextDecoder().decode((await store.get(PASSWORD_KEY))!)).toBe(digestPassword('pw'))
        expect(password.isSet()).toBe(true)
        expect(password.verify('pw')).toBe(true)
        expect(password.verify('pw ')).toBe(false)
        expect(password.verify('PW')).toBe(false)
        await expect(password.set('other')).rejects.toThrow('already set')
        const again = createPasswordStore(store)
        await again.load()
        expect(again.verify('pw')).toBe(true)
    })

    it('빈 비밀번호도 정할 수 있다(원본은 빈 글자의 해시를 받는다)', async () => {
        const password = createPasswordStore(createMemoryBlobStore())
        await password.load()
        await password.set('')
        expect(password.verify('')).toBe(true)
        expect(password.verify('a')).toBe(false)
    })

    it('저장된 값 앞뒤의 공백·줄바꿈은 무시하고 비교한다', async () => {
        const store = createMemoryBlobStore()
        await store.set(PASSWORD_KEY, new TextEncoder().encode(`  ${digestPassword('pw')}\r\n`))
        const password = createPasswordStore(store)
        await password.load()
        expect(password.verify('pw')).toBe(true)
    })
})

describe('로그인한 브라우저 목록', () => {
    it('토큰을 만들어 해시만 저장하고, 다시 읽어도 알아본다', async () => {
        const store = createMemoryBlobStore()
        let n = 0
        const ids = { uuid: () => `aaaaaaaa-0000-0000-0000-${String(++n).padStart(12, '0')}` }
        const auth = createDeviceAuth({ store, ids })
        await auth.load()
        expect(auth.isKnown('nope')).toBe(false)
        expect(auth.isKnown(undefined)).toBe(false)
        expect(auth.isKnown('')).toBe(false)
        expect(auth.keyOf('nope')).toBeUndefined()

        const token = await auth.register()
        // 식별자 두 개를 이어 붙이되 '-' 는 뺀다(쿠키에 쓸 수 있는 글자만)
        expect(token).toBe('aaaaaaaa000000000000000000000001aaaaaaaa000000000000000000000002')
        expect(auth.isKnown(token)).toBe(true)
        expect(auth.keyOf(token)).toBe(hashToken(token))
        expect(hashToken(token)).toBe(createHash('sha256').update(token).digest('hex'))
        const saved = new TextDecoder().decode((await store.get(KNOWN_KEY))!)
        expect(JSON.parse(saved)).toEqual([hashToken(token)])
        expect(saved).not.toContain(token)

        const second = await auth.register()
        expect(second).not.toBe(token)
        const again = createDeviceAuth({ store, ids })
        await again.load()
        expect(again.isKnown(token)).toBe(true)
        expect(again.isKnown(second)).toBe(true)
        expect(JSON.parse(new TextDecoder().decode((await store.get(KNOWN_KEY))!))).toHaveLength(2)
    })

    it('동시에 올린 두 로그인이 서로를 지우지 않는다', async () => {
        const store = createMemoryBlobStore()
        let n = 0
        const auth = createDeviceAuth({ store, ids: { uuid: () => `id-${++n}` } })
        await auth.load()
        const [a, b] = await Promise.all([auth.register(), auth.register()])
        expect(auth.isKnown(a)).toBe(true)
        expect(auth.isKnown(b)).toBe(true)
        expect(JSON.parse(new TextDecoder().decode((await store.get(KNOWN_KEY))!))).toHaveLength(2)
    })
})

describe('횟수 제한(고정 창)', () => {
    it('창 안에서 max 번째까지 받고 그다음부터 거절한다. 창은 첫 요청에서 시작한다', () => {
        const clock = createClock(1000)
        const limiter = createRateLimiter({ clock, windowMs: 30_000, max: 3 })
        const r1 = limiter.hit('a')
        expect(r1).toMatchObject({ allowed: true, limit: 3, remaining: 2, resetInSec: 30 })
        clock.value += 10_000
        expect(limiter.hit('a')).toMatchObject({ allowed: true, remaining: 1, resetInSec: 20 })
        expect(limiter.hit('a')).toMatchObject({ allowed: true, remaining: 0 })
        expect(limiter.hit('a')).toMatchObject({ allowed: false, remaining: 0 })
        // 다른 주소는 따로 센다
        expect(limiter.hit('b').allowed).toBe(true)
        clock.value += 19_999
        expect(limiter.hit('a').allowed).toBe(false)
        clock.value += 1
        expect(limiter.hit('a')).toMatchObject({ allowed: true, remaining: 2 })
    })

    it('끝난 창은 치운다', () => {
        const clock = createClock(0)
        const limiter = createRateLimiter({ clock, windowMs: 1000, max: 1 })
        limiter.hit('a')
        limiter.hit('a')
        clock.value += 1000
        limiter.purge()
        expect(limiter.hit('a')).toMatchObject({ allowed: true, remaining: 0 })
    })
})
