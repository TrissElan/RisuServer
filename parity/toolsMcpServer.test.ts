// 외부 MCP 서버 연결 교차 확인. 원본 mcplib.ts 의 MCPClient 를 mcp.ts 의 getMCPTools·callMCPTool 로 실제 실행해 이 프로젝트의 MCPClient 와 비교한다.
// 양쪽에 같은 가짜 서버 응답(parity/helpers/toolsServer.ts)을 주고, 바깥으로 나간 요청(주소, 방법, 머리, 본문)과 돌려받은 결과를 비교한다.
// 요청 식별자는 원본의 uuid v4() 와 이 프로젝트의 IdGenerator 모두 parity/helpers/ids.ts 의 같은 수열이다.
import { describe, expect, it } from 'vitest'
import { expectToolsParity } from './helpers/toolsScenario'
import type { ToolsScenario } from './helpers/toolsScenario'
import { mcpModule, modA, toolsDb } from './fixtures/tools'
import { header, json, many, rpcBody, sseServer, streamableServer } from './helpers/toolsServer'
import type { StreamableOpts, ToolDef } from './helpers/toolsServer'
import type { OuterRequest, Responder } from './helpers/llmProvidersNet'

const URL1 = 'https://mcp.example.test/mcp'
const URL2 = 'https://other.example.test/mcp'
const withUrls = (...urls: string[]): Record<string, any> => {
  const mods = urls.map((u, i) => mcpModule(`mod-url${i}`, u))
  return toolsDb({ modules: [modA(), ...mods], enabledModules: ['mod-a', ...mods.map((m) => m.id)] })
}
const tool = (name: string, extra: Record<string, any> = {}): ToolDef => ({ name, description: `${name} tool`, inputSchema: { type: 'object', properties: { q: { type: 'string' } } }, ...extra })
const call = (name: string, args: any) => ({ kind: 'call' as const, name, args })
const textOf = (r: any): string => (r.ok as any[]).map((c) => c.text).join('\n')
const methods = (o: { requests: { body: string | null }[] }): string[] => o.requests.map((r) => { try { return JSON.parse(r.body ?? '').method ?? '(응답)' } catch { return '(본문 없음)' } })

const scenario = (s: Partial<ToolsScenario> & { server: StreamableOpts | (() => Responder); urls?: string[] }): ToolsScenario => {
  const { server, urls, ...rest } = s
  return {
    db: withUrls(...(urls ?? [URL1])),
    responders: () => many(typeof server === 'function' ? server() : streamableServer(server)),
    steps: [{ kind: 'list' }],
    ...rest,
  }
}

describe('스트리밍 HTTP 전송', () => {
  it('핸드셰이크, 도구 목록, 도구 호출의 요청이 같다', async () => {
    const o = await expectToolsParity(
      scenario({ server: { pages: [[tool('echo'), tool('add')]], sessionId: 'sess-1', instructions: 'be careful' }, steps: [{ kind: 'list' }, { kind: 'meta' }, call('echo', { q: 'hi' }), call('add', {})] }),
      (o) => {
        expect(methods(o)).toEqual(['initialize', 'notifications/initialized', 'tools/list', 'tools/call', 'tools/call'])
        expect((o.results[0] as any).ok.map((t: any) => t.name)).toEqual(['echo', 'add'])
        expect((o.results[0] as any).ok[0].mcpURL).toBe(URL1)
        expect(textOf(o.results[2])).toBe('called echo {"q":"hi"}')
        expect(header(o.requests[2], 'mcp-session-id')).toBe('sess-1')
      },
    )
    void o
  })
  it('도구 목록이 nextCursor 로 이어진다', async () => {
    await expectToolsParity(scenario({ server: { pages: [[tool('a')], [tool('b')], [tool('c')]] } }), (o) => {
      expect((o.results[0] as any).ok.map((t: any) => t.name)).toEqual(['a', 'b', 'c'])
      expect(o.requests.filter((r) => JSON.parse(r.body ?? '{}').method === 'tools/list')).toHaveLength(3)
    })
  })
  it('도구 목록은 한 번만 받아 두고 쓴다(두 번째 목록은 요청이 없다)', async () => {
    await expectToolsParity(scenario({ server: { pages: [[tool('a')]] }, steps: [{ kind: 'list' }, { kind: 'list' }, call('a', {})] }), (o) => {
      expect(methods(o)).toEqual(['initialize', 'notifications/initialized', 'tools/list', 'tools/call'])
    })
  })
  it('도구 호출이 JSON-RPC 오류를 돌려준다', async () => {
    await expectToolsParity(scenario({ server: { pages: [[tool('bad')]], call: () => ({ error: { code: -32000, message: 'nope', data: { x: 1 } } }) }, steps: [{ kind: 'list' }, call('bad', {})] }), (o) => expect(textOf(o.results[1])).toBe('Error calling bad: {"code":-32000,"message":"nope","data":{"x":1}}'))
  })
  it('도구 호출 결과에 이미지·리소스 내용이 있다', async () => {
    const content = [{ type: 'image', data: 'AAAA', mimeType: 'image/png' }, { type: 'resource', resource: { uri: 'file:///a', mimeType: 'text/plain', text: 'T' } }, { type: 'text', text: 'plain' }]
    await expectToolsParity(scenario({ server: { pages: [[tool('rich')]], call: () => ({ content }) }, steps: [{ kind: 'list' }, call('rich', { a: [1, 2] })] }), (o) => expect((o.results[1] as any).ok).toEqual(content))
  })
  it('도구 호출 결과에 content 가 없다', async () => {
    await expectToolsParity(scenario({ server: () => (req: OuterRequest) => (rpcBody(req)?.method === 'tools/call' ? json({ jsonrpc: '2.0', id: rpcBody(req).id, result: {} }) : streamableServer({ pages: [[tool('x')]] })(req)), steps: [{ kind: 'list' }, call('x', {})] }))
  })
  it('프로토콜 버전 2024-11-05 서버', async () => {
    await expectToolsParity(scenario({ server: { protocolVersion: '2024-11-05', pages: [[tool('a')]] }, steps: [{ kind: 'list' }, call('a', {})] }))
  })
  it('모르는 프로토콜 버전 서버', async () => {
    await expectToolsParity(scenario({ server: { protocolVersion: '1999-01-01', pages: [[tool('a')]] }, steps: [{ kind: 'list' }, call('a', {})] }))
  })
  it('서버가 tools 능력이 없으면 목록이 비고 도구를 찾지 못한다', async () => {
    await expectToolsParity(scenario({ server: { capabilities: { prompts: {} } }, steps: [{ kind: 'list' }, call('a', {})] }), (o) => {
      expect((o.results[0] as any).ok).toEqual([])
      expect(textOf(o.results[1])).toBe('Tool a not found on any MCP')
    })
  })
  it('응답이 text/event-stream 한 번으로 온다', async () => {
    await expectToolsParity(scenario({ server: { inlineSse: true, pages: [[tool('s')]] }, steps: [{ kind: 'list' }, call('s', { q: 1 })] }), (o) => {
      expect(textOf(o.results[1])).toBe('called s {"q":1}')
    })
  })
  it('핸드셰이크 응답에 serverInfo 가 없으면 그 서버는 빠진다', async () => {
    await expectToolsParity(scenario({ server: { noServerInfo: true }, steps: [{ kind: 'list' }, { kind: 'meta' }] }), (o) => expect((o.results[0] as any).ok).toEqual([]))
  })
  it('서버가 initialize 에 500 으로 답한다', async () => {
    await expectToolsParity(scenario({ server: { failMethods: { initialize: 500 } }, steps: [{ kind: 'list' }, { kind: 'meta' }] }), (o) => expect((o.results[0] as any).ok).toEqual([]))
  })
  it('서버가 JSON 이 아닌 응답을 준다', async () => {
    await expectToolsParity(scenario({ server: () => () => new Response('hello', { status: 200, headers: { 'content-type': 'text/plain' } }), steps: [{ kind: 'list' }] }), (o) => expect((o.results[0] as any).ok).toEqual([]))
  })
  it('서버 요청이 던진다(네트워크 오류)', async () => {
    await expectToolsParity(scenario({ server: () => () => { throw new TypeError('fetch failed') }, steps: [{ kind: 'list' }] }), (o) => expect((o.results[0] as any).ok).toEqual([]))
  })
  it('도구 호출 중 요청이 던진다', async () => {
    let n = 0
    await expectToolsParity(
      scenario({ server: () => { const ok = streamableServer({ pages: [[tool('a')]] }); n = 0; return (req: OuterRequest) => { n += 1; if (rpcBody(req)?.method === 'tools/call') throw new TypeError('fetch failed'); return ok(req) } }, steps: [{ kind: 'list' }, call('a', {})] }),
      (o) => expect(textOf(o.results[1])).toMatch(/Error calling a: /),
    )
    void n
  })
  it('같은 도구 이름이 두 서버에 있으면 앞 서버가 받는다', async () => {
    await expectToolsParity(
      scenario({ urls: [URL1, URL2], server: () => (req: OuterRequest) => streamableServer({ serverName: req.url.includes('other') ? 'Other' : 'First', pages: [[tool('same')]], call: (n) => ({ content: [{ type: 'text', text: `${req.url} ${n}` }] }) })(req), steps: [{ kind: 'list' }, { kind: 'meta' }, call('same', {})] }),
      (o) => expect(textOf(o.results[2])).toContain('mcp.example.test'),
    )
  })
  it('한 서버가 실패해도 다른 서버의 도구는 나온다', async () => {
    await expectToolsParity(scenario({ urls: [URL1, URL2], server: () => (req: OuterRequest) => (req.url.includes('other') ? new Response('x', { status: 500 }) : streamableServer({ pages: [[tool('ok')]] })(req)), steps: [{ kind: 'list' }] }), (o) => expect((o.results[0] as any).ok.map((t: any) => t.name)).toEqual(['ok']))
  })
  it('http 가 아닌 주소는 연결하지 않는다', async () => {
    await expectToolsParity({ db: withUrls('ftp://x/mcp'), steps: [{ kind: 'list' }, call('a', {})], responders: [] }, (o) => expect(o.requests).toHaveLength(0))
  })
  it('목록에서 모듈이 빠지면 다음 호출에서 연결이 정리된다(extra 로 더한 주소가 사라진다)', async () => {
    await expectToolsParity(
      scenario({ server: { pages: [[tool('a')]] }, urls: [], steps: [{ kind: 'list', extra: [URL1] }, { kind: 'list' }, { kind: 'list', extra: [URL1] }] }),
      (o) => {
        expect((o.results[1] as any).ok).toEqual([])
        expect(methods(o).filter((m) => m === 'initialize')).toHaveLength(2)
      },
    )
  })
  it('연결을 버렸다가 다시 만든다', async () => {
    await expectToolsParity(scenario({ server: { pages: [[tool('a')]], sessionId: 'sx' }, steps: [{ kind: 'list' }, { kind: 'reconnect' }, { kind: 'list' }, call('a', {})] }), (o) => expect(methods(o).filter((m) => m === 'initialize')).toHaveLength(2))
  })
  it('stdio: 로 감싼 주소는 안의 url 로 연결한다', async () => {
    await expectToolsParity(scenario({ urls: ['stdio:' + JSON.stringify({ url: URL1 })], server: { pages: [[tool('a')]] }, steps: [{ kind: 'list' }, call('a', {})] }), (o) => expect(o.requests[0].url).toBe(URL1))
  })
  it('stdio: 명령 실행은 서버판이 지원하지 않는다', async () => {
    await expectToolsParity(scenario({ urls: ['stdio:' + JSON.stringify({ command: 'x', args: ['a'] })], server: {} }), (o) => expect((o.results[0] as any).thrown).toMatch(/stdio MCPs are only supported in Local Version/))
  })
  it('stdio: 잘못된 JSON, 주소도 명령도 없는 JSON', async () => {
    await expectToolsParity(scenario({ urls: ['stdio:notjson'], server: {}, steps: [{ kind: 'list' }] }), (o) => expect((o.results[0] as any).thrown).toMatch(/Failed to parse MCP JSON/))
    await expectToolsParity(scenario({ urls: ['stdio:{}'], server: {}, steps: [{ kind: 'list' }] }), (o) => expect((o.results[0] as any).thrown).toMatch(/does not contain a valid URL/))
  })
  it('서버 주소에 쿼리가 있고 응답 머리가 여러 개다', async () => {
    await expectToolsParity(scenario({ urls: [URL1 + '?token=abc'], server: { pages: [[tool('a')]], sessionId: 'sq' }, steps: [{ kind: 'list' }, call('a', { q: 'x' })] }))
  })
  // 원본 mcplib.ts:196-211 (ping 에 한 번만 답한다), 239-242 (답의 본문)
  it('스트림 안의 서버 ping 에 답한다(같은 id 는 한 번만)', async () => {
    const pingBody = (id: string) => JSON.stringify({ jsonrpc: '2.0', id, result: {} })
    await expectToolsParity(
      scenario({ server: { inlineSse: true, pages: [[tool('a')]], pingOn: { 'tools/list': ['p1'], 'tools/call': ['p1', 'p2'] } }, steps: [{ kind: 'list' }, call('a', { q: 1 })] }),
      (o) => {
        const replies = (id: string) => o.requests.filter((r) => r.body === pingBody(id))
        expect(replies('p1')).toHaveLength(1)
        expect(replies('p2')).toHaveLength(1)
        expect(replies('p1')[0].url).toBe(URL1)
        expect(replies('p2')[0].url).toBe(URL1)
        expect((o.results[0] as any).ok.map((t: any) => t.name)).toEqual(['a'])
        expect(textOf(o.results[1])).toBe('called a {"q":1}')
      },
    )
  })
  // 원본 mcplib.ts:382-388 (sessionId 가 있고 404 이면 destroy 뒤 같은 요청을 다시), 843-855 (destroy)
  it('세션이 만료돼 404 가 오면 세션 없이 같은 요청을 다시 보낸다', async () => {
    await expectToolsParity(
      scenario({ server: { sessionId: 'sess-1', pages: [[tool('a')]], expireSession: { method: 'tools/list' } }, steps: [{ kind: 'list' }, call('a', {}), call('a', {})] }),
      (o) => {
        const lists = o.requests.map((r, i) => ({ r, i })).filter((x) => rpcBody(x.r)?.method === 'tools/list')
        expect(header(lists[0].r, 'mcp-session-id')).toBe('sess-1')
        expect(lists[1].i).toBe(lists[0].i + 1)
        expect(header(lists[1].r, 'mcp-session-id')).toBeUndefined()
        expect((o.results[0] as any).ok.map((t: any) => t.name)).toContain('a')
      },
    )
  })
  it('세션 404 가 계속돼도 재요청은 한 번뿐이다', async () => {
    await expectToolsParity(
      scenario({ server: { sessionId: 'sess-1', pages: [[tool('a')]], expireSession: { method: 'tools/list', times: 5 } }, steps: [{ kind: 'list' }, call('a', {})] }),
      (o) => {
        const lists = o.requests.filter((r) => rpcBody(r)?.method === 'tools/list')
        expect(lists.length).toBeGreaterThanOrEqual(2)
        expect(header(lists[0], 'mcp-session-id')).toBe('sess-1')
        expect(header(lists[1], 'mcp-session-id')).toBeUndefined()
      },
    )
  })
  it('세션이 없으면 404 에도 다시 보내지 않는다', async () => {
    await expectToolsParity(scenario({ server: { pages: [[tool('a')]], failMethods: { 'tools/list': 404 } } }), (o) => {
      expect(o.requests.filter((r) => rpcBody(r)?.method === 'tools/list')).toHaveLength(1)
    })
  })
})

describe('SSE 전송(스트리밍 전송이 404 일 때)', () => {
  it('endpoint 이벤트를 받고 그 주소로 보내며 응답은 스트림으로 받는다', async () => {
    await expectToolsParity(scenario({ server: () => sseServer({ pages: [[tool('a'), tool('b')]] }), steps: [{ kind: 'list' }, { kind: 'meta' }, call('b', { q: 'z' })] }), (o) => {
      expect((o.results[0] as any).ok.map((t: any) => t.name)).toEqual(['a', 'b'])
      expect(o.requests[0].method).toBe('POST')
      expect(o.requests[1].method).toBe('GET')
      expect(o.requests[2].url).toBe('https://mcp.example.test/messages')
      expect(textOf(o.results[2])).toBe('called b {"q":"z"}')
    })
  })
  it('SSE 도구 호출이 오류를 돌려준다', async () => {
    await expectToolsParity(scenario({ server: () => sseServer({ pages: [[tool('a')]], call: () => ({ error: { code: 1, message: 'm' } }) }), steps: [{ kind: 'list' }, call('a', {})] }), (o) => expect(textOf(o.results[1])).toBe('Error calling a: {"code":1,"message":"m"}'))
  })
  it('SSE 연결 자체가 거절된다', async () => {
    await expectToolsParity(scenario({ server: () => (req: OuterRequest) => new Response('gone', { status: req.method === 'GET' ? 503 : 404 }), steps: [{ kind: 'list' }] }), (o) => expect((o.results[0] as any).ok).toEqual([]))
  })
  it('SSE 로 두 번째 서버의 같은 이름 도구', async () => {
    await expectToolsParity(scenario({ urls: [URL1, URL2], server: () => { const servers: Record<string, Responder> = {}; return (req: OuterRequest) => (servers[new URL(req.url).host] ??= sseServer({ pages: [[tool('a')]] }))(req) }, steps: [{ kind: 'list' }, call('a', {})] }))
  })
  it('SSE 전송에서 서버 ping 에 endpoint 주소로 답한다', async () => {
    await expectToolsParity(scenario({ server: () => sseServer({ pages: [[tool('a')]], pingOn: { 'tools/list': ['s1'] } }), steps: [{ kind: 'list' }, call('a', { q: 'z' })] }), (o) => {
      const replies = o.requests.map((r, i) => ({ r, i })).filter((x) => x.r.body === JSON.stringify({ jsonrpc: '2.0', id: 's1', result: {} }))
      expect(replies).toHaveLength(1)
      expect(replies[0].r.url).toBe('https://mcp.example.test/messages')
      expect(header(replies[0].r, 'accept')).toBe('*/*')
      const listAt = o.requests.findIndex((r) => rpcBody(r)?.method === 'tools/list')
      expect(replies[0].i).toBe(listAt + 1)
      expect((o.results[0] as any).ok.map((t: any) => t.name)).toEqual(['a'])
    })
  })
})

describe('OAuth(initialize 가 401 일 때)', () => {
  // 원본 mcplib.ts:557-716 (oauthLogin). 서버: 인증 없는 initialize 는 401, 토큰이 있으면 정상.
  const oauthServer = (opts: { discovery?: boolean; registerStatus?: number; helperOk?: boolean; tokenStatus?: number; revokeOn?: string } = {}) => (): Responder => {
    const ok = streamableServer({ pages: [[tool('secure')]] })
    // revokeOn: 'Bearer AT' 를 단 그 방법의 요청이 처음 오면 그 뒤로 'Bearer AT' 는 401 이다(그 요청도 401). refresh_token 교환은 'AT2' 를 준다(원본은 응답이 200 이 아닐 때만 그 토큰을 쓰므로 mcplib.ts:622 상태 201).
    let revoked = false
    return (req) => {
      const u = new URL(req.url)
      if (u.pathname === '/.well-known/oauth-authorization-server') {
        return opts.discovery ? json({ authorization_endpoint: 'https://auth.example.test/authorize', token_endpoint: 'https://auth.example.test/token', registration_endpoint: 'https://auth.example.test/register' }) : new Response('nf', { status: 404 })
      }
      if (u.host === 'auth.example.test' || u.pathname === '/register' || u.pathname === '/token') {
        if (u.pathname === '/register') return json({ client_id: 'cid', client_secret: 'csec' }, { status: opts.registerStatus ?? 201 })
        if (u.pathname === '/token' && opts.revokeOn && req.body?.includes('grant_type=refresh_token')) return json({ access_token: 'AT2', refresh_token: 'RT2' }, { status: 201 })
        if (u.pathname === '/token') return opts.tokenStatus && opts.tokenStatus !== 200 ? new Response('no', { status: opts.tokenStatus }) : json({ access_token: 'AT', refresh_token: 'RT' })
      }
      if (u.host === 'account.sionyw.com') return json(opts.helperOk === false ? { success: false } : { success: true, payload: { code: 'authcode' } })
      const auth = header(req, 'authorization')
      if (opts.revokeOn && auth === 'Bearer AT' && rpcBody(req)?.method === opts.revokeOn) revoked = true
      if (revoked && auth === 'Bearer AT') return new Response('unauthorized', { status: 401 })
      if (auth !== 'Bearer AT' && !(opts.revokeOn && auth === 'Bearer AT2')) return new Response('unauthorized', { status: 401 })
      return ok(req)
    }
  }
  const oauth = (opts: Parameters<typeof oauthServer>[0], extra: Partial<ToolsScenario> = {}): ToolsScenario => scenario({ server: oauthServer(opts), answers: ['CODE'], steps: [{ kind: 'list' }, call('secure', { q: 1 })], ...extra })

  it('기본 주소로 등록하고 코드를 입력받아 토큰을 얻은 뒤 연결한다(refresh token 이 DB 에 저장된다)', async () => {
    await expectToolsParity(oauth({}), (o) => {
      expect((o.results[0] as any).ok.map((t: any) => t.name)).toEqual(['secure'])
      expect(o.opened).toHaveLength(1)
      expect(o.alerts.map((a) => a.type)).toEqual(['input'])
      expect(o.db.authRefreshes).toHaveLength(1)
    })
  })
  it('발견 주소가 있으면 그것을 쓴다', async () => {
    await expectToolsParity(oauth({ discovery: true }), (o) => expect(o.opened[0]).toContain('https://auth.example.test/authorize'))
  })
  it('클라이언트 등록이 실패한다', async () => {
    await expectToolsParity(oauth({ registerStatus: 500 }), (o) => expect(o.opened).toHaveLength(0))
  })
  it('도우미 서버가 코드를 주지 않는다', async () => {
    await expectToolsParity(oauth({ helperOk: false }, { answers: ['CODE', 'CODE'] }), (o) => expect((o.results[0] as any).ok).toEqual([]))
  })
  it('토큰 교환이 실패한다', async () => {
    await expectToolsParity(oauth({ tokenStatus: 400 }, { answers: ['CODE', 'CODE'] }), (o) => expect((o.results[0] as any).ok).toEqual([]))
  })
  // 원본 mcplib.ts:382-388 (accessToken 이 있고 401 이면 destroy 뒤 같은 요청을 다시)
  it('토큰이 취소돼 401 이 오면 토큰 없이 다시 보내고, 다음 호출에서 refresh token 으로 새 토큰을 받는다', async () => {
    await expectToolsParity(oauth({ revokeOn: 'tools/call' }, { steps: [{ kind: 'list' }, call('secure', { q: 1 }), call('secure', { q: 2 })] }), (o) => {
      const calls = o.requests.map((r, i) => ({ r, i })).filter((x) => rpcBody(x.r)?.method === 'tools/call')
      expect(header(calls[0].r, 'authorization')).toBe('Bearer AT')
      expect(calls[1].i).toBe(calls[0].i + 1)
      expect(header(calls[1].r, 'authorization')).toBeUndefined()
      const refreshAt = o.requests.findIndex((r) => r.body?.includes('grant_type=refresh_token'))
      expect(refreshAt).toBeGreaterThan(calls[1].i)
      expect(header(calls[calls.length - 1].r, 'authorization')).toBe('Bearer AT2')
      expect(o.leftoverAnswers).toBe(0)
    })
  })
  it('저장된 refresh token 이 있으면 먼저 그것으로 토큰 요청을 한다', async () => {
    const db = withUrls(URL1)
    db.authRefreshes = [{ url: URL1, clientId: 'c0', clientSecret: 's0', refreshToken: 'r0', tokenUrl: 'https://mcp.example.test/token' }]
    await expectToolsParity(oauth({}, { db }), (o) => expect(o.requests.some((r) => r.body?.includes('grant_type=refresh_token'))).toBe(true))
  })
})
