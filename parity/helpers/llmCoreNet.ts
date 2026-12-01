// AI 요청 핵심·OpenAI 계열 교차 확인용 가짜 네트워크. 외부 주소로는 나가지 않는다.
// 원본과 이 프로젝트가 같은 전역 fetch 를 거치게 하고, 거기서 "바깥 서버가 받을 요청"을 기록한다.
//
// 원본(Node 서버판, isNodeServer 참)은 globalFetch 를 기본으로 fetch('/proxy2', ...) 로 서버의 프록시에 보낸다
// (reference/src/ts/globalApi.svelte.ts:1005-1045). 프록시가 바깥으로 보내는 요청은 reference/server/node/server.cjs 의
// reverseProxyFunc(770-849), reverseProxyFunc_get(850-910), getRequestTimeoutMs(200-210), createTimeoutController(212-227) 가 만든다.
// server.cjs 는 불러 쓸 수 없는 실행 스크립트(express 앱을 바로 띄우고 save 폴더를 만든다)라서, 이 함수 네 개의 소스 글을
// 파일에서 그대로 잘라 와 실행한다(옮겨 적지 않는다). 잘라 온 코드가 쓰는 바깥 것만 아래처럼 대신 넣는다.
//  - checkAuth: 로그인 확인이라 항상 통과(비교 대상이 아님)
//  - fetch: 바깥 서버로 나가는 요청을 기록하고 정해 둔 응답을 돌려주는 가짜
//  - pipeline, res, req: express 와 node:stream 의 자리. 응답 조각을 그대로 클라이언트 쪽 Response 로 전달한다
//  - express.json / express.raw / express.text 의 본문 읽기(server.cjs:27-29): 아래 readExpressBody 가 한다
// 기록은 두 가지다. proxyIncoming 은 프록시에 들어온 요청(원본 클라이언트가 보낸 것), requests 는 프록시가 바깥으로 내보낸 요청이다.
// 이 프로젝트는 프록시를 거치지 않고 바로 나가므로 비교하는 것은 requests(바깥으로 나가는 요청)뿐이고, proxyIncoming 은 비교하지 않는다.
// 프록시가 덧붙이는 x-forwarded-for 는 접속자 주소(req.ip)다. 원본 쪽 req.ip 는 PARITY_CLIENT_IP 로 정해 두고, 이 프로젝트 쪽 createNodeHttpClient 에도 같은 값을 forwardedFor 로 넘겨 기록에서 빼지 않고 비교한다.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// 원본 프록시의 req.ip 로 넣고, 이 프로젝트의 createNodeHttpClient 에는 forwardedFor 로 넘기는 접속자 주소(문서용 주소)
export const PARITY_CLIENT_IP = '203.0.113.7'

export interface OuterRequest {
  url: string
  method: string
  // new Headers 로 합친 뒤 소문자 키로 정렬한 머리. 실제 통신에서 머리 이름은 대소문자를 가리지 않는다.
  headers: Record<string, string>
  body: string | null
}

export type Responder = (req: OuterRequest) => Response | Promise<Response>

export interface ProxyIncoming {
  method: string
  url: string
  risuUrl: string | null
  risuHeader: Record<string, string> | null
  contentType: string | null
  body: string | null
}

export interface NetHandle {
  // 바깥 서버가 받은 요청(프록시가 내보낸 것과 바로 나간 것)
  requests: OuterRequest[]
  // 프록시에 들어온 요청
  proxyIncoming: ProxyIncoming[]
  restore(): void
}

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')

function sliceTopLevel(src: string, startMarker: string): string {
  const start = src.indexOf(startMarker)
  if (start < 0) throw new Error('server.cjs 에서 못 찾음: ' + startMarker)
  // 줄머리의 닫는 중괄호 한 줄('}')이 함수의 끝이다.
  const end = src.indexOf('\n}\n', start)
  if (end < 0) throw new Error('server.cjs 에서 끝을 못 찾음: ' + startMarker)
  return src.slice(start, end + 3)
}

let cachedProxySource: string | null = null
function proxySource(): string {
  if (cachedProxySource) return cachedProxySource
  const src = readFileSync(path.join(root, 'reference', 'server', 'node', 'server.cjs'), 'utf8')
  cachedProxySource = [
    sliceTopLevel(src, 'function getRequestTimeoutMs('),
    sliceTopLevel(src, 'function createTimeoutController('),
    sliceTopLevel(src, 'const reverseProxyFunc = async'),
    sliceTopLevel(src, 'const reverseProxyFunc_get = async'),
  ].join('\n')
  return cachedProxySource
}

function sortedHeaders(h: any): Record<string, string> {
  const merged = new Headers(h ?? {})
  const out: Record<string, string> = {}
  // 이 실행 환경(happy-dom)의 Headers 는 머리 이름의 대소문자를 그대로 두므로, 실제 통신처럼 소문자로 합쳐서 정렬한다.
  for (const k of [...merged.keys()]) {
    const lower = k.toLowerCase()
    out[lower] = out[lower] === undefined ? (merged.get(k) as string) : out[lower] + ', ' + (merged.get(k) as string)
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
}

function bodyText(body: any): string | null {
  if (body === undefined || body === null) return null
  if (typeof body === 'string') return body
  if (body instanceof URLSearchParams) return body.toString()
  if (body instanceof Uint8Array) return new TextDecoder().decode(body)
  if (body instanceof ArrayBuffer) return new TextDecoder().decode(new Uint8Array(body))
  throw new Error('가짜 fetch: 모르는 본문 형식 ' + Object.prototype.toString.call(body))
}

function bodyBytes(body: any): Uint8Array {
  if (body === undefined || body === null) return new Uint8Array(0)
  if (typeof body === 'string') return new TextEncoder().encode(body)
  if (body instanceof URLSearchParams) return new TextEncoder().encode(body.toString())
  if (body instanceof Uint8Array) return body
  if (body instanceof ArrayBuffer) return new Uint8Array(body)
  throw new Error('가짜 fetch: 모르는 본문 형식 ' + Object.prototype.toString.call(body))
}

// 원본: reference/server/node/server.cjs:27-29 (express.json, express.raw({type:'application/octet-stream'}), express.text)
// express 4.22.3, body-parser 1.20.9 (reference/pnpm-lock.yaml:1690, 1997)는 node_modules 에 설치돼 있지 않아 불러 쓸 수 없다.
// 그래서 body-parser 의 아래 규칙만 옮겨 적는다(그 밖의 것은 옮기지 않았다: 크기 제한, 압축 해제, charset 변환, 본문이 두 번 읽히는 경우).
//  - 본문 길이가 0 이면 {} 다.
//  - 미디어형(content-type 의 ';' 앞, 공백을 지우고 소문자)이 application/json 이면: 공백(\x20 \x09 \x0a \x0d)을 건너뛴 첫 글자가 '{' 나 '[' 가 아니면 400
//    (strict 모드, 기본값). JSON.parse 가 실패해도 400. 아니면 읽은 값.
//  - application/octet-stream 이면 바이트(Buffer). text/plain 이면 글 그대로. 그 밖의 형식은 아무도 읽지 않아 {} 다.
// 400 이면 라우트 함수가 불리지 않고 Express 기본 오류 처리기가 HTML 문서로 답한다.
export type ExpressBodyResult = { ok: true, body: any } | { ok: false }

function readExpressBody(bytes: Uint8Array, contentType: string): ExpressBodyResult {
  if (bytes.length === 0) return { ok: true, body: {} }
  const mediaType = contentType.split(';')[0].trim().toLowerCase()
  if (mediaType === 'application/json') {
    const text = new TextDecoder().decode(bytes)
    const first = /^[\x20\x09\x0a\x0d]*([^\x20\x09\x0a\x0d])/.exec(text)?.[1]
    if (first !== '{' && first !== '[') return { ok: false }
    try {
      return { ok: true, body: JSON.parse(text) }
    } catch {
      return { ok: false }
    }
  }
  if (mediaType === 'application/octet-stream') return { ok: true, body: Buffer.from(bytes) }
  if (mediaType === 'text/plain') return { ok: true, body: new TextDecoder().decode(bytes) }
  return { ok: true, body: {} }
}

// Express 가 응답마다 붙이는 머리와 오류 문서에 붙는 머리. express 앱은 x-powered-by 를 끄지 않았고(server.cjs 에 app.disable 이 없다),
// 기본 오류 처리기(finalhandler)는 오류 문서에 content-security-policy 와 x-content-type-options 를 붙인다.
// express·finalhandler 는 설치돼 있지 않아 소스로 확인하지 못했다. 이 머리 값은 Express 4 가 내는 값으로 알려진 것이고, 이 프로젝트의 serverProxyRules.ts 의 expressErrorResponse 가 같은 값을 낸다.
const EXPRESS_ERROR_PAGE_HEADERS = {
  'x-powered-by': 'Express',
  'content-security-policy': "default-src 'none'",
  'x-content-type-options': 'nosniff',
  'content-type': 'text/html; charset=utf-8',
}

// Express 기본 오류 처리기(finalhandler)가 400 일 때 돌려주는 HTML 문서. 운영 환경이 아니면 본문에 서버의 오류 stack 이 들어가 실행 환경마다 글이 다르므로 같은 글을 흉내 내지 않는다.
function expressBadRequestResponse(): Response {
  return new Response('<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<title>Error</title>\n</head>\n<body>\n<pre>Bad Request</pre>\n</body>\n</html>\n', {
    status: 400,
    headers: EXPRESS_ERROR_PAGE_HEADERS,
  })
}

// 브라우저 fetch 가 요청을 만들 때 하는 검사를 같은 순서로 흉내 낸다(Request 만들기 → 신호 검사).
export function assertBrowserFetchInit(init: any): void {
  const method = String(init?.method ?? 'GET').toUpperCase()
  if ((method === 'GET' || method === 'HEAD') && init?.body !== undefined && init?.body !== null) {
    throw new TypeError("Failed to execute 'fetch' on 'Window': Request with GET/HEAD method cannot have body.")
  }
  if (init?.signal?.aborted) throw init.signal.reason
}

// 응답 몸통을 signal 이 끊기면 오류로 끝내는 스트림으로 감싼다(브라우저 fetch 의 동작).
function withAbort(body: ReadableStream<Uint8Array> | null, signal: AbortSignal | undefined): ReadableStream<Uint8Array> | null {
  if (!body || !signal) return body
  const reader = body.getReader()
  return new ReadableStream<Uint8Array>({
    start(controller) {
      signal.addEventListener('abort', () => {
        try {
          controller.error(signal.reason)
        } catch {
          // 이미 끝났다
        }
        reader.cancel().catch(() => undefined)
      })
    },
    async pull(controller) {
      try {
        const r = await reader.read()
        if (r.done) controller.close()
        else controller.enqueue(r.value)
      } catch (e) {
        controller.error(e)
      }
    },
    cancel(reason) {
      return reader.cancel(reason)
    },
  })
}

interface FakeRes {
  headersSent: boolean
  header(obj: Record<string, string>): FakeRes
  status(code: number): FakeRes
  send(data: any): FakeRes
  write(chunk: Uint8Array): boolean
  end(): void
}

// 프록시 소스가 돌려주는 응답을 클라이언트가 받는 Response 로 바꾸는 가짜 express 응답
function makeRes() {
  let status = 200
  const headers = new Headers({ 'x-powered-by': 'Express' })
  let controller!: ReadableStreamDefaultController<Uint8Array>
  const readable = new ReadableStream<Uint8Array>({
    start(c) {
      controller = c
    },
  })
  let readyResolve!: (r: Response) => void
  const ready = new Promise<Response>((resolve) => {
    readyResolve = resolve
  })
  let responded = false
  const respond = () => {
    if (responded) return
    responded = true
    res.headersSent = true
    const noBody = status === 204 || status === 205 || status === 304
    readyResolve(new Response(noBody ? null : readable, { status, headers }))
  }
  const res: FakeRes = {
    headersSent: false,
    header(obj) {
      for (const [k, v] of Object.entries(obj)) headers.set(k, v)
      return res
    },
    status(code) {
      status = code
      return res
    },
    send(data) {
      if (typeof data === 'object' && data !== null) {
        headers.set('content-type', 'application/json; charset=utf-8')
        controller.enqueue(new TextEncoder().encode(JSON.stringify(data)))
      } else if (data !== undefined) {
        controller.enqueue(new TextEncoder().encode(String(data)))
      }
      respond()
      try {
        controller.close()
      } catch {
        // 이미 닫혔다
      }
      return res
    },
    write(chunk) {
      respond()
      controller.enqueue(chunk)
      return true
    },
    end() {
      respond()
      try {
        controller.close()
      } catch {
        // 이미 닫혔다
      }
    },
  }
  return {
    res,
    ready,
    fail(err: unknown) {
      if (!responded) {
        // express 의 기본 오류 처리(finalhandler)가 돌려주는 HTML 문서. 운영 환경이 아니면 본문에 오류 stack 이 들어가지만, 클라이언트는 '<!DOCTYPE' 로 시작하는 것만 본다(globalApi.svelte.ts:1038).
        status = 500
        for (const [k, v] of Object.entries(EXPRESS_ERROR_PAGE_HEADERS)) headers.set(k, v)
        controller.enqueue(new TextEncoder().encode('<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Error</title></head><body><pre>Internal Server Error</pre></body></html>'))
        respond()
        controller.close()
      } else {
        try {
          controller.error(err)
        } catch {
          // 이미 끝났다
        }
      }
    },
    ensureResponded: respond,
  }
}

function makeProxyHandlers(outerFetch: (url: string, init: any) => Promise<Response>) {
  // 원본 소스가 쓰는 바깥 것: checkAuth, fetch, pipeline, existsSync, authCodePath, fs, path, process 등
  const factory = new Function(
    'fetch', 'pipeline', 'checkAuth', 'existsSync', 'authCodePath', 'fs',
    proxySource() + '\nreturn { reverseProxyFunc, reverseProxyFunc_get }',
  ) as (...args: any[]) => { reverseProxyFunc: Function, reverseProxyFunc_get: Function }
  const pipeline = async (source: ReadableStream<Uint8Array> | null, res: FakeRes) => {
    if (!source) {
      res.end()
      return
    }
    const reader = source.getReader()
    while (true) {
      const r = await reader.read()
      if (r.done) break
      res.write(r.value)
    }
    res.end()
  }
  return factory(outerFetch, pipeline, async () => true, () => false, '', {})
}

// 원본 서버의 /proxy2 가 하는 일: 본문을 express 처럼 읽고, 잘라 온 reverseProxyFunc(GET 이면 reverseProxyFunc_get)를 실행하고, 그 응답을 클라이언트가 받는 Response 로 돌려준다.
// outer 는 프록시가 바깥 서버로 보내는 요청이 닿는 자리(요청을 기록하고 정해 둔 응답을 돌려주는 쪽)다.
export function createOriginalProxy2(outer: (url: string, init: any) => Promise<Response>): (inputUrl: string, init?: any) => Promise<Response> {
  const handlers = makeProxyHandlers(outer)
  return async (inputUrl: string, init: any = {}): Promise<Response> => {
    assertBrowserFetchInit(init)
    const h = new Headers(init.headers)
    const method = (init.method ?? 'GET').toUpperCase()
    const contentType = h.get('content-type') ?? ''
    const parsed = readExpressBody(bodyBytes(init.body), contentType)
    if (!parsed.ok) return expressBadRequestResponse()
    const headerObj: Record<string, string> = {}
    for (const [k, v] of h.entries()) headerObj[k.toLowerCase()] = v
    const req = {
      headers: headerObj,
      method,
      query: {} as Record<string, string>,
      body: parsed.body,
      ip: PARITY_CLIENT_IP,
    }
    const fake = makeRes()
    const run = method === 'GET' ? handlers.reverseProxyFunc_get : handlers.reverseProxyFunc
    Promise.resolve(run(req, fake.res, (err: unknown) => fake.fail(err)))
      .then(() => fake.ensureResponded())
      .catch((err: unknown) => fake.fail(err))
    const response = await fake.ready
    if (!init.signal) return response
    return new Response(withAbort(response.body, init.signal), { status: response.status, headers: response.headers })
  }
}

// 응답을 차례로 돌려주는 가짜 fetch 를 전역에 건다. responders 가 모자라면 오류를 던진다(요청 횟수가 다르다는 뜻).
// passthrough 가 함수를 돌려주는 주소는 그 함수로 보낸다(토크나이저 데이터 파일 읽기 등 바깥 서버 요청이 아닌 것).
export function installNet(responders: Responder[], passthrough?: (url: string) => ((input: any, init?: any) => Promise<Response>) | null): NetHandle {
  const g = globalThis as any
  const previous = g.fetch
  const queue = [...responders]
  const requests: OuterRequest[] = []
  const proxyIncoming: ProxyIncoming[] = []

  // 바깥 서버에 닿는 자리. 기록하고 정해 둔 응답을 돌려준다.
  const outer = async (inputUrl: string, init: any = {}): Promise<Response> => {
    assertBrowserFetchInit(init)
    const req: OuterRequest = {
      url: new URL(inputUrl).href,
      method: (init.method ?? 'GET').toUpperCase(),
      headers: sortedHeaders(init.headers),
      body: bodyText(init.body),
    }
    requests.push(req)
    const next = queue.shift()
    if (!next) throw new Error('가짜 fetch: 준비한 응답이 모자란다(요청 ' + requests.length + '번째 ' + req.url + ')')
    const res = await next(req)
    if (!init.signal) return res
    // 브라우저·Node 의 fetch 처럼 응답을 받은 뒤 끊기면 몸통 읽기가 오류로 끝난다.
    return new Response(withAbort(res.body, init.signal), { status: res.status, statusText: res.statusText, headers: res.headers })
  }

  const proxy2 = createOriginalProxy2(outer)

  g.fetch = async (input: any, init: any = {}) => {
    assertBrowserFetchInit(init)
    const inputUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : String(input?.url ?? input)
    const through = passthrough?.(inputUrl)
    if (through) return through(input, init)
    if (inputUrl === '/proxy2' || inputUrl.endsWith('/proxy2')) {
      const h = new Headers(init.headers)
      const risuUrl = h.get('risu-url')
      const risuHeader = h.get('risu-header')
      proxyIncoming.push({
        method: (init.method ?? 'GET').toUpperCase(),
        url: inputUrl,
        risuUrl: risuUrl === null ? null : decodeURIComponent(risuUrl),
        risuHeader: risuHeader === null ? null : JSON.parse(decodeURIComponent(risuHeader)),
        contentType: h.get('content-type') || null,
        body: bodyText(init.body),
      })
      return proxy2(inputUrl, init)
    }
    return outer(new URL(inputUrl).href, init)
  }
  return {
    requests,
    proxyIncoming,
    restore() {
      g.fetch = previous
    },
  }
}

// ---- 응답 만들기 ----
export function jsonRes(data: unknown, status = 200): Responder {
  return () => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } })
}
export function textRes(text: string, status = 200): Responder {
  return () => new Response(text, { status })
}
export function sseRes(events: unknown[], status = 200): Responder {
  return () => new Response(events.map((e) => `data: ${typeof e === 'string' ? e : JSON.stringify(e)}\n\n`).join(''), { status, headers: { 'content-type': 'text/event-stream' } })
}
// 바이트 조각을 하나씩 내보내는 응답. breakAfter 가 있으면 그 조각들을 내보낸 뒤 스트림이 오류로 끊긴다.
export function chunkedRes(chunks: string[], opts: { status?: number, breakAfter?: boolean, contentType?: string } = {}): Responder {
  return () => {
    const enc = new TextEncoder()
    let i = 0
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (i < chunks.length) {
          controller.enqueue(enc.encode(chunks[i++]))
          return
        }
        if (opts.breakAfter) controller.error(new Error('연결이 끊겼다'))
        else controller.close()
      },
    })
    return new Response(body, { status: opts.status ?? 200, headers: { 'content-type': opts.contentType ?? 'text/event-stream' } })
  }
}
// 바깥 서버에 닿지 못하는 경우(연결 거절 등)
export function networkErrorRes(message = 'fetch failed'): Responder {
  return () => {
    throw new TypeError(message)
  }
}
