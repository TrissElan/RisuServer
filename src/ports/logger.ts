// 로그를 남기는 곳. 원본이 console 을 직접 부르던 자리 중 남겨야 하는 것에 쓴다.
export interface Logger {
    debug(...args: unknown[]): void
    info(...args: unknown[]): void
    warn(...args: unknown[]): void
    error(...args: unknown[]): void
}
