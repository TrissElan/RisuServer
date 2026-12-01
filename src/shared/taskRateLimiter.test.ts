import { afterEach, describe, expect, it, vi } from 'vitest'
import { TaskCanceledError, TaskRateLimiter } from './taskRateLimiter'

const fixedNow = () => 0

afterEach(() => {
    vi.useRealTimers()
})

describe('TaskRateLimiter 생성', () => {
    it('기본 옵션은 분당 20, 동시 5, failFast', () => {
        const l = new TaskRateLimiter(fixedNow)
        expect(l.options).toEqual({ tasksPerMinute: 20, maxConcurrentTasks: 5, failFast: true })
    })

    it('동시 수가 분당 수보다 크면 던진다', () => {
        expect(() => new TaskRateLimiter(fixedNow, { tasksPerMinute: 2, maxConcurrentTasks: 3 }))
            .toThrow('maxConcurrentTasks must be less than tasksPerMinute')
    })

    it('같으면 던지지 않는다', () => {
        expect(() => new TaskRateLimiter(fixedNow, { tasksPerMinute: 3, maxConcurrentTasks: 3 })).not.toThrow()
    })

    it('일부 옵션만 주면 나머지는 기본값', () => {
        const l = new TaskRateLimiter(fixedNow, { failFast: false })
        expect(l.options).toEqual({ tasksPerMinute: 20, maxConcurrentTasks: 5, failFast: false })
    })
})

describe('TaskRateLimiter 실행', () => {
    it('성공하면 {success:true, data}', async () => {
        const l = new TaskRateLimiter(fixedNow)
        expect(await l.executeTask(async () => 42)).toEqual({ success: true, data: 42 })
    })

    it('던지면 {success:false, error}', async () => {
        const l = new TaskRateLimiter(fixedNow)
        const err = new Error('x')
        const r = await l.executeTask(async () => { throw err })
        expect(r.success).toBe(false)
        expect(r.error).toBe(err)
    })

    it('failFast 이면 실패 뒤 대기 중인 작업을 취소한다', async () => {
        const l = new TaskRateLimiter(fixedNow, { maxConcurrentTasks: 1 })
        let ranSecond = false
        const a = l.executeTask(async () => { throw new Error('first') })
        const b = l.executeTask(async () => { ranSecond = true; return 1 })
        const ra = await a
        const rb = await b
        expect(ra.success).toBe(false)
        expect(rb.success).toBe(false)
        expect(rb.error).toBeInstanceOf(TaskCanceledError)
        expect(rb.error?.name).toBe('TaskCanceledError')
        expect(rb.error?.message).toBe('Task canceled due to previous failure')
        expect(ranSecond).toBe(false)
    })

    it('failFast 가 꺼져 있으면 실패해도 다음이 돈다', async () => {
        const l = new TaskRateLimiter(fixedNow, { maxConcurrentTasks: 1, failFast: false })
        const a = l.executeTask(async () => { throw new Error('first') })
        const b = l.executeTask(async () => 'second')
        expect((await a).success).toBe(false)
        expect(await b).toEqual({ success: true, data: 'second' })
    })

    it('동시 실행 수를 넘기지 않는다', async () => {
        const l = new TaskRateLimiter(fixedNow, { tasksPerMinute: 10, maxConcurrentTasks: 2 })
        let running = 0
        let peak = 0
        const task = async () => {
            running++
            peak = Math.max(peak, running)
            await new Promise<void>(r => setTimeout(r, 5))
            running--
            return 1
        }
        const batch = await l.executeBatch([task, task, task, task, task])
        expect(peak).toBe(2)
        expect(batch.successCount).toBe(5)
    })

    it('executeBatch 는 성공/실패 수를 센다', async () => {
        const l = new TaskRateLimiter(fixedNow, { failFast: false })
        const batch = await l.executeBatch<number>([
            async () => 1,
            async () => { throw new Error('no') },
            async () => 3,
        ])
        expect(batch.successCount).toBe(2)
        expect(batch.failureCount).toBe(1)
        expect(batch.allSucceeded).toBe(false)
        expect(batch.results.map(r => r.data)).toEqual([1, undefined, 3])
    })

    it('빈 배치는 allSucceeded', async () => {
        const l = new TaskRateLimiter(fixedNow)
        expect(await l.executeBatch([])).toEqual({ results: [], successCount: 0, failureCount: 0, allSucceeded: true })
    })

    it('큐 변화 콜백: 한 작업이면 [1, 0]', async () => {
        const l = new TaskRateLimiter(fixedNow)
        const seen: number[] = []
        l.taskQueueChangeCallback = (n) => { seen.push(n) }
        await l.executeTask(async () => 0)
        expect(seen).toEqual([1, 0])
    })

    it('큐 변화 콜백: 동시 1개일 때 두 작업이면 [1, 0, 1, 0]', async () => {
        // 1번 push→1, 1번 시작→0, 2번 push→1(동시 한도라 대기), 1번 끝난 뒤 2번 시작→0
        const l = new TaskRateLimiter(fixedNow, { maxConcurrentTasks: 1 })
        const seen: number[] = []
        l.taskQueueChangeCallback = (n) => { seen.push(n) }
        await l.executeBatch([async () => 0, async () => 0])
        expect(seen).toEqual([1, 0, 1, 0])
    })

    it('cancelPendingTasks 는 대기열을 비우고 TaskCanceledError 로 끝낸다', async () => {
        const l = new TaskRateLimiter(fixedNow, { maxConcurrentTasks: 1, failFast: false })
        let release!: () => void
        const gate = new Promise<void>(r => { release = r })
        const a = l.executeTask(async () => { await gate; return 'a' })
        const b = l.executeTask(async () => 'b')
        expect(l.queuedTaskCount).toBe(1)
        l.cancelPendingTasks('stop')
        expect(l.queuedTaskCount).toBe(0)
        const rb = await b
        expect(rb.success).toBe(false)
        expect(rb.error).toBeInstanceOf(TaskCanceledError)
        expect(rb.error?.message).toBe('stop')
        release()
        expect(await a).toEqual({ success: true, data: 'a' })
    })

    it('분당 한도에 걸리면 창이 지난 뒤(60초 + 재시도 100ms)에 시작한다', async () => {
        vi.useFakeTimers()
        let now = 0
        const l = new TaskRateLimiter(() => now, { tasksPerMinute: 2, maxConcurrentTasks: 2 })
        const t = async () => 1
        const first = Promise.all([l.executeTask(t), l.executeTask(t)])
        await first
        let thirdDone = false
        const third = l.executeTask(t).then((r) => { thirdDone = true; return r })
        // 지금 시각 0: 첫 두 작업의 기록이 60000ms 동안 남으므로 60000ms 뒤에 다시 본다.
        now += 59999
        await vi.advanceTimersByTimeAsync(59999)
        expect(thirdDone).toBe(false)
        // 60000ms 시점: 경과가 60000 이라 아직 창 안(<=)이다. 100ms 뒤에 다시 본다.
        now += 1
        await vi.advanceTimersByTimeAsync(1)
        expect(thirdDone).toBe(false)
        now += 99
        await vi.advanceTimersByTimeAsync(99)
        expect(thirdDone).toBe(false)
        now += 1
        await vi.advanceTimersByTimeAsync(1)
        expect(await third).toEqual({ success: true, data: 1 })
        expect(thirdDone).toBe(true)
    })

    it('주입한 시각 함수를 쓴다(타이머를 돌리지 않아도 시각이 60초를 넘으면 바로 시작)', async () => {
        let now = 0
        const l = new TaskRateLimiter(() => now, { tasksPerMinute: 2, maxConcurrentTasks: 2 })
        const t = async () => 1
        await Promise.all([l.executeTask(t), l.executeTask(t)])
        now = 60001
        expect(await l.executeTask(t)).toEqual({ success: true, data: 1 })
    })

    it('주입한 시각의 경과가 정확히 60초이면 바로 시작하지 않는다', async () => {
        vi.useFakeTimers()
        let now = 0
        const l = new TaskRateLimiter(() => now, { tasksPerMinute: 2, maxConcurrentTasks: 2 })
        const t = async () => 1
        await Promise.all([l.executeTask(t), l.executeTask(t)])
        now = 60000
        let done = false
        const third = l.executeTask(t).then((r) => { done = true; return r })
        await vi.advanceTimersByTimeAsync(0)
        expect(done).toBe(false)
        now = 60100
        await vi.advanceTimersByTimeAsync(100)
        expect(await third).toEqual({ success: true, data: 1 })
    })
})

describe('TaskCanceledError', () => {
    it('이름과 메시지', () => {
        const e = new TaskCanceledError('m')
        expect(e).toBeInstanceOf(Error)
        expect(e.name).toBe('TaskCanceledError')
        expect(e.message).toBe('m')
    })
})
