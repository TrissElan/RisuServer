// 고정 창 횟수 제한. 원본의 express-rate-limit 설정과 같은 규칙이다(reference/server/node/server.cjs:104-124).
//  - 창은 그 주소의 첫 요청에서 시작해 windowMs 뒤에 끝난다. 창 안에서 max 번째까지 받고 그다음 요청부터 거절한다.
//  - 성공한 요청도 센다.
import type { Clock } from '../../ports/clock'

export interface RateLimiter {
    // 요청 하나를 센다. allowed 가 거짓이면 거절해야 한다.
    hit(key: string): { allowed: boolean, limit: number, remaining: number, resetInSec: number }
    // 끝난 창을 치운다.
    purge(): void
}

export function createRateLimiter(deps: { clock: Clock, windowMs: number, max: number }): RateLimiter {
    const windows = new Map<string, { count: number, resetAt: number }>()
    return {
        hit(key) {
            const now = deps.clock.now()
            let entry = windows.get(key)
            if (!entry || now >= entry.resetAt) {
                entry = { count: 0, resetAt: now + deps.windowMs }
                windows.set(key, entry)
            }
            entry.count++
            return {
                allowed: entry.count <= deps.max,
                limit: deps.max,
                remaining: Math.max(0, deps.max - entry.count),
                resetInSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
            }
        },
        purge() {
            const now = deps.clock.now()
            for (const [key, entry] of windows) {
                if (now >= entry.resetAt) {
                    windows.delete(key)
                }
            }
        },
    }
}
