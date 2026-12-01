// 시각·난수·기다림을 양쪽에서 같게 고정한다. 원본은 Date.now, Math.random(lodash 포함), setTimeout 을 직접 쓴다(stableDiff.ts, tts.ts, ttsHooks.ts).
// 기다림(500ms 이상)은 실제로 기다리지 않고 가짜 시계만 그만큼 앞으로 보낸다. 기다린 길이는 기록한다.
import { vi } from 'vitest'

export interface VirtualTime {
  sleeps: number[]
  now(): number
  reset(start?: number): void
  restore(): void
}

const WAIT_THRESHOLD = 500

export function installVirtualTime(start = 1_700_000_000_000): VirtualTime {
  let now = start
  const sleeps: number[] = []
  const realSetTimeout = globalThis.setTimeout
  const dateSpy = vi.spyOn(Date, 'now').mockImplementation(() => now)
  ;(globalThis as any).setTimeout = ((fn: (...a: any[]) => void, ms?: number, ...args: any[]) => {
    if (typeof ms === 'number' && ms >= WAIT_THRESHOLD) {
      sleeps.push(ms)
      now += ms
      return realSetTimeout(fn, 0, ...args)
    }
    return realSetTimeout(fn, ms, ...args)
  }) as any
  return {
    sleeps,
    now: () => now,
    reset(s = start) {
      now = s
      sleeps.length = 0
    },
    restore() {
      ;(globalThis as any).setTimeout = realSetTimeout
      dateSpy.mockRestore()
    },
  }
}

// 정해 둔 수열을 돌려주는 난수. 양쪽이 같은 순서로 부르면 같은 값을 받는다.
export interface FakeRandom {
  calls: number
  reset(): void
  next(): number
}

export function makeFakeRandom(): FakeRandom {
  const values = [0.1234, 0.5678, 0.9012, 0.3456, 0.7890, 0.2345, 0.6789, 0.0123]
  const r: FakeRandom = {
    calls: 0,
    reset() {
      r.calls = 0
    },
    next() {
      const v = values[r.calls % values.length]
      r.calls += 1
      return v
    },
  }
  return r
}
