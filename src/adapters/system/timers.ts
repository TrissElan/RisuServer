// 기다림과 타이머의 Node 구현. 처리 로직은 setTimeout 을 직접 쓰지 않고 이것을 인자로 받는다.

export interface SystemTimers {
    // 원본: reference/src/ts/util.ts:40-42 (sleep)
    sleep(ms: number): Promise<void>
    // 다른 일이 돌 차례를 한 번 준다
    yieldTurn(): Promise<void>
    setTimeout(fn: () => void, ms: number): unknown
    clearTimeout(handle: unknown): void
    // ms 마다 fn 을 부른다. 돌려준 함수를 부르면 멈춘다. 프로세스를 붙잡지 않는다.
    every(ms: number, fn: () => void): () => void
    // ms 뒤에 fn 을 한 번 부른다. 돌려준 함수를 부르면 취소한다. 프로세스를 붙잡지 않는다.
    after(ms: number, fn: () => void): () => void
}

// 원본: reference/src/ts/util.ts:40-42
export function createSystemTimers(): SystemTimers {
    return {
        sleep: (ms) => new Promise<void>((resolve) => { setTimeout(resolve, ms) }),
        yieldTurn: () => new Promise<void>((resolve) => { setImmediate(resolve) }),
        setTimeout: (fn, ms) => setTimeout(fn, ms),
        clearTimeout: (handle) => clearTimeout(handle as NodeJS.Timeout),
        every(ms, fn) {
            const handle = setInterval(fn, ms)
            handle.unref()
            return () => clearInterval(handle)
        },
        after(ms, fn) {
            const handle = setTimeout(fn, ms)
            handle.unref()
            return () => clearTimeout(handle)
        },
    }
}
