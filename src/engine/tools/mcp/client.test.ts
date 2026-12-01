import { createHash } from 'node:crypto'
import { describe, expect, test } from 'vitest'
import type { UrlOpener } from '../../../ports/urlOpener'
import { jsonResponse, makeHttp, makeIds, makeUserDialog, type FakeCall } from '../tools.testkit'
import { MCPClient } from './client'

// 기대값은 원본 reference/src/ts/process/mcp/mcplib.ts:80-860 을 따라가 손으로 구했다.
const URL_ = 'https://example.test/mcp'
const INFO = { protocolVersion: '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'Remote', version: '9' }, instructions: 'hi' }

function makeClient(handler: (call: FakeCall) => Response | Promise<Response>, answers: string[] = []) {
    const { http, calls } = makeHttp(handler)
    const ids = makeIds()
    const userDialog = makeUserDialog(answers)
    const opened: string[] = []
    const urlOpener: UrlOpener = { openURL: (u) => { opened.push(u) } }
    const client = new MCPClient(URL_, { http, ids, userDialog, urlOpener })
    return { client, calls, ids, userDialog, opened }
}

// initialize 에는 INFO, 알림에는 202, 그 밖의 요청에는 more 가 만든 응답.
function server(more: (call: FakeCall) => Response | undefined = () => undefined, session?: string) {
    return (call: FakeCall) => {
        const m = call.json?.method
        if (m === 'initialize') {
            return jsonResponse({ jsonrpc: '2.0', id: call.json.id, result: INFO }, session ? { headers: { 'Mcp-Session-Id': session } } : {})
        }
        if (m === 'notifications/initialized') return new Response(null, { status: 202 })
        return more(call) ?? jsonResponse({ jsonrpc: '2.0', id: call.json?.id, result: {} })
    }
}

describe('handshake over streamable HTTP', () => {
    test('sends initialize then the initialized notification and keeps the session id', async () => {
        const { client, calls } = makeClient(server(() => undefined, 'sess-1'))
        const info = await client.checkHandshake()
        expect(info).toEqual(INFO)
        expect(client.initialized).toBe(true)
        expect(client.sessionId).toBe('sess-1')
        expect(client.protocolVersion).toBe('2025-03-26')

        expect(calls.length).toBe(2)
        expect(calls[0].url).toBe(URL_)
        expect(calls[0].args.method).toBe('POST')
        expect(calls[0].args.headers).toEqual({ 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' })
        expect(calls[0].args.body).toBe(JSON.stringify({
            jsonrpc: '2.0',
            id: 'id-2',
            method: 'initialize',
            params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'RS-MCP-CLIENT', version: '1.0.0' } },
        }))
        // 알림은 id 와 params 가 없다. 세션 머리는 이 요청부터 붙는다.
        expect(calls[1].args.body).toBe('{"jsonrpc":"2.0","method":"notifications/initialized"}')
        expect(calls[1].args.headers).toEqual({ 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'Mcp-Session-Id': 'sess-1' })
    })

    test('checkHandshake does not repeat the handshake once initialized', async () => {
        const { client, calls } = makeClient(server())
        await client.checkHandshake()
        await client.checkHandshake()
        expect(calls.length).toBe(2)
    })

    test('an unsupported protocol version is kept as the default 2025-03-26 and still succeeds', async () => {
        const { client } = makeClient((call) => call.json.method === 'initialize'
            ? jsonResponse({ jsonrpc: '2.0', id: call.json.id, result: { ...INFO, protocolVersion: '1999' } })
            : new Response(null, { status: 202 }))
        await client.handshake()
        expect(client.protocolVersion).toBe('2025-03-26')
    })

    test('a reply without serverInfo fails with the original string', async () => {
        const { client } = makeClient((call) => jsonResponse({ jsonrpc: '2.0', id: call.json.id, result: {} }))
        await expect(client.handshake()).rejects.toBe('MCP Handshake Failed')
    })

    test('a reply that is not json becomes an internal error result', async () => {
        const { client } = makeClient(() => new Response('x', { status: 200, headers: { 'Content-Type': 'text/plain' } }))
        const r = await client.request('ping')
        expect(r.rpc.error).toEqual({ code: -32603, message: 'Invalid Content-Type', data: { contentType: 'text/plain' } })
        expect(r.http.status).toBe(200)
    })

    test('a network failure becomes status 500 "Internal Error"', async () => {
        const { client } = makeClient(() => { throw new Error('offline') })
        const r = await client.request('ping')
        expect(r).toEqual({ rpc: { jsonrpc: '2.0', id: '', error: { code: 500, message: 'Internal Error' } }, http: { status: 500, headers: {} } })
    })

    test('the access token is sent as a bearer header', async () => {
        const { http, calls } = makeHttp(server())
        const c = new MCPClient(URL_, { http, ids: makeIds(), userDialog: makeUserDialog(), urlOpener: { openURL() {} } }, { accessToken: 'tok' })
        await c.handshake()
        expect(calls[0].args.headers!.Authorization).toBe('Bearer tok')
    })
})

describe('tools', () => {
    test('tools/list follows nextCursor, is cached, and tools/call returns the content', async () => {
        const pages: Record<string, any> = {
            undefined: { tools: [{ name: 'a', description: '', inputSchema: {} }], nextCursor: 'c1' },
            c1: { tools: [{ name: 'b', description: '', inputSchema: {} }] },
        }
        const { client, calls } = makeClient(server((call) => {
            if (call.json.method === 'tools/list') return jsonResponse({ jsonrpc: '2.0', id: call.json.id, result: pages[String(call.json.params?.cursor)] })
            if (call.json.method === 'tools/call') return jsonResponse({ jsonrpc: '2.0', id: call.json.id, result: { content: [{ type: 'text', text: 'done' }] } })
        }))
        const tools = await client.getToolList()
        expect(tools.map((t) => t.name)).toEqual(['a', 'b'])
        const list = calls.filter((c) => c.json.method === 'tools/list')
        // 첫 요청은 params 가 없다(cursor 가 비면 지운다).
        expect(list[0].json.params).toEqual({})
        expect(list[1].json.params).toEqual({ cursor: 'c1' })
        await client.getToolList()
        expect(calls.filter((c) => c.json.method === 'tools/list').length).toBe(2)

        const r = await client.callTool('a', { x: 1 })
        expect(r).toEqual([{ type: 'text', text: 'done' }])
        const call = calls.find((c) => c.json.method === 'tools/call')!
        expect(call.json.params).toEqual({ name: 'a', arguments: { x: 1 } })
    })

    test('an RPC error becomes a text result', async () => {
        const { client } = makeClient(server((call) => {
            if (call.json.method === 'tools/call') return jsonResponse({ jsonrpc: '2.0', id: call.json.id, error: { code: -1, message: 'bad' } })
        }))
        expect(await client.callTool('a', {})).toEqual([{ type: 'text', text: 'Error calling a: {"code":-1,"message":"bad"}' }])
    })

    test('a server without the tools capability', async () => {
        const { client } = makeClient((call) => call.json.method === 'initialize'
            ? jsonResponse({ jsonrpc: '2.0', id: call.json.id, result: { ...INFO, capabilities: {} } })
            : new Response(null, { status: 202 }))
        expect(await client.getToolList()).toEqual([])
        await expect(client.callTool('a', {})).rejects.toThrow('MCP Server does not support tools')
    })

    test('prompts/list is empty without the prompts capability and loaded with it', async () => {
        const a = makeClient(server())
        expect(await a.client.getPromptList()).toEqual([])
        const b = makeClient((call) => {
            if (call.json.method === 'initialize') return jsonResponse({ jsonrpc: '2.0', id: call.json.id, result: { ...INFO, capabilities: { prompts: {} } } })
            if (call.json.method === 'prompts/list') return jsonResponse({ jsonrpc: '2.0', id: call.json.id, result: { prompts: [{ name: 'p' }] } })
            return new Response(null, { status: 202 })
        })
        expect(await b.client.getPromptList()).toEqual([{ name: 'p' }])
    })
})

describe('session handling', () => {
    test('404 with a session destroys it and sends the request again without the session header', async () => {
        let pings = 0
        const { client, calls } = makeClient(server((call) => {
            if (call.json.method === 'ping') {
                pings += 1
                return pings === 1 ? jsonResponse({}, { status: 404 }) : jsonResponse({ jsonrpc: '2.0', id: call.json.id, result: { pong: true } })
            }
        }, 'sess-1'))
        await client.handshake()
        const r = await client.request('ping')
        expect(r.rpc.result).toEqual({ pong: true })
        const pingCalls = calls.filter((c) => c.json?.method === 'ping')
        expect(pingCalls[0].args.headers!['Mcp-Session-Id']).toBe('sess-1')
        expect(pingCalls[1].args.headers!['Mcp-Session-Id']).toBeUndefined()
        expect(client.initialized).toBe(false)
        expect(client.sessionId).toBeNull()
    })

    test('destroy resets the state and calls onDestroy', () => {
        const { client } = makeClient(server())
        let called = 0
        client.onDestroy = () => { called += 1 }
        client.initialized = true
        client.sessionId = 's'
        client.accessToken = 't'
        client.destroy()
        expect([client.initialized, client.sessionId, client.accessToken, client.sseEndpoint, called]).toEqual([false, null, null, null, 1])
    })
})

describe('handshake over SSE (fallback when the streamable endpoint answers 404)', () => {
    test('opens the event stream, reads the endpoint, and gets replies through the stream', async () => {
        const enc = new TextEncoder()
        let controller!: ReadableStreamDefaultController<Uint8Array>
        const stream = new ReadableStream<Uint8Array>({ start(c) { controller = c } })
        const { client, calls } = makeClient((call) => {
            if (call.url === URL_ && call.args.method === 'POST') return jsonResponse({}, { status: 404 })
            if (call.url === URL_ && call.args.method === 'GET') {
                controller.enqueue(enc.encode('event: endpoint\ndata: /messages?s=1\n\n'))
                return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
            }
            if (call.url === 'https://example.test/messages?s=1') {
                if (call.json.method === 'initialize') {
                    controller.enqueue(enc.encode(`event: message\ndata: ${JSON.stringify({ jsonrpc: '2.0', id: call.json.id, result: { ...INFO, protocolVersion: '2024-11-05' } })}\n\n`))
                }
                return new Response(null, { status: 202 })
            }
            throw new Error('unexpected ' + call.url)
        })
        const info = await client.checkHandshake()
        expect(info.serverInfo.name).toBe('Remote')
        expect(client.protocolVersion).toBe('2024-11-05')
        expect(client.sseEndpoint).toBe('https://example.test/messages?s=1')
        expect(calls.map((c) => [c.args.method, c.url])).toEqual([
            ['POST', URL_],
            ['GET', URL_],
            ['POST', 'https://example.test/messages?s=1'],
            ['POST', 'https://example.test/messages?s=1'],
        ])
        expect(calls[1].args.headers).toEqual({ Accept: 'text/event-stream' })
        // SSE 전송의 요청은 Accept: */* 로 간다.
        expect(calls[2].args.headers).toEqual({ 'Content-Type': 'application/json', Accept: '*/*' })
        expect(calls[3].json).toEqual({ jsonrpc: '2.0', method: 'notifications/initialized' })
        controller.close()
    })

    test('a stream answer that is not 200 is an error', async () => {
        const { client } = makeClient((call) => call.args.method === 'GET' ? new Response('no', { status: 503, statusText: 'Unavailable' }) : jsonResponse({}, { status: 404 }))
        await expect(client.handshake()).rejects.toThrow(/^Failed to connect to MCP server: 503/)
    })

    test('a ping from the server is answered with an empty result carrying the same id', async () => {
        const enc = new TextEncoder()
        let controller!: ReadableStreamDefaultController<Uint8Array>
        const stream = new ReadableStream<Uint8Array>({ start(c) { controller = c } })
        const { client, calls } = makeClient((call) => {
            if (call.url === URL_ && call.args.method === 'POST') return jsonResponse({}, { status: 404 })
            if (call.url === URL_ && call.args.method === 'GET') {
                controller.enqueue(enc.encode('event: endpoint\ndata: /m\n\n'))
                return new Response(stream, { status: 200, headers: { 'Content-Type': 'text/event-stream' } })
            }
            if (call.json?.method === 'initialize') {
                controller.enqueue(enc.encode(`data: ${JSON.stringify({ jsonrpc: '2.0', id: 'srv-ping', method: 'ping' })}\n\n`))
                controller.enqueue(enc.encode(`data: ${JSON.stringify({ jsonrpc: '2.0', id: call.json.id, result: INFO })}\n\n`))
            }
            return new Response(null, { status: 202 })
        })
        await client.handshake()
        const reply = calls.find((c) => c.json?.result && c.json.id === 'srv-ping')
        expect(reply?.json).toEqual({ jsonrpc: '2.0', id: 'srv-ping', result: {} })
        controller.close()
    })
})

describe('oauth login after a 401', () => {
    const REDIRECT = 'https://account.sionyw.com/oauthhelper'

    test('full flow: register, open the authorize url, exchange the code, keep the refresh token, handshake again', async () => {
        let initializes = 0
        const { client, calls, opened, userDialog, ids } = makeClient((call) => {
            const u = call.url
            if (u === 'https://example.test/.well-known/oauth-authorization-server') return new Response('', { status: 404 })
            if (u === 'https://example.test/register') return jsonResponse({ client_id: 'cid', client_secret: 'sec' }, { status: 201 })
            if (u === `${REDIRECT}/api`) return jsonResponse({ success: true, payload: { code: 'AUTHCODE' } })
            if (u === 'https://example.test/token') return jsonResponse({ access_token: 'AT', refresh_token: 'RT' })
            if (call.json?.method === 'initialize') {
                initializes += 1
                return initializes === 1 ? jsonResponse({}, { status: 401 }) : jsonResponse({ jsonrpc: '2.0', id: call.json.id, result: INFO })
            }
            return new Response(null, { status: 202 })
        }, ['USER-CODE'])
        const registered: unknown[] = []
        client.registerRefreshToken = (arg) => { registered.push(arg) }
        client.getRefreshToken = async () => undefined

        await client.handshake()

        // 인증 주소: 원본이 붙이는 인자 순서와 값
        expect(opened.length).toBe(1)
        const auth = new URL(opened[0])
        expect(auth.origin + auth.pathname).toBe('https://example.test/authorize')
        const verifier = (ids.used[2] + ids.used[3]).replace(/-/g, '') // 1번은 연결 객체, 2번은 첫 initialize 의 id
        expect([...auth.searchParams.keys()]).toEqual(['client_id', 'response_type', 'redirect_uri', 'scope', 'state', 'code_challenge', 'code_challenge_method'])
        expect(auth.searchParams.get('client_id')).toBe('cid')
        expect(auth.searchParams.get('response_type')).toBe('code')
        expect(auth.searchParams.get('redirect_uri')).toBe(REDIRECT)
        expect(auth.searchParams.get('scope')).toBe('')
        expect(auth.searchParams.get('code_challenge_method')).toBe('S256')
        expect(auth.searchParams.get('code_challenge')).toBe(createHash('sha256').update(verifier).digest('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_'))

        expect(userDialog.inputs.map((i) => i.msg)).toEqual(['Input Authorization Code'])
        const register = calls.find((c) => c.url === 'https://example.test/register')!
        expect(register.json).toEqual({
            client_name: 'RS-MCP-CLIENT', redirect_uris: [REDIRECT], response_types: ['code'], grant_types: ['authorization_code'], token_endpoint_auth_method: 'client_secret_basic',
        })
        expect(calls.find((c) => c.url === `${REDIRECT}/api`)!.json).toEqual({ code: 'USER-CODE' })
        const token = calls.find((c) => c.url === 'https://example.test/token')!
        expect(token.args.headers).toEqual({ 'Content-Type': 'application/x-www-form-urlencoded' })
        expect(token.args.body).toBe(new URLSearchParams({
            grant_type: 'authorization_code', code: 'AUTHCODE', redirect_uri: REDIRECT, client_id: 'cid', client_secret: 'sec', code_verifier: verifier,
        }).toString())

        expect(registered).toEqual([{ clientId: 'cid', clientSecret: 'sec', refreshToken: 'RT', tokenUrl: 'https://example.test/token' }])
        expect(client.accessToken).toBe('AT')
        expect(client.initialized).toBe(true)
        // 두 번째 initialize 부터 토큰이 붙는다.
        const inits = calls.filter((c) => c.json?.method === 'initialize')
        expect(inits[0].args.headers!.Authorization).toBeUndefined()
        expect(inits[1].args.headers!.Authorization).toBe('Bearer AT')
    })

    test('a registration that is not 201 fails', async () => {
        const { client } = makeClient((call) => {
            if (call.url.endsWith('/.well-known/oauth-authorization-server')) return new Response('', { status: 404 })
            if (call.url.endsWith('/register')) return jsonResponse({}, { status: 400 })
            return jsonResponse({}, { status: 401 })
        })
        await expect(client.handshake()).rejects.toThrow('Failed to register client with OAuth server')
    })

    test('uses the endpoints from the discovery document when it answers 200', async () => {
        const seen: string[] = []
        const { client } = makeClient((call) => {
            seen.push(call.url)
            if (call.url.endsWith('/.well-known/oauth-authorization-server')) {
                return jsonResponse({ authorization_endpoint: 'https://auth.test/a', token_endpoint: 'https://auth.test/t', registration_endpoint: 'https://auth.test/r' })
            }
            if (call.url === 'https://auth.test/r') return jsonResponse({}, { status: 500 })
            return jsonResponse({}, { status: 401 })
        })
        await expect(client.handshake()).rejects.toThrow('Failed to register client with OAuth server')
        expect(seen).toContain('https://auth.test/r')
    })

    test('a helper reply that is not a success fails', async () => {
        const { client } = makeClient((call) => {
            if (call.url.endsWith('/.well-known/oauth-authorization-server')) return new Response('', { status: 404 })
            if (call.url.endsWith('/register')) return jsonResponse({ client_id: 'cid', client_secret: 's' }, { status: 201 })
            if (call.url.endsWith('/oauthhelper/api')) return jsonResponse({ success: false })
            return jsonResponse({}, { status: 401 })
        }, ['code'])
        await expect(client.handshake()).rejects.toThrow('Failed to get authorization code from helper')
    })

    test('a token exchange that is not 200 fails', async () => {
        const { client } = makeClient((call) => {
            if (call.url.endsWith('/.well-known/oauth-authorization-server')) return new Response('', { status: 404 })
            if (call.url.endsWith('/register')) return jsonResponse({ client_id: 'cid', client_secret: 's' }, { status: 201 })
            if (call.url.endsWith('/oauthhelper/api')) return jsonResponse({ success: true, payload: { code: 'x' } })
            if (call.url.endsWith('/token')) return jsonResponse({}, { status: 400 })
            return jsonResponse({}, { status: 401 })
        }, ['code'])
        await expect(client.handshake()).rejects.toThrow('Failed to exchange authorization code for access token')
    })
})
