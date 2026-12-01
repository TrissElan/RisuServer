import { afterEach, describe, expect, it, vi } from 'vitest'
import { replaceAsync, Semaphore, sleep } from './async'

afterEach(() => {
    vi.useRealTimers()
})

async function flush() {
    await new Promise<void>(resolve => setTimeout(resolve, 5))
}

describe('sleep', () => {
    it('지정한 시간이 지나야 끝난다', async () => {
        vi.useFakeTimers()
        let done = false
        const p = sleep(100).then(() => { done = true })
        await vi.advanceTimersByTimeAsync(99)
        expect(done).toBe(false)
        await vi.advanceTimersByTimeAsync(1)
        await p
        expect(done).toBe(true)
    })

    it('0ms 도 끝난다', async () => {
        await expect(sleep(0)).resolves.toBeUndefined()
    })
})

describe('replaceAsync', () => {
    it('일치 순서대로 비동기 결과로 바꾼다', async () => {
        // 'a1b22' 에서 \d+ 는 '1', '22' 순서로 일치한다.
        const out = await replaceAsync('a1b22', /\d+/g, async (m) => `<${m.length}>`)
        expect(out).toBe('a<1>b<2>')
    })

    it('앞쪽 일치가 더 늦게 끝나도 자리는 일치 순서를 따른다', async () => {
        const out = await replaceAsync('x y', /[xy]/g, async (m) => {
            await sleep(m === 'x' ? 15 : 1)
            return m.toUpperCase()
        })
        expect(out).toBe('X Y')
    })

    it('캡처 그룹이 인자로 이어서 넘어간다', async () => {
        // 'x-1 y-22' : 첫 일치 (x-1, x, 1) → '1x', 둘째 (y-22, y, 22) → '22y'
        const out = await replaceAsync('x-1 y-22', /([a-z])-(\d+)/g, async (_all, l, n) => `${n}${l}`)
        expect(out).toBe('1x 22y')
    })

    it('일치가 없으면 원문 그대로이고 함수는 부르지 않는다', async () => {
        let called = 0
        const out = await replaceAsync('abc', /\d/g, async () => { called++; return '' })
        expect(out).toBe('abc')
        expect(called).toBe(0)
    })

    it('빈 문자열도 된다', async () => {
        expect(await replaceAsync('', /x/g, async () => 'y')).toBe('')
    })

    it('g 플래그가 없는 정규식은 matchAll 때문에 TypeError', async () => {
        await expect(replaceAsync('a', /a/, async () => 'b')).rejects.toBeInstanceOf(TypeError)
    })

    it('반환 문자열의 $ 패턴은 해석되지 않는다', async () => {
        // replace 에 함수를 넘기므로 '$&' 는 글자 그대로 들어간다.
        expect(await replaceAsync('a', /a/g, async () => '$&$&')).toBe('$&$&')
    })
})

describe('Semaphore', () => {
    it('최대 수만큼만 바로 얻고 그 다음은 기다린다', async () => {
        const s = new Semaphore(2)
        await s.acquire()
        await s.acquire()
        let got = false
        const p = s.acquire().then(() => { got = true })
        await flush()
        expect(got).toBe(false)
        s.release()
        await p
        expect(got).toBe(true)
    })

    it('기다리는 쪽은 들어온 순서대로 깨운다', async () => {
        const s = new Semaphore(1)
        await s.acquire()
        const order: number[] = []
        const p1 = s.acquire().then(() => { order.push(1) })
        const p2 = s.acquire().then(() => { order.push(2) })
        s.release()
        await p1
        expect(order).toEqual([1])
        s.release()
        await p2
        expect(order).toEqual([1, 2])
    })

    it('얻지 않고 release 해도 최대 수를 넘어 늘지 않는다', async () => {
        const s = new Semaphore(1)
        s.release()
        s.release()
        await s.acquire()
        let got = false
        void s.acquire().then(() => { got = true })
        await flush()
        expect(got).toBe(false)
    })

    it('release 가 기다리는 쪽에 자리를 넘기면 빈 자리는 늘지 않는다', async () => {
        const s = new Semaphore(1)
        await s.acquire()
        const p = s.acquire()
        s.release()
        await p
        // 자리는 p 가 쥐고 있다. 세 번째는 기다려야 한다.
        let got = false
        void s.acquire().then(() => { got = true })
        await flush()
        expect(got).toBe(false)
    })

    it('max 0 이면 release 전까지 아무도 얻지 못한다', async () => {
        const s = new Semaphore(0)
        let got = false
        const p = s.acquire().then(() => { got = true })
        await flush()
        expect(got).toBe(false)
        s.release()
        await p
        expect(got).toBe(true)
    })
})
