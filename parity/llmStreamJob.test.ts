// 사설망 스트리밍 작업의 원본 교차 확인.
// 원본 브라우저 쪽(reference/src/ts/globalApi.svelte.ts 의 fetchNative → fetchViaProxyJobWs)과 원본 서버 쪽(reference/server/node/server.cjs 의
// /proxy-stream-jobs 작업 코드)을 그대로 실행해, 이 프로젝트의 createNodeHttpClient(src/adapters/http)가 내는 결과와 바깥 서버가 받는 요청을 비교한다.
// 바깥 서버는 시험 안에서 node:http 로 127.0.0.1 에 띄운 진짜 서버다(대본에 따라 응답). 원본과 이 프로젝트를 차례로 같은 대본으로 돌린다.
// 서버 코드를 잘라 와 돌리는 방법은 parity/helpers/llmStreamJobNet.ts 에 있다.
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createNodeHttpClient } from '../src/adapters/http/nodeHttpClient'
import type { FetchNativeArgs } from '../src/ports/http'
import { installNet, PARITY_CLIENT_IP } from './helpers/llmCoreNet'
import type { Responder } from './helpers/llmCoreNet'
import { installStreamJobNet } from './helpers/llmStreamJobNet'
import type { StreamJobNet } from './helpers/llmStreamJobNet'
import { prepareOriginalDb } from './helpers/originalDb'

// ---- 바깥 서버 ----
interface OuterRec {
  method: string
  url: string
  headers: http.IncomingHttpHeaders
  // 본문 바이트(base64)
  body: string
  // 이 요청의 연결(응답)이 닫혔는가, 그때 응답을 끝까지 보낸 상태였는가
  closed: boolean
  finishedNormally: boolean
}

type Later = (ms: number, fn: () => void) => void
type Script = (res: http.ServerResponse, later: Later) => void

interface Outer {
  origin: string
  records: OuterRec[]
  reset(): void
  close(): Promise<void>
}

async function startOuter(script: Script): Promise<Outer> {
  let records: OuterRec[] = []
  const timers = new Set<NodeJS.Timeout>()
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = []
    req.on('data', (c: Buffer) => chunks.push(c))
    req.on('end', () => {
      const rec: OuterRec = {
        method: req.method ?? '',
        url: req.url ?? '',
        headers: req.headers,
        body: Buffer.concat(chunks).toString('base64'),
        closed: false,
        finishedNormally: false,
      }
      records.push(rec)
      res.on('close', () => {
        rec.closed = true
        rec.finishedNormally = res.writableFinished
      })
      const later: Later = (ms, fn) => {
        const t = setTimeout(() => {
          timers.delete(t)
          if (!res.destroyed && !res.writableEnded) fn()
        }, ms)
        timers.add(t)
      }
      script(res, later)
    })
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = (server.address() as AddressInfo).port
  return {
    origin: `http://127.0.0.1:${port}`,
    get records() {
      return records
    },
    reset() {
      records = []
    },
    close: () => new Promise<void>((resolve) => {
      for (const t of timers) clearTimeout(t)
      timers.clear()
      server.closeAllConnections()
      server.close(() => resolve())
    }),
  } as Outer
}

// 바깥 서버가 받은 요청이 모두 닫힐 때까지 기다린다(최대 4초).
async function waitOuterClosed(outer: Outer): Promise<void> {
  const until = Date.now() + 4000
  while (Date.now() < until && outer.records.some((r) => !r.closed)) {
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
}

// ---- 관찰 ----
interface Observed {
  status: number
  headers: Record<string, string>
  text: string
  extra?: unknown
}

function sortedHeadersWithoutDate(h: Headers): Record<string, string> {
  const out: Record<string, string> = {}
  for (const k of [...h.keys()].map((x) => x.toLowerCase()).sort()) {
    if (k !== 'date') out[k] = h.get(k) as string
  }
  return out
}

async function observe(res: Response): Promise<Observed> {
  const text = await res.text()
  return { status: res.status, headers: sortedHeadersWithoutDate(res.headers), text }
}

type Settled<T> = { value: T } | { thrown: { text: string, name: string } }

async function settle<T>(fn: () => Promise<T>): Promise<Settled<T>> {
  try {
    return { value: await fn() }
  } catch (e) {
    return { thrown: { text: String(e), name: (e as any)?.name } }
  }
}

interface Ctx {
  controller: AbortController
  // 원본 쪽에서만 있다
  stream: StreamJobNet | null
}

type Drive = (start: () => Promise<Response>, ctx: Ctx) => Promise<Observed>

interface CaseDef {
  script?: Script
  // 주소를 바꾸는 사례(서버 판정으로 사설망이 아닌 주소)에서 쓴다. 기본은 바깥 서버의 /v1/chat/completions.
  url?: string
  requestTimeoutMs?: number
  preAborted?: boolean
  responders?: Responder[]
  drive?: Drive
}

interface SideResult {
  result: Settled<Observed>
  outer: Pick<OuterRec, 'method' | 'url' | 'headers' | 'body' | 'closed' | 'finishedNormally'>[]
  proxy2: unknown[]
  stream: StreamJobNet | null
  counters: StreamJobNet['counters'] | null
}

const requestBody = '{"model":"m","stream":true}'
const requestHeaders = { 'content-type': 'application/json', authorization: 'Bearer test-key' }

async function quiet<T>(fn: () => Promise<T>): Promise<T> {
  const spies = [
    vi.spyOn(console, 'log').mockImplementation(() => undefined),
    vi.spyOn(console, 'error').mockImplementation(() => undefined),
    vi.spyOn(console, 'warn').mockImplementation(() => undefined),
    vi.spyOn(console, 'info').mockImplementation(() => undefined),
  ]
  try {
    return await fn()
  } finally {
    for (const s of spies) s.mockRestore()
  }
}

const defaultDrive: Drive = async (start) => observe(await start())

function makeArg(def: CaseDef, controller: AbortController): FetchNativeArgs {
  return {
    body: requestBody,
    method: 'POST',
    networkRoute: 'local_network',
    interceptor: 'openai_streaming',
    headers: { ...requestHeaders },
    signal: controller.signal,
    ...(def.requestTimeoutMs !== undefined ? { requestTimeoutMs: def.requestTimeoutMs } : {}),
  }
}

function snapshotOuter(outer: Outer): SideResult['outer'] {
  return outer.records.map((r) => ({ method: r.method, url: r.url, headers: r.headers, body: r.body, closed: r.closed, finishedNormally: r.finishedNormally }))
}

async function runOriginal(def: CaseDef, outer: Outer): Promise<SideResult> {
  const api: any = await import('src/ts/globalApi.svelte')
  const nodeStorageMod: any = await import('src/ts/storage/nodeStorage')
  await prepareOriginalDb({ usePlainFetch: false })
  // 원본 NodeStorage.getProxyAuth(reference/src/ts/storage/nodeStorage.ts:122-129)는 서버 로그인 확인이다. 바깥 세계의 인증이라 정해 둔 값을 돌려주게 한다.
  const proto = nodeStorageMod.NodeStorage.prototype
  const savedAuth = proto.getProxyAuth
  proto.getProxyAuth = async () => 'parity-proxy-auth'
  const stream = installStreamJobNet(def.responders ?? [])
  try {
    const controller = new AbortController()
    if (def.preAborted) controller.abort()
    const url = def.url ?? outer.origin + '/v1/chat/completions'
    const result = await quiet(() => settle(() => (def.drive ?? defaultDrive)(() => api.fetchNative(url, makeArg(def, controller)), { controller, stream })))
    await waitOuterClosed(outer)
    return { result, outer: snapshotOuter(outer), proxy2: stream.net.requests, stream, counters: { ...stream.counters } }
  } finally {
    stream.dispose()
    proto.getProxyAuth = savedAuth
  }
}

async function runProject(def: CaseDef, outer: Outer): Promise<SideResult> {
  const net = installNet(def.responders ?? [])
  try {
    const client = createNodeHttpClient({
      getSettings: () => ({ usePlainFetch: false }),
      forwardedFor: PARITY_CLIENT_IP,
      logger: { debug() {}, info() {}, warn() {}, error() {} } as any,
    })
    const controller = new AbortController()
    if (def.preAborted) controller.abort()
    const url = def.url ?? outer.origin + '/v1/chat/completions'
    const result = await quiet(() => settle(() => (def.drive ?? defaultDrive)(() => client.fetchNative(url, makeArg(def, controller)), { controller, stream: null })))
    await waitOuterClosed(outer)
    return { result, outer: snapshotOuter(outer), proxy2: net.requests, stream: null, counters: null }
  } finally {
    net.restore()
  }
}

const outers: Outer[] = []
afterEach(async () => {
  for (const o of outers.splice(0)) await o.close()
})

// 같은 대본으로 원본과 이 프로젝트를 차례로 돌려 모두 비교하고, 원본 쪽 결과를 돌려준다.
async function both(def: CaseDef): Promise<SideResult> {
  const outer = await startOuter(def.script ?? (() => undefined))
  outers.push(outer)
  const original = await runOriginal(def, outer)
  outer.reset()
  const project = await runProject(def, outer)
  expect(project.result).toEqual(original.result)
  expect(project.outer).toEqual(original.outer)
  expect(project.proxy2).toEqual(original.proxy2)
  return original
}

function value(r: SideResult): Observed {
  if (!('value' in r.result)) throw new Error('reject 로 끝났다: ' + JSON.stringify(r.result))
  return r.result.value
}

const sse = (text: string): { 'content-type': string } => ({ 'content-type': text })

describe('사설망 스트리밍 작업 교차 확인', () => {
  it('정상: 머리와 조각 셋, 끝', async () => {
    const original = await both({
      script: (res, later) => {
        res.writeHead(200, sse('text/event-stream'))
        res.write('data: 1\n\n')
        later(40, () => res.write('data: 2\n\n'))
        later(80, () => res.write('data: 3\n\n'))
        later(120, () => res.end())
      },
    })
    expect(original.counters?.postStatuses).toEqual([200])
    expect(original.counters?.sockets).toBe(1)
    expect(value(original).status).toBe(200)
    expect(value(original).text).toBe('data: 1\n\ndata: 2\n\ndata: 3\n\n')
    expect(original.outer.length).toBe(1)
    expect(original.outer[0].method).toBe('POST')
    expect(original.outer[0].url).toBe('/v1/chat/completions')
    expect(original.outer[0].headers['x-forwarded-for']).toBe(PARITY_CLIENT_IP)
    expect(Buffer.from(original.outer[0].body, 'base64').toString()).toBe(requestBody)
    expect(original.outer[0].finishedNormally).toBe(true)
  })

  it('대상이 429 와 JSON 오류 본문', async () => {
    const original = await both({
      script: (res) => {
        res.writeHead(429, sse('application/json'))
        res.end('{"error":{"message":"rate limited"}}')
      },
    })
    expect(original.counters?.postStatuses).toEqual([200])
    expect(value(original).status).toBe(429)
    expect(value(original).text).toBe('{"error":{"message":"rate limited"}}')
  })

  it('스트림 도중 끊김: 본문은 a 와 Cloudflare/origin timeout 글', async () => {
    const original = await both({
      script: (res, later) => {
        res.writeHead(200, sse('text/event-stream'))
        res.write('a')
        later(60, () => res.socket?.destroy())
      },
    })
    expect(original.counters?.postStatuses).toEqual([200])
    expect(value(original).status).toBe(200)
    expect(value(original).text).toBe('aCloudflare/origin timeout (504). The origin server did not start sending response in time.')
    expect(original.outer[0].finishedNormally).toBe(false)
  })

  it('머리 전 신호 끊김: 100ms 뒤 abort → 499, Aborted, 바깥 쪽 연결이 닫힌다', async () => {
    const original = await both({
      script: () => undefined,
      drive: async (start, ctx) => {
        setTimeout(() => ctx.controller.abort(), 100)
        return observe(await start())
      },
    })
    expect(original.counters?.postStatuses).toEqual([200])
    expect(value(original).status).toBe(499)
    expect(value(original).text).toBe('Aborted')
    expect(original.outer.length).toBe(1)
    expect(original.outer[0].closed).toBe(true)
    expect(original.outer[0].finishedNormally).toBe(false)
  })

  it('머리 전 시간 초과: requestTimeoutMs 300 → 499, Aborted', async () => {
    const original = await both({ script: () => undefined, requestTimeoutMs: 300 })
    expect(original.counters?.postStatuses).toEqual([200])
    expect(value(original).status).toBe(499)
    expect(value(original).text).toBe('Aborted')
    expect(original.outer[0].closed).toBe(true)
    expect(original.outer[0].finishedNormally).toBe(false)
  })

  // 원본 서버는 마감 시각이 지난 작업을 60초마다 한 번 정리한다(server.cjs:1605-1619). 시험이 그 시각을 앞당겨(1150ms) 함수를 직접 부르는 것만 다르다.
  // 이 프로젝트는 마감 타이머로 같은 일을 하므로 따로 부르지 않는다.
  it('머리 뒤 마감: requestTimeoutMs 1000, 본문은 ab', async () => {
    const original = await both({
      requestTimeoutMs: 1000,
      script: (res, later) => {
        res.writeHead(200, sse('text/event-stream'))
        res.write('a')
        later(600, () => res.write('b'))
        later(1300, () => res.write('c'))
        later(1400, () => res.end())
      },
      drive: async (start, ctx) => {
        const timer = setTimeout(() => ctx.stream?.gcTick(), 1150)
        try {
          return await observe(await start())
        } finally {
          clearTimeout(timer)
        }
      },
    })
    expect(original.counters?.postStatuses).toEqual([200])
    expect(value(original).status).toBe(200)
    expect(value(original).text).toBe('ab')
    expect(original.outer[0].finishedNormally).toBe(false)
  })

  it('머리 뒤 신호 끊김: a 를 받은 뒤 abort 해도 끝까지 다 받는다', async () => {
    const original = await both({
      script: (res, later) => {
        res.writeHead(200, sse('text/event-stream'))
        res.write('a')
        later(150, () => res.write('b'))
        later(300, () => {
          res.write('c')
          res.end()
        })
      },
      drive: async (start, ctx) => {
        const res = await start()
        const reader = res.body!.getReader()
        const decoder = new TextDecoder()
        const first = await reader.read()
        let text = decoder.decode(first.value, { stream: true })
        const firstText = text
        ctx.controller.abort()
        while (true) {
          const r = await reader.read()
          if (r.done) break
          text += decoder.decode(r.value, { stream: true })
        }
        return { status: res.status, headers: sortedHeadersWithoutDate(res.headers), text, extra: { firstText } }
      },
    })
    expect(original.counters?.postStatuses).toEqual([200])
    expect(value(original).text).toBe('abc')
    expect(value(original).extra).toEqual({ firstText: 'a' })
    expect(original.outer[0].finishedNormally).toBe(true)
  })

  it('본문 취소: a 를 읽고 cancel. 바깥 서버는 끝까지 쓰고 클라이언트가 먼저 끊지 않는다', async () => {
    const original = await both({
      script: (res, later) => {
        res.writeHead(200, sse('text/event-stream'))
        res.write('a')
        later(150, () => res.write('b'))
        later(300, () => res.end())
      },
      drive: async (start) => {
        const res = await start()
        const reader = res.body!.getReader()
        const first = await reader.read()
        const text = new TextDecoder().decode(first.value)
        await reader.cancel()
        return { status: res.status, headers: sortedHeadersWithoutDate(res.headers), text }
      },
    })
    expect(original.counters?.postStatuses).toEqual([200])
    expect(value(original).text).toBe('a')
    expect(original.outer[0].finishedNormally).toBe(true)
  })

  it('미리 끊긴 신호: 두 쪽 다 reject, String(err)·name 같음, 바깥 요청 0', async () => {
    const original = await both({ script: () => undefined, preAborted: true })
    expect('thrown' in original.result).toBe(true)
    expect(original.outer).toEqual([])
    // 원본은 작업 만들기 fetch 를 시도하지만 신호 때문에 처리 함수까지 가지 못하고 reject 한다.
    expect(original.counters?.postAttempts).toBeGreaterThanOrEqual(1)
    expect(original.counters?.postHandled).toBe(0)
  })

  it('서버 판정으로 사설망이 아닌 주소(http://litellm:4000/v1): 작업 만들기 400 → /proxy2 로 물러난다', async () => {
    const original = await both({
      url: 'http://litellm:4000/v1/chat/completions',
      responders: [() => new Response('data: x\n\n', { status: 200, headers: { 'content-type': 'text/event-stream' } })],
    })
    expect(original.counters?.postStatuses).toEqual([400])
    expect(original.counters?.sockets).toBe(0)
    expect(original.proxy2.length).toBe(1)
    expect(value(original).status).toBe(200)
    expect(value(original).text).toBe('data: x\n\n')
  })
})
