// 플러그인 교차 확인 공통 도우미. 원본·이 프로젝트 양쪽에서 같은 모양으로 쓰는 작은 것들.
import { vi } from 'vitest'

export type Settled<T> = { ok: T } | { err: string }

export async function settle<T>(fn: () => Promise<T> | T): Promise<Settled<T>> {
  try {
    return { ok: await fn() }
  } catch (e: any) {
    return { err: (typeof e === 'string' ? 'string:' : 'error:') + (e instanceof Error ? e.message : String(e)) }
  }
}

// 글자로 바꾼 로그 한 줄
export function fmtArg(x: unknown): string {
  if (typeof x === 'string') return x
  if (x instanceof Error) return 'Error:' + x.message
  try {
    return JSON.stringify(x)
  } catch {
    return String(x)
  }
}

export interface ConsoleTap {
  // 'warn' | 'error' | 'log' 별로 부른 순서대로 쌓인 글
  lines: { level: 'warn' | 'error' | 'log'; text: string }[]
  restore(): void
}

// 원본이 console 로 남기는 것을 가로챈다(이 프로젝트의 Logger 와 비교하려고). 출력은 막는다.
export function tapConsole(): ConsoleTap {
  const lines: ConsoleTap['lines'] = []
  const spies = (['warn', 'error', 'log'] as const).map((level) =>
    vi.spyOn(console, level).mockImplementation((...args: unknown[]) => {
      lines.push({ level, text: args.map(fmtArg).join(' ') })
    }),
  )
  return {
    lines,
    restore() {
      for (const s of spies) s.mockRestore()
    },
  }
}

// JSON 으로 바꿔 한 번 돌린 값(원본의 $state 프록시도 일반 값이 된다)
export function plainJson<T>(v: T): T {
  if (v === undefined) return v
  return JSON.parse(JSON.stringify(v))
}

// 이 프로젝트의 Logger 모양(src/ports/logger.ts)을 받아 쌓는 가짜. 원본 console 의 log, warn, error 에 대응한다.
export interface RecordedLogger {
  lines: { level: 'warn' | 'error' | 'log'; text: string }[]
  logger: { debug(...a: unknown[]): void; info(...a: unknown[]): void; warn(...a: unknown[]): void; error(...a: unknown[]): void }
}

export function recordedLogger(): RecordedLogger {
  const lines: RecordedLogger['lines'] = []
  const push = (level: 'warn' | 'error' | 'log') => (...args: unknown[]) => {
    lines.push({ level, text: args.map(fmtArg).join(' ') })
  }
  return {
    lines,
    logger: { debug: () => {}, info: push('log'), warn: push('warn'), error: push('error') },
  }
}
