// 사설망 스트리밍 작업(/proxy-stream-jobs) 교차 확인용 가짜 네트워크.
// 원본 브라우저 쪽(reference/src/ts/globalApi.svelte.ts 의 fetchNative → fetchViaProxyJobWs)은 그대로 실행하고,
// 원본 서버 쪽(reference/server/node/server.cjs)은 소스 글을 파일에서 그대로 잘라 new Function 으로 실행한다(옮겨 적지 않는다).
// 잘라 오는 것: 92-103 행의 PROXY_STREAM_* 상수와 proxyStreamJobs, 함수 normalizeProxyStreamTimeoutMs, normalizeHeartbeatSec,
// isPrivateIPv4Host, isLocalNetworkHost, sanitizeTargetUrl, normalizeForwardHeaders, normalizeProxyResponseHeaders,
// requestLocalTargetStream, createProxyStreamJob, pushJobEvent, markJobDone, cleanupJob, runProxyStreamJob(500-565),
// app.post('/proxy-stream-jobs') 문(1088-1135), app.delete('/proxy-stream-jobs/:jobId') 문(1137-1147),
// setupProxyStreamWebSocket(1497-1570), 그리고 1605-1619 행 setInterval 의 콜백(아래에서 gcTick 으로 부른다).
// 대신 넣는 바깥 것: http·https·net·crypto(node: 모듈 그대로), Buffer, checkAuth(항상 통과), isAuthorizedJwtHeader(항상 통과),
// authenticatedRouteLimiter(아무것도 안 함), 경로와 처리 함수를 받아 두는 가짜 app, 'upgrade' 처리기를 받아 두는 가짜 server,
// 가짜 WebSocketServer(handleUpgrade 가 서버 쪽 가짜 소켓을 만들어 콜백을 부르고 on/emit('connection') 을 한다).
// setInterval·clearInterval 은 진짜 타이머를 부르되, 끝낼 때 남은 것을 모두 지우려고 기록한다.
// 브라우저 쪽 바깥 것: 전역 fetch 가짜('/proxy-stream-jobs' POST·DELETE 는 잘라 온 처리 함수로, 그 밖은 installNet 으로),
// 전역 WebSocket 가짜(만들어지면 다음 차례에 'upgrade' 처리기를 부르고 두 쪽 소켓을 잇는다).
import crypto from 'node:crypto'
import { Buffer as NodeBuffer } from 'node:buffer'
import http from 'node:http'
import https from 'node:https'
import * as net from 'node:net'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { assertBrowserFetchInit, installNet, PARITY_CLIENT_IP } from './llmCoreNet'
import type { NetHandle, Responder } from './llmCoreNet'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

function sliceBetween(src: string, startMarker: string, endMarker: string, endInclusive: boolean): string {
  const start = src.indexOf(startMarker)
  if (start < 0) throw new Error('server.cjs 에서 못 찾음: ' + startMarker)
  const end = src.indexOf(endMarker, start)
  if (end < 0) throw new Error('server.cjs 에서 끝을 못 찾음: ' + startMarker)
  return src.slice(start, endInclusive ? end + endMarker.length : end)
}

// 줄머리의 닫는 중괄호 한 줄('}')이 함수의 끝이다.
function sliceFunction(src: string, startMarker: string): string {
  return sliceBetween(src, startMarker, '\n}\n', true)
}

let cachedSource: string | null = null
let cachedGcTick: string | null = null
function jobSource(): { body: string, gcTick: string } {
  if (cachedSource && cachedGcTick) return { body: cachedSource, gcTick: cachedGcTick }
  const src = readFileSync(path.join(root, 'reference', 'server', 'node', 'server.cjs'), 'utf8')
  cachedSource = [
    sliceBetween(src, 'const PROXY_STREAM_DEFAULT_TIMEOUT_MS', 'const proxyStreamJobs = new Map();', true),
    sliceFunction(src, 'function normalizeProxyStreamTimeoutMs('),
    sliceFunction(src, 'function normalizeHeartbeatSec('),
    sliceFunction(src, 'function isPrivateIPv4Host('),
    sliceFunction(src, 'function isLocalNetworkHost('),
    sliceFunction(src, 'function sanitizeTargetUrl('),
    sliceFunction(src, 'function normalizeForwardHeaders('),
    sliceFunction(src, 'function normalizeProxyResponseHeaders('),
    sliceFunction(src, 'function requestLocalTargetStream('),
    sliceFunction(src, 'function createProxyStreamJob('),
    sliceFunction(src, 'function pushJobEvent('),
    sliceFunction(src, 'function markJobDone('),
    sliceFunction(src, 'function cleanupJob('),
    sliceFunction(src, 'async function runProxyStreamJob('),
    sliceBetween(src, "app.post('/proxy-stream-jobs'", '\n});\n', true),
    sliceBetween(src, "app.delete('/proxy-stream-jobs/:jobId'", '\n});\n', true),
    sliceFunction(src, 'function setupProxyStreamWebSocket('),
  ].join('\n')
  // 1605-1619 행: setInterval(() => { ... }, PROXY_STREAM_GC_INTERVAL_MS) 의 콜백 화살표 함수
  const intervalStart = src.indexOf('setInterval(() => {\n        const now = Date.now();')
  if (intervalStart < 0) throw new Error('server.cjs 에서 못 찾음: 마감 정리 setInterval')
  const arrowStart = intervalStart + 'setInterval('.length
  const arrowEnd = src.indexOf('    }, PROXY_STREAM_GC_INTERVAL_MS);', intervalStart)
  if (arrowEnd < 0) throw new Error('server.cjs 에서 못 찾음: 마감 정리 setInterval 의 끝')
  cachedGcTick = src.slice(arrowStart, arrowEnd + '    }'.length)
  return { body: cachedSource, gcTick: cachedGcTick }
}

// ---- 가짜 웹소켓(서버 쪽 ws 와 브라우저 쪽 WebSocket 을 잇는다). 메시지와 닫힘은 microtask 로 차례대로 전달한다. ----
class FakeClientWs {
  static readonly CONNECTING = 0
  static readonly OPEN = 1
  static readonly CLOSING = 2
  static readonly CLOSED = 3
  readonly OPEN = 1
  readyState = 1
  onmessage: ((ev: { data: string }) => void) | null = null
  onerror: ((ev?: unknown) => void) | null = null
  onclose: ((ev?: unknown) => void) | null = null
  onopen: ((ev?: unknown) => void) | null = null
  peer: FakeServerWs | null = null
  constructor(public url: string, onCreate: (client: FakeClientWs) => void) {
    onCreate(this)
  }
  send(): void {
    // 원본 브라우저 쪽은 보내지 않는다
  }
  close(): void {
    closeBoth(this, this.peer)
  }
}

class FakeServerWs {
  readonly OPEN = 1
  readyState = 1
  handlers: Record<string, ((...args: any[]) => void)[]> = {}
  constructor(public peer: FakeClientWs) {}
  on(event: string, fn: (...args: any[]) => void): this {
    ;(this.handlers[event] ??= []).push(fn)
    return this
  }
  send(text: string): void {
    const peer = this.peer
    queueMicrotask(() => {
      if (peer.readyState === 1) peer.onmessage?.({ data: text })
    })
  }
  close(): void {
    closeBoth(this.peer, this)
  }
}

function closeBoth(client: FakeClientWs, server: FakeServerWs | null): void {
  if (client.readyState === 3) return
  client.readyState = 3
  if (server) server.readyState = 3
  queueMicrotask(() => {
    for (const fn of server?.handlers.close ?? []) fn()
    client.onclose?.()
  })
}

export interface StreamJobCounters {
  // 브라우저 쪽이 '/proxy-stream-jobs' 로 fetch 를 시도한 횟수(미리 끊긴 신호로 거절된 것 포함)
  postAttempts: number
  // 잘라 온 POST 처리 함수가 불린 횟수와 그 응답 상태
  postHandled: number
  postStatuses: number[]
  // 잘라 온 DELETE 처리 함수가 불린 횟수
  deleteHandled: number
  // 웹소켓이 만들어진 횟수
  sockets: number
}

export interface StreamJobNet {
  net: NetHandle
  counters: StreamJobCounters
  // 원본 서버가 60초마다 부르는 마감 정리 함수(1605-1619 행의 콜백)
  gcTick(): void
  // 남은 타이머와 소켓을 모두 닫고 전역을 되돌린다
  dispose(): void
}

type RouteHandler = (req: any, res: any) => Promise<void>

export function installStreamJobNet(responders: Responder[]): StreamJobNet {
  const g = globalThis as any
  const base = installNet(responders)
  const innerFetch = g.fetch
  const previousWebSocket = g.WebSocket
  const counters: StreamJobCounters = { postAttempts: 0, postHandled: 0, postStatuses: [], deleteHandled: 0, sockets: 0 }

  const routes = new Map<string, RouteHandler>()
  const app = {
    post: (p: string, ...h: RouteHandler[]) => { routes.set('POST ' + p, h[h.length - 1]) },
    delete: (p: string, ...h: RouteHandler[]) => { routes.set('DELETE ' + p, h[h.length - 1]) },
  }

  let upgradeHandler: ((req: any, socket: any, head: any) => Promise<void>) | null = null
  const server = {
    on(event: string, fn: any) {
      if (event === 'upgrade') upgradeHandler = fn
    },
  }

  const timers = new Set<any>()
  const trackedSetInterval = (fn: () => void, ms: number) => {
    const t = setInterval(fn, ms)
    timers.add(t)
    return t
  }
  const trackedClearInterval = (t: any) => {
    timers.delete(t)
    clearInterval(t)
  }

  const sockets = new Set<FakeClientWs>()

  class FakeWebSocketServer {
    private connection: ((ws: any, req: any, jobId: string) => void) | null = null
    constructor(_opts: unknown) {}
    on(event: string, fn: any) {
      if (event === 'connection') this.connection = fn
    }
    emit(event: string, ...args: any[]) {
      if (event === 'connection') this.connection?.(args[0], args[1], args[2])
    }
    handleUpgrade(_req: any, _socket: any, _head: any, cb: (ws: any) => void) {
      const client = pendingClients.shift()
      if (!client) throw new Error('가짜 웹소켓: 연결을 기다리는 브라우저 쪽 소켓이 없다')
      const ws = new FakeServerWs(client)
      client.peer = ws
      cb(ws)
    }
  }
  const pendingClients: FakeClientWs[] = []

  const { body, gcTick } = jobSource()
  const factory = new Function(
    'http', 'https', 'net', 'crypto', 'Buffer', 'checkAuth', 'isAuthorizedJwtHeader', 'authenticatedRouteLimiter', 'app', 'WebSocketServer', 'setInterval', 'clearInterval',
    body + '\nconst gcTick = ' + gcTick + ';\nreturn { proxyStreamJobs, gcTick, setupProxyStreamWebSocket }',
  ) as (...args: any[]) => { proxyStreamJobs: Map<string, any>, gcTick: () => void, setupProxyStreamWebSocket: (server: unknown) => void }
  const original = factory(
    http, https, net, crypto, NodeBuffer, async () => true, async () => true, (_req: any, _res: any, next?: () => void) => next?.(), app, FakeWebSocketServer, trackedSetInterval, trackedClearInterval,
  )
  original.setupProxyStreamWebSocket(server)

  async function handleJobFetch(url: string, init: any): Promise<Response> {
    const method = String(init.method ?? 'GET').toUpperCase()
    if (url === '/proxy-stream-jobs' && method === 'POST') counters.postAttempts++
    assertBrowserFetchInit(init)
    let key: string
    let params: Record<string, string> = {}
    if (url === '/proxy-stream-jobs') {
      key = method + ' /proxy-stream-jobs'
    } else {
      key = method + ' /proxy-stream-jobs/:jobId'
      params = { jobId: decodeURIComponent(url.slice('/proxy-stream-jobs/'.length)) }
    }
    const handler = routes.get(key)
    if (!handler) throw new Error('가짜 fetch: 잘라 온 경로가 아니다 ' + key)
    const headers: Record<string, string> = {}
    for (const [k, v] of new Headers(init.headers ?? {}).entries()) headers[k.toLowerCase()] = v
    const req = {
      body: typeof init.body === 'string' && init.body !== '' ? JSON.parse(init.body) : {},
      ip: PARITY_CLIENT_IP,
      headers,
      params,
    }
    let status = 200
    let payload: unknown
    let sent = false
    const res = {
      status(code: number) {
        status = code
        return res
      },
      send(data: unknown) {
        sent = true
        payload = data
        return res
      },
    }
    await handler(req, res)
    if (!sent) throw new Error('가짜 fetch: 처리 함수가 응답을 보내지 않았다 ' + key)
    if (method === 'POST') {
      counters.postHandled++
      counters.postStatuses.push(status)
    } else if (method === 'DELETE') {
      counters.deleteHandled++
    }
    return new Response(JSON.stringify(payload), { status, headers: { 'content-type': 'application/json; charset=utf-8' } })
  }

  g.fetch = async (input: any, init: any = {}) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : String(input?.url ?? input)
    if (url === '/proxy-stream-jobs' || url.startsWith('/proxy-stream-jobs/')) return handleJobFetch(url, init)
    return innerFetch(input, init)
  }

  // 브라우저 WebSocket 가짜: 만들어지면 다음 차례에 잡아 둔 'upgrade' 처리기를 부른다.
  g.WebSocket = class extends FakeClientWs {
    constructor(url: string) {
      super(url, (client) => {
        counters.sockets++
        sockets.add(client)
        pendingClients.push(client)
        setTimeout(() => {
          const u = new URL(url)
          const req = { url: u.pathname + u.search, headers: { host: 'localhost:3000' } }
          const socket = {
            write() {},
            destroy() {
              closeBoth(client, client.peer)
            },
          }
          void upgradeHandler?.(req, socket, Buffer.alloc(0))
        }, 0)
      })
    }
  }

  return {
    net: base,
    counters,
    gcTick: () => original.gcTick(),
    dispose() {
      for (const t of [...timers]) clearInterval(t)
      timers.clear()
      for (const s of sockets) s.close()
      sockets.clear()
      g.fetch = innerFetch
      g.WebSocket = previousWebSocket
      base.restore()
    },
  }
}
