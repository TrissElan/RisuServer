// 이미지 생성·TTS·번역 교차 확인이 함께 쓰는 틀. 이 프로젝트 쪽 알림 가짜, 이 프로젝트의 HttpClient, 결과 모으기.
import { createNodeHttpClient } from '../../src/adapters/http/nodeHttpClient'
import type { HttpClient } from '../../src/ports/http'
import { alertHistory } from './ui'

export interface Notice {
  type: string
  msg: string
}

// 원본: reference/src/ts/alert.ts:31-74 (alertError 의 글 다듬기). UserDialog.alertError 는 구현하는 쪽이 이 다듬기를 한다(src/ports/userDialog.ts).
export function normalizeAlertError(msg: string | Error): string | null {
  if (typeof msg !== 'string') {
    try {
      if (msg instanceof Error) {
        msg = msg.message
      } else {
        msg = JSON.stringify(msg)
      }
    } catch {
      msg = `${msg}`
    }
  }
  msg = (msg as string).trim()
  if (msg === '{}') return null
  return msg
}

export interface ProjectNotices {
  list: Notice[]
  alertError(msg: string | Error): void
  alertNormal(msg: string): void
}

export function makeProjectNotices(): ProjectNotices {
  const list: Notice[] = []
  return {
    list,
    alertError(msg) {
      const m = normalizeAlertError(msg)
      if (m !== null) list.push({ type: 'error', msg: m })
    },
    alertNormal(msg) {
      list.push({ type: 'normal', msg })
    },
  }
}

// 원본 쪽 알림 기록에서 mark 이후의 것. 'none' 은 화면을 닫는 신호라 뺀다.
export function originalNotices(mark: number): Notice[] {
  return alertHistory
    .slice(mark)
    .filter((a) => a.type !== 'none')
    .map((a) => ({ type: a.type, msg: a.msg }))
}

export async function settle<T>(fn: () => Promise<T>): Promise<{ ok: T } | { err: string }> {
  try {
    return { ok: await fn() }
  } catch (e) {
    return { err: (typeof e === 'string' ? 'string:' : 'error:') + (e instanceof Error ? e.message : String(e)) }
  }
}

// 이 프로젝트의 진짜 HttpClient(Node 구현). 전역 fetch(바깥 세계 가짜)를 부른다.
export function makeProjectHttp(getUsePlainFetch: () => boolean): HttpClient {
  return createNodeHttpClient({ getSettings: () => ({ usePlainFetch: getUsePlainFetch() }) })
}

export function toU8(s: string): Uint8Array {
  return new Uint8Array(Buffer.from(s, 'utf-8'))
}
