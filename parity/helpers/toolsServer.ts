// 외부 MCP 서버의 가짜. 전역 fetch 에 걸리는 응답기(Responder)로, 원본 MCPClient(mcplib.ts)와 이 프로젝트의 MCPClient 가 같은 요청에 같은 응답을 받게 한다.
// 요청 기록은 installNet 이 하며 두 쪽의 기록을 비교한다.
import type { OuterRequest, Responder } from './llmProvidersNet'

export interface ToolDef {
  name: string
  description: string
  inputSchema: any
}

export function rpcBody(req: OuterRequest): any {
  try {
    return JSON.parse(req.body ?? '')
  } catch {
    return null
  }
}

// 머리 이름의 대소문자를 가리지 않고 값을 찾는다(happy-dom 의 Headers 는 이름의 대소문자를 그대로 둔다).
export function header(req: OuterRequest, name: string): string | undefined {
  const key = Object.keys(req.headers).find((k) => k.toLowerCase() === name.toLowerCase())
  return key === undefined ? undefined : req.headers[key]
}

export function json(body: unknown, init: { status?: number; headers?: Record<string, string> } = {}): Response {
  return new Response(JSON.stringify(body), { status: init.status ?? 200, headers: { 'content-type': 'application/json', ...(init.headers ?? {}) } })
}

export interface StreamableOpts {
  protocolVersion?: string
  serverName?: string
  serverVersion?: string
  instructions?: string
  capabilities?: any
  sessionId?: string
  // 도구 목록 쪽(nextCursor 로 이어진다). 하나면 한 번에 준다.
  pages?: ToolDef[][]
  // 도구 호출 응답(결과 content 또는 오류). name, arguments 를 받는다.
  call?: (name: string, args: any) => { content?: any; error?: any } | undefined
  // 응답을 JSON 대신 text/event-stream 한 번으로 준다.
  inlineSse?: boolean
  // initialize 에 serverInfo 없는 결과를 준다(핸드셰이크 실패)
  noServerInfo?: boolean
  // 이 방법의 요청에는 이 상태 코드로 답한다
  failMethods?: Record<string, number>
  // 이 방법의 요청에 답할 때 결과 앞에 서버의 ping 을 id 마다 붙인다(inlineSse 일 때, SSE 서버는 스트림에 먼저 넣는다)
  pingOn?: Record<string, (string | number)[]>
  // 이 방법의 요청이 mcp-session-id 머리를 달고 오면 times(기본 1)번까지 404 로 답한다(세션 만료)
  expireSession?: { method: string; times?: number }
}

export const pingEvent = (id: string | number): string => JSON.stringify({ jsonrpc: '2.0', id, method: 'ping' })

// 스트리밍 HTTP 전송(응답이 JSON)을 하는 MCP 서버. 모든 POST 를 받는다.
export function streamableServer(o: StreamableOpts = {}): Responder {
  let expired = 0
  return (req) => {
    const body = rpcBody(req)
    // 서버 ping 에 대한 클라이언트의 답(method 없이 result)
    if (body && typeof body.method !== 'string' && body.result !== undefined) return new Response(null, { status: 202 })
    if (!body || typeof body.method !== 'string') return json({ error: 'bad' }, { status: 400 })
    if (o.expireSession && body.method === o.expireSession.method && header(req, 'mcp-session-id') !== undefined && expired < (o.expireSession.times ?? 1)) {
      expired += 1
      return new Response('session expired', { status: 404 })
    }
    const fail = o.failMethods?.[body.method]
    if (fail) return new Response('failed', { status: fail })
    if (body.id === undefined) return new Response(null, { status: 202 })
    let result: any
    let error: any
    if (body.method === 'initialize') {
      result = o.noServerInfo
        ? { protocolVersion: o.protocolVersion ?? '2025-03-26', capabilities: o.capabilities ?? { tools: {} } }
        : {
            protocolVersion: o.protocolVersion ?? '2025-03-26',
            capabilities: o.capabilities ?? { tools: {} },
            serverInfo: { name: o.serverName ?? 'Fake MCP', version: o.serverVersion ?? '0.1.0' },
            ...(o.instructions ? { instructions: o.instructions } : {}),
          }
    } else if (body.method === 'tools/list') {
      const pages = o.pages ?? [[]]
      const idx = body.params?.cursor ? Number(String(body.params.cursor).replace('c', '')) : 0
      result = { tools: pages[idx] ?? [], ...(idx + 1 < pages.length ? { nextCursor: `c${idx + 1}` } : {}) }
    } else if (body.method === 'tools/call') {
      const r = o.call?.(body.params?.name, body.params?.arguments)
      if (r?.error) error = r.error
      else result = { content: r?.content ?? [{ type: 'text', text: `called ${body.params?.name} ${JSON.stringify(body.params?.arguments)}` }] }
    } else {
      error = { code: -32601, message: 'Method not found' }
    }
    const rpc = error ? { jsonrpc: '2.0', id: body.id, error } : { jsonrpc: '2.0', id: body.id, result }
    const headers: Record<string, string> = {}
    if (o.sessionId && body.method === 'initialize') headers['Mcp-Session-Id'] = o.sessionId
    if (o.inlineSse) {
      const pings = (o.pingOn?.[body.method] ?? []).map((id) => `data: ${pingEvent(id)}\n\n`).join('')
      return new Response(`${pings}data: ${JSON.stringify(rpc)}\n\n`, { status: 200, headers: { ...headers, 'content-type': 'text/event-stream' } })
    }
    return json(rpc, { headers })
  }
}

// 이전 SSE 전송을 하는 서버: 스트리밍 전송의 initialize 에는 404 로 답하고, GET 으로 이벤트 스트림을 열어 endpoint 를 알리고, POST 응답은 스트림으로 보낸다.
// 상태(열린 스트림)가 있으므로 사례마다 새로 만든다.
export function sseServer(o: StreamableOpts & { endpoint?: string; origin?: string } = {}): Responder {
  const inner = streamableServer(o)
  let controller: ReadableStreamDefaultController<Uint8Array> | null = null
  const enc = new TextEncoder()
  const endpoint = o.endpoint ?? '/messages'
  return async (req) => {
    if (req.method === 'GET') {
      const stream = new ReadableStream<Uint8Array>({
        start(c) {
          controller = c
          c.enqueue(enc.encode(`event: endpoint\ndata: ${endpoint}\n\n`))
        },
      })
      return new Response(stream, { status: 200, headers: { 'content-type': 'text/event-stream' } })
    }
    const u = new URL(req.url)
    if (u.pathname !== endpoint) {
      // 스트리밍 전송 시도: 지원하지 않는다
      return new Response('not found', { status: 404 })
    }
    const body = rpcBody(req)
    // 클라이언트가 서버 ping 에 보낸 답(method 없음): 스트림에 아무것도 넣지 않는다
    if (body && typeof body.method !== 'string') return new Response('Accepted', { status: 202 })
    if (body && body.id !== undefined && controller) {
      // ping 은 결과보다 먼저 스트림에 들어간다
      for (const id of o.pingOn?.[body.method] ?? []) controller.enqueue(enc.encode(`event: message\ndata: ${pingEvent(id)}\n\n`))
      const res = await inner(req)
      const text = await res.text()
      controller.enqueue(enc.encode(`event: message\ndata: ${text}\n\n`))
    }
    return new Response('Accepted', { status: 202 })
  }
}

// 임베딩 서버: 본문의 input 이 배열이면 글마다, 글이면 하나 `{ embedding: [글 길이, 차례, 1] }` 를 준다. 주소로 거르지 않는다.
export function embeddingServer(): Responder {
  return (req) => {
    const input = rpcBody(req)?.input
    const texts: string[] = Array.isArray(input) ? input : [input]
    return json({ data: texts.map((t, i) => ({ embedding: [String(t).length, i, 1] })) })
  }
}

// 같은 응답기를 n 번 쓸 수 있게 늘어놓는다(installNet 은 요청마다 하나씩 쓴다).
export function many(r: Responder, n = 300): Responder[] {
  return Array.from({ length: n }, () => r)
}
