// 이미지 생성·TTS·번역 교차 확인용 바깥 세계 가짜. 바깥 서버가 받는 요청을 기록하고 정해 둔 응답을 돌려준다.
// 원본은 Node 서버판 경로에서 globalFetch 를 서버의 /proxy2 로 보내고(reference/src/ts/globalApi.svelte.ts:1005-1045),
// 서버가 risu-url, risu-header 머리를 풀어 바깥으로 대신 보낸다(reference/server/node/server.cjs:770-849 POST, 851-916 GET).
// 이 가짜는 그 서버가 하는 일(머리 풀기)만 되돌려 '바깥 서버가 받을 요청'으로 기록한다. 바로 보내는 요청(fetchNative, 브라우저 기본 fetch)은 그대로 기록한다.
// 이 프로젝트의 HttpClient(src/adapters/http)는 같은 전역 fetch 를 바로 부르므로 같은 가짜에 같은 모양으로 기록된다.

import { networkFailureError } from './llmProvidersBrowserErrors'

export interface OutsideRequest {
  url: string
  method: string
  // 머리 이름은 소문자. 값이 undefined 이면 브라우저 fetch 처럼 'undefined' 글자로 간다.
  headers: Record<string, string>
  // JSON 으로 읽히면 읽은 값, 아니면 글. 양식이면 { form }, 바이트면 { bytes(base64) }. 본문이 없으면 undefined.
  body: unknown
}

export interface OutsideResponse {
  status?: number
  headers?: Record<string, string>
  json?: unknown
  text?: string
  bytes?: Uint8Array
  // 가짜 fetch 가 던지는 오류(바로 보내는 요청에서만 쓴다)
  throws?: Error
  // 바로 보내는 요청의 연결 실패. 보낸 쪽 fetch 의 오류를 던진다(원본 쪽은 Chromium, 이 프로젝트는 Node 의 오류).
  networkFailure?: true
}

export type Responder = (req: OutsideRequest, index: number) => OutsideResponse | Promise<OutsideResponse>

function lowerHeaders(h: any): Record<string, string> {
  const out: Record<string, string> = {}
  if (!h) return out
  if (typeof h.forEach === 'function' && !Array.isArray(h) && typeof h.get === 'function') {
    h.forEach((v: string, k: string) => {
      out[k.toLowerCase()] = String(v)
    })
    return out
  }
  for (const [k, v] of Object.entries(h)) out[k.toLowerCase()] = String(v)
  return out
}

function toBase64(b: Uint8Array): string {
  return Buffer.from(b).toString('base64')
}

export function normalizeBody(body: any): unknown {
  if (body === undefined || body === null) return undefined
  if (typeof body === 'string') {
    try {
      return JSON.parse(body)
    } catch {
      return body
    }
  }
  if (typeof FormData !== 'undefined' && body instanceof FormData) {
    const form: [string, string][] = []
    for (const [k, v] of body.entries()) {
      form.push([k, typeof v === 'string' ? v : `file:${(v as File).name}:${(v as File).size}`])
    }
    return { form }
  }
  if (body instanceof URLSearchParams) return { urlencoded: body.toString() }
  if (body instanceof Uint8Array) return { bytes: toBase64(body) }
  if (body instanceof ArrayBuffer) return { bytes: toBase64(new Uint8Array(body)) }
  return { unknown: String(body) }
}

function buildResponse(r: OutsideResponse): Response {
  const status = r.status ?? 200
  const headers = new Headers(r.headers ?? {})
  if (r.bytes !== undefined) return new Response(r.bytes as any, { status, headers })
  if (r.json !== undefined) {
    if (!headers.has('content-type')) headers.set('content-type', 'application/json')
    return new Response(JSON.stringify(r.json), { status, headers })
  }
  return new Response(r.text ?? '', { status, headers })
}

export interface Outside {
  requests: OutsideRequest[]
  fetch: (input: any, init?: any) => Promise<Response>
  reset(): void
  setResponder(r: Responder): void
  // 지금 가짜 fetch 를 부르는 쪽. networkFailure 의 오류 글을 정한다. reset 은 바꾸지 않는다.
  setSide(side: 'original' | 'project'): void
}

export function createOutside(responder: Responder): Outside {
  let current = responder
  let side: 'original' | 'project' | undefined

  const outside: Outside = {
    requests: [],
    reset() {
      outside.requests.length = 0
    },
    setResponder(r) {
      current = r
    },
    setSide(s) {
      side = s
    },
    async fetch(input: any, init: any = {}) {
      const rawUrl = typeof input === 'string' ? input : input instanceof URL ? input.toString() : String(input?.url ?? input)
      const rawHeaders = lowerHeaders(init.headers)
      let req: OutsideRequest
      if (/^(https?:\/\/[^/]+)?\/proxy2$/.test(rawUrl)) {
        // 서버의 /proxy2 가 하는 일. 서버는 요청 머리의 risu-url, risu-header 로 바깥 요청을 만든다.
        const url = decodeURIComponent(rawHeaders['risu-url'])
        const headers = lowerHeaders(JSON.parse(decodeURIComponent(rawHeaders['risu-header'])))
        const method = init.method ?? 'POST'
        // 서버는 본문이 없는 POST 도 JSON 해석기를 거쳐 req.body 를 {} 로 만들고 JSON.stringify(req.body) 를 보낸다(server.cjs:795).
        req = { url, method, headers, body: method === 'GET' ? undefined : init.body === undefined ? {} : normalizeBody(init.body) }
      } else {
        const method = init.method ?? 'GET'
        req = { url: rawUrl, method, headers: rawHeaders, body: normalizeBody(init.body) }
      }
      const index = outside.requests.length
      outside.requests.push(req)
      const res = await current(req, index)
      if (res.networkFailure) {
        if (/^(https?:\/\/[^/]+)?\/proxy2$/.test(rawUrl)) throw new Error('가짜: networkFailure 는 바로 보내는 요청에서만 쓴다')
        if (!side) throw new Error('가짜: setSide 를 부르지 않았다')
        throw networkFailureError(side === 'original' ? 'chromium' : 'node')
      }
      if (res.throws) throw res.throws
      return buildResponse(res)
    },
  }
  return outside
}

// 원본 NodeStorage.getProxyAuth(reference/src/ts/storage/nodeStorage.ts:122-129)는 서버 인증(서명 키, /api/test_auth 호출)이다. 바깥 세계의 인증이라 정해 둔 값을 돌려주게 한다.
export async function installProxyAuthFake(): Promise<() => void> {
  const { NodeStorage } = await import("src/ts/storage/nodeStorage")
  const proto = NodeStorage.prototype as any
  const saved = proto.getProxyAuth
  proto.getProxyAuth = async () => 'parity-proxy-auth'
  return () => {
    proto.getProxyAuth = saved
  }
}
