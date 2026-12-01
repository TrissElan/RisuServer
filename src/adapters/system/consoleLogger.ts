// Logger 의 Node 구현. 원본이 console 로 남기던 것과 같은 자리에 남긴다.
import type { Logger } from '../../ports/logger'

// 원본: reference/src/ts/**/* 의 console.log, console.warn, console.error
export function createConsoleLogger(): Logger {
    return {
        debug: (...args) => console.debug(...args),
        info: (...args) => console.log(...args),
        warn: (...args) => console.warn(...args),
        error: (...args) => console.error(...args),
    }
}
