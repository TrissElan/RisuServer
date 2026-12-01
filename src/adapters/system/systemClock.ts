// Clock 의 Node 구현. 원본이 Date.now() 로 읽던 현재 시각이다.
import type { Clock } from '../../ports/clock'

// 원본: reference/src/ts/**/* 의 Date.now()
export function createSystemClock(): Clock {
    return { now: () => Date.now() }
}
