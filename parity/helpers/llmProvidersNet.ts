// Google·Anthropic·NovelAI 교차 확인용 가짜 네트워크. 외부 주소로는 나가지 않는다.
// 원본과 이 프로젝트가 같은 전역 fetch 를 거치게 하고, 거기서 "바깥 서버가 받을 요청"을 기록한다.
//
// 원본(Node 서버판, isNodeServer 참)이 바깥으로 보내는 길은 두 가지다.
//  1) fetchNative: 서버의 프록시를 거치지 않고 fetch(url, {body, headers, method}) 로 바로 나간다(reference/src/ts/globalApi.svelte.ts:1936-1943, 2178-2184).
//  2) globalFetch: 기본은 fetch('/proxy2', ...) 로 서버 프록시에 보낸다(globalApi.svelte.ts:1005-1045). plainFetchForce 를 주면 fetch(new URL(url), ...) 로 바로 나간다(945-956).
// 프록시(reference/server/node/server.cjs:770-849)는 llmCoreNet.ts 의 createOriginalProxy2 가 server.cjs 의 소스를 잘라 와 실행한다(옮겨 적지 않는다).
// 프록시가 덧붙이는 x-forwarded-for 는 접속자 주소(req.ip)이고, 원본 쪽에는 PARITY_CLIENT_IP 가 들어간다. 비교에서 빼지 않는다.

import { assertBrowserFetchInit, createOriginalProxy2 } from './llmCoreNet'
import { networkFailureError, type FetchEngine } from './llmProvidersBrowserErrors'

export interface OuterRequest {
  url: string
  method: string
  // new Headers 로 합친 뒤 소문자 키로 정렬한 머리. 실제 통신에서 머리 이름은 대소문자를 가리지 않는다.
  headers: Record<string, string>
  body: string | null
}

// engine: 이 요청을 보낸 쪽 fetch 의 종류. installNet 에 side 를 주지 않으면 undefined.
export type Responder = (req: OuterRequest, ctx: { engine: FetchEngine | undefined }) => Response | Promise<Response>

export interface NetHandle {
  requests: OuterRequest[]
  restore(): void
}

function sortedHeaders(h: any): Record<string, string> {
  const merged = new Headers(h ?? {})
  const out: Record<string, string> = {}
  for (const k of [...merged.keys()].sort()) out[k] = merged.get(k) as string
  return out
}

function bodyText(body: any): string | null {
  if (body === undefined || body === null) return null
  if (typeof body === 'string') return body
  if (body instanceof URLSearchParams) return body.toString()
  if (body instanceof Uint8Array) return new TextDecoder().decode(body)
  if (body instanceof ArrayBuffer) return new TextDecoder().decode(new Uint8Array(body))
  throw new Error('가짜 fetch: 모르는 본문 형식 ' + Object.prototype.toString.call(body))
}

// 응답을 차례로 돌려주는 가짜 fetch 를 전역에 건다. responders 가 모자라면 오류를 던진다(요청 횟수가 다르다는 뜻).
// passthrough 가 참을 돌려주는 주소는 원래 fetch 로 보낸다(토크나이저 파일 읽기 등).
export function installNet(responders: Responder[], passthrough?: (url: string) => boolean, side?: 'original' | 'project'): NetHandle {
  const g = globalThis as any
  const previous = g.fetch
  const queue = [...responders]
  const requests: OuterRequest[] = []
  // 바깥 서버에 닿는 자리. 기록하고 정해 둔 응답을 돌려준다(프록시가 보내는 요청도 여기로 온다).
  // viaServerProxy: 원본 서버 프록시가 보내는 바깥 요청이면 참(그 fetch 는 Node 의 것이다).
  const outer = async (inputUrl: string, init: any = {}, viaServerProxy = false): Promise<Response> => {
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
    const engine: FetchEngine | undefined = side === undefined ? undefined : side === 'original' && !viaServerProxy ? 'chromium' : 'node'
    return next(req, { engine })
  }
  const proxy2 = createOriginalProxy2((u, i) => outer(u, i, true))
  g.fetch = async (input: any, init: any = {}) => {
    assertBrowserFetchInit(init)
    const inputUrl = typeof input === 'string' ? input : input instanceof URL ? input.href : String(input?.url ?? input)
    if (passthrough?.(inputUrl)) return previous(input, init)
    if (inputUrl === '/proxy2' || inputUrl.endsWith('/proxy2')) return proxy2(inputUrl, init)
    return outer(new URL(inputUrl).href, init)
  }
  return {
    requests,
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
  return () => new Response(events.map((e) => `data: ${typeof e === 'string' ? e : JSON.stringify(e)}\n\n`).join(''), { status })
}
// 연결 실패. 원본 쪽 브라우저 fetch 는 Chromium 의 오류, 원본 서버 프록시와 이 프로젝트(Node fetch)는 Node 의 오류를 던진다.
// (이 프로젝트의 오류는 어댑터가 Chromium 글로 바꾼다.)
export function networkFailureRes(): Responder {
  return (_req, { engine }) => {
    if (!engine) throw new Error('가짜 fetch: installNet 에 side 를 주지 않아 연결 실패 글을 정할 수 없다')
    throw networkFailureError(engine)
  }
}
// 바이트 조각을 하나씩 내보내는 응답. breakAfter 가 있으면 그 조각들을 내보낸 뒤 스트림이 오류로 끊긴다.
export function chunkedRes(chunks: string[], opts: { status?: number, breakAfter?: boolean } = {}): Responder {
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
    return new Response(body, { status: opts.status ?? 200 })
  }
}
