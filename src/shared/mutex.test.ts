import { describe, expect, it } from 'vitest'
import { Mutex } from './mutex'

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

describe('Mutex', () => {
    it('runExclusive 는 한 번에 하나만 돌리고 들어온 순서를 지킨다', async () => {
        const m = new Mutex()
        const log: string[] = []
        const job = (name: string, ms: number) => m.runExclusive(async () => {
            log.push(`${name}:start`)
            await wait(ms)
            log.push(`${name}:end`)
            return name
        })
        const results = await Promise.all([job('a', 20), job('b', 1), job('c', 1)])
        expect(results).toEqual(['a', 'b', 'c'])
        expect(log).toEqual(['a:start', 'a:end', 'b:start', 'b:end', 'c:start', 'c:end'])
    })

    it('콜백이 던져도 잠금이 풀려 다음이 돈다', async () => {
        const m = new Mutex()
        const first = m.runExclusive(async () => { throw new Error('boom') })
        const second = m.runExclusive(async () => 'ok')
        await expect(first).rejects.toThrow('boom')
        await expect(second).resolves.toBe('ok')
    })

    it('acquire 는 release 를 부를 때까지 다음 acquire 를 막는다', async () => {
        const m = new Mutex()
        const release1 = await m.acquire()
        let got = false
        const p = m.acquire().then((r) => { got = true; return r })
        await wait(5)
        expect(got).toBe(false)
        release1()
        const release2 = await p
        expect(got).toBe(true)
        release2()
    })

    it('잠겨 있지 않으면 acquire 는 바로 얻는다', async () => {
        const m = new Mutex()
        const release = await m.acquire()
        release()
        const again = await m.acquire()
        expect(typeof again).toBe('function')
    })
})
