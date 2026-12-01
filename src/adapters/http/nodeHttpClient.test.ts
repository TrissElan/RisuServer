import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AddFetchLogArg, FetchLogRecorder, GlobalFetchArgs } from '../../ports/http'
import { type TestServer, startTestServer, unusedOrigin } from './httpTestServer.testkit'
import { createNodeHttpClient } from './nodeHttpClient'

const servers: TestServer[] = []
async function serve(...args: Parameters<typeof startTestServer>): Promise<TestServer> {
    const s = await startTestServer(...args)
    servers.push(s)
    return s
}
afterEach(async () => {
    while (servers.length > 0) {
        await servers.pop()!.close()
    }
})

function json(res: import('node:http').ServerResponse, data: unknown, status = 200, headers: Record<string, string> = {}) {
    res.writeHead(status, { 'content-type': 'application/json', ...headers })
    res.end(JSON.stringify(data))
}

function recorder() {
    const calls = {
        added: [] as AddFetchLogArg[],
        global: [] as { response: any, success: boolean, url: string, arg: GlobalFetchArgs, status?: number }[],
        responses: [] as { index: number, response: string }[],
    }
    const rec: FetchLogRecorder = {
        addFetchLog(arg) { calls.added.push(arg); return 0 },
        addFetchLogInGlobalFetch(response, success, url, arg, status) { calls.global.push({ response, success, url, arg, status }) },
        setFetchLogResponse(index, response) { calls.responses.push({ index, response }) },
    }
    return { rec, calls }
}

const client = (extra: Partial<Parameters<typeof createNodeHttpClient>[0]> = {}) =>
    createNodeHttpClient({ getSettings: () => ({ usePlainFetch: false }), ...extra })

describe('globalFetch: 직접 보내는 길(127.0.0.1 은 알려진 호스트, globalApi.svelte.ts:945-956)', () => {
    it('POST 본문은 JSON 으로, Content-Type 은 application/json 기본, 결과 모양', async () => {
        const s = await serve((_req, res) => json(res, { hello: 'world' }, 200, { 'x-reply': 'yes' }))
        const r = await client().globalFetch(`${s.origin}/v1/x?q=1`, { body: { a: 1, b: [1, 2] }, headers: { Authorization: 'Bearer k' } })
        expect(r.ok).toBe(true)
        expect(r.status).toBe(200)
        expect(r.data).toEqual({ hello: 'world' })
        expect(r.headers['x-reply']).toBe('yes')
        expect(r.headers['content-type']).toBe('application/json')
        const got = s.requests[0]
        expect(got.method).toBe('POST')
        expect(got.url).toBe('/v1/x?q=1')
        expect(got.headers['content-type']).toBe('application/json')
        expect(got.headers.authorization).toBe('Bearer k')
        expect(got.headers['x-forwarded-for']).toBeUndefined()
        expect(got.body.toString('utf-8')).toBe('{"a":1,"b":[1,2]}')
    })

    it('헤더로 준 Content-Type 이 기본값을 이긴다', async () => {
        const s = await serve((_req, res) => json(res, {}))
        await client().globalFetch(`${s.origin}/`, { body: {}, headers: { 'Content-Type': 'text/x-custom' } })
        expect(s.requests[0].headers['content-type']).toBe('text/x-custom')
    })

    it('GET 은 본문이 없다. GET 에 본문을 주면 400 으로 오류 글을 돌려준다', async () => {
        const s = await serve((_req, res) => json(res, { ok: 1 }))
        const ok = await client().globalFetch(`${s.origin}/g`, { method: 'GET' })
        expect(ok.ok).toBe(true)
        expect(s.requests[0].method).toBe('GET')
        expect(s.requests[0].body.length).toBe(0)
        const bad = await client().globalFetch(`${s.origin}/g`, { method: 'GET', body: { a: 1 } })
        expect(bad).toMatchObject({ ok: false, status: 400, headers: {} })
        expect(bad.data).toBe("TypeError: Failed to execute 'fetch' on 'Window': Request with GET/HEAD method cannot have body.")
        expect(s.requests.length).toBe(1)
    })

    it('2xx 가 아니면 ok:false 이고 본문은 그대로 푼다', async () => {
        const s = await serve((_req, res) => json(res, { error: 'nope' }, 401))
        const r = await client().globalFetch(`${s.origin}/`, { body: {} })
        expect(r).toMatchObject({ ok: false, status: 401, data: { error: 'nope' } })
    })

    it('JSON 이 아닌 응답은 풀다 실패해 400 과 오류 글(headers 는 비어 있다)', async () => {
        const s = await serve((_req, res) => { res.writeHead(200, { 'content-type': 'text/plain' }); res.end('plain text') })
        const r = await client().globalFetch(`${s.origin}/`, { body: {} })
        expect(r.ok).toBe(false)
        expect(r.status).toBe(400)
        expect(r.headers).toEqual({})
        expect(r.data).toMatch(/^SyntaxError/)
    })

    it('rawResponse 는 바이트 그대로(Uint8Array)', async () => {
        const s = await serve((_req, res) => { res.writeHead(200); res.end(Buffer.from([1, 2, 3, 255])) })
        const r = await client().globalFetch(`${s.origin}/`, { body: {}, rawResponse: true })
        expect(r.ok).toBe(true)
        expect(r.data).toBeInstanceOf(Uint8Array)
        expect(Array.from(r.data as Uint8Array)).toEqual([1, 2, 3, 255])
    })

    it('연결 실패는 던지지 않고 400, 오류 글', async () => {
        const origin = await unusedOrigin()
        const r = await client().globalFetch(`${origin}/`, { body: {} })
        expect(r).toMatchObject({ ok: false, status: 400, headers: {} })
        expect(typeof r.data).toBe('string')
        expect(r.data).toMatch(/^TypeError/)
    })

    it('미리 끊긴 신호는 요청을 보내지 않고 aborted', async () => {
        const s = await serve((_req, res) => json(res, {}))
        const ac = new AbortController()
        ac.abort()
        const r = await client().globalFetch(`${s.origin}/`, { body: {}, abortSignal: ac.signal })
        expect(r).toEqual({ ok: false, data: 'aborted', headers: {}, status: 400 })
        expect(s.requests.length).toBe(0)
    })

    it('올바르지 않은 주소는 400 과 오류 글', async () => {
        const r = await client().globalFetch('nope', { body: {} })
        expect(r).toMatchObject({ ok: false, status: 400, headers: {} })
        expect(r.data).toContain('Invalid URL')
    })

    it('잘못된 주소의 오류 글은 Chromium 의 것(Failed to construct URL)', async () => {
        for (const opts of [{ body: {} }, { body: {}, plainFetchForce: true }]) {
            const r = await client().globalFetch('nope', opts)
            expect(r).toEqual({ ok: false, data: "TypeError: Failed to construct 'URL': Invalid URL", headers: {}, status: 400 })
        }
    })

    it('plain 길의 연결 실패 글은 Chromium 의 것(Failed to fetch)', async () => {
        const origin = await unusedOrigin()
        const r = await client().globalFetch(`${origin}/`, { body: {}, plainFetchForce: true })
        expect(r).toEqual({ ok: false, data: 'TypeError: Failed to fetch', headers: {}, status: 400 })
    })

    it('plain 길에서 주소 해석이 GET 본문 검사보다 먼저다', async () => {
        const r = await client().globalFetch('nope', { method: 'GET', body: { a: 1 }, plainFetchForce: true })
        expect(r.data).toBe("TypeError: Failed to construct 'URL': Invalid URL")
    })

    it('프록시 길의 바깥 연결 실패는 서버(Node)의 글 그대로 (원본 server.cjs 의 500 응답)', async () => {
        const origin = await unusedOrigin()
        // globalFetch 는 서버의 HTML 오류 글을 안내 글로 바꿔 돌려준다(원본 globalApi.svelte.ts:1038). 서버의 글은 fetchNative 의 응답 본문에 그대로 보인다.
        const r = await client().globalFetch(`${origin}/`, { body: {}, plainFetchDeforce: true })
        expect(r).toMatchObject({ ok: false, status: 500, data: 'Responded HTML. Is your URL, API key, and password correct?' })
        const native = await client().fetchNative(`${origin}/`, { body: '{}', method: 'POST', networkRoute: 'local_network' })
        expect(native.status).toBe(500)
        expect(await native.text()).toContain('TypeError: fetch failed')
    })

    it('fetchNative 직접 길의 연결 실패는 TypeError Failed to fetch 로 던진다', async () => {
        const origin = await unusedOrigin()
        await expect(client().fetchNative(`${origin}/`, { body: '{}', method: 'POST' })).rejects.toThrow(new TypeError('Failed to fetch'))
        await expect(client().fetchNative(`${origin}/`, { body: '{}', method: 'POST' })).rejects.toMatchObject({ name: 'TypeError', message: 'Failed to fetch' })
    })

    it('requestTimeoutMs 안에 응답이 없으면 끊고 400', async () => {
        const s = await serve(() => { /* 응답하지 않는다 */ })
        const r = await client().globalFetch(`${s.origin}/`, { body: {}, requestTimeoutMs: 50 })
        expect(r).toMatchObject({ ok: false, status: 400 })
        expect(r.data).toContain('AbortError')
    })

    it('요청 기록: 성공은 응답 데이터와 상태가 남는다', async () => {
        const s = await serve((_req, res) => json(res, { v: 1 }))
        const { rec, calls } = recorder()
        const r = await client({ fetchLog: rec }).globalFetch(`${s.origin}/`, { body: { q: 1 }, chatId: 'c1' })
        expect(r.ok).toBe(true)
        expect(calls.global).toHaveLength(1)
        expect(calls.global[0]).toMatchObject({ response: { v: 1 }, success: true, url: `${s.origin}/`, status: 200 })
        expect(calls.global[0].arg.chatId).toBe('c1')
    })

    it('본문 가로채기: interceptor 이름이 있을 때만, 결과가 거짓이면 원래 본문, 던져도 계속', async () => {
        const s = await serve((_req, res) => json(res, {}))
        const seen: string[] = []
        const c = client({
            bodyInterceptors: () => [
                { id: 'a', callback: async (body, type) => { seen.push(type); return { ...body, a: 1 } } },
                { id: 'b', callback: async () => { throw new Error('boom') } },
                { id: 'c', callback: async () => null },
            ],
        })
        await c.globalFetch(`${s.origin}/`, { body: { x: 0 }, interceptor: 'kind' })
        expect(JSON.parse(s.requests[0].body.toString())).toEqual({ x: 0, a: 1 })
        expect(seen).toEqual(['kind'])
        await c.globalFetch(`${s.origin}/`, { body: { x: 0 } })
        expect(JSON.parse(s.requests[1].body.toString())).toEqual({ x: 0 })
    })
})

describe('globalFetch: 서버가 대신 보내던 길(plainFetchDeforce 로 프록시 길을 고른다, server.cjs:770-849)', () => {
    const viaProxy = { plainFetchDeforce: true } as const

    it('본문을 JSON 으로 읽어 다시 쓴다. x-forwarded-for 를 더하고 응답 머리를 걸러 낸다', async () => {
        const s = await serve((_req, res) => json(res, { ok: true }, 200, {
            'content-security-policy': "default-src 'none'",
            'content-security-policy-report-only': 'x',
            'clear-site-data': '"cache"',
            'cache-control': 'no-store',
            'x-keep': 'kept',
        }))
        const r = await client({ forwardedFor: '203.0.113.7' }).globalFetch(`${s.origin}/p`, {
            ...viaProxy,
            body: { a: 1.0, nested: { b: [1, 2] } },
            headers: { 'X-Test': 'v' },
        })
        expect(r.ok).toBe(true)
        expect(r.data).toEqual({ ok: true })
        expect(r.headers['x-keep']).toBe('kept')
        expect(r.headers['x-powered-by']).toBe('Express')
        for (const gone of ['content-security-policy', 'content-security-policy-report-only', 'clear-site-data', 'cache-control', 'content-encoding']) {
            expect(r.headers[gone]).toBeUndefined()
        }
        const got = s.requests[0]
        expect(got.method).toBe('POST')
        expect(got.headers['x-forwarded-for']).toBe('203.0.113.7')
        expect(got.headers['x-test']).toBe('v')
        expect(got.headers['content-type']).toBe('application/json')
        expect(got.body.toString()).toBe('{"a":1,"nested":{"b":[1,2]}}')
    })

    it('호출한 쪽이 준 x-forwarded-for 는 그대로 둔다. 값을 모르면 더하지 않는다', async () => {
        const s = await serve((_req, res) => json(res, {}))
        await client({ forwardedFor: '203.0.113.7' }).globalFetch(`${s.origin}/`, { ...viaProxy, body: {}, headers: { 'x-forwarded-for': '1.1.1.1' } })
        await client().globalFetch(`${s.origin}/`, { ...viaProxy, body: {} })
        expect(s.requests[0].headers['x-forwarded-for']).toBe('1.1.1.1')
        expect(s.requests[1].headers['x-forwarded-for']).toBeUndefined()
    })

    it('본문이 없으면 {} 가 나간다', async () => {
        const s = await serve((_req, res) => json(res, {}))
        await client().globalFetch(`${s.origin}/`, { ...viaProxy })
        expect(s.requests[0].method).toBe('POST')
        expect(s.requests[0].body.toString()).toBe('{}')
    })

    it('URLSearchParams 본문은 폼 형식 머리와 함께 나가지만 본문은 {} 이다(원본 서버에 폼을 읽는 처리가 없다)', async () => {
        const s = await serve((_req, res) => json(res, {}))
        const r = await client().globalFetch(`${s.origin}/`, { ...viaProxy, body: new URLSearchParams({ a: '1' }) })
        expect(r.ok).toBe(true)
        expect(s.requests[0].headers['content-type']).toBe('application/x-www-form-urlencoded')
        expect(s.requests[0].body.toString()).toBe('{}')
    })

    it('JSON 객체·배열이 아닌 본문(문자열)은 서버가 400 으로 거절한 것처럼 HTML 안내 글', async () => {
        const s = await serve((_req, res) => json(res, {}))
        const r = await client().globalFetch(`${s.origin}/`, { ...viaProxy, body: 'just a string' })
        expect(r.ok).toBe(false)
        expect(r.status).toBe(400)
        expect(r.data).toBe('Responded HTML. Is your URL, API key, and password correct?')
        expect(s.requests.length).toBe(0)
    })

    it('GET 은 본문 없이 GET 으로 나간다', async () => {
        const s = await serve((_req, res) => json(res, { g: 1 }))
        const r = await client({ forwardedFor: '::1' }).globalFetch(`${s.origin}/g`, { ...viaProxy, method: 'GET' })
        expect(r.data).toEqual({ g: 1 })
        expect(s.requests[0].method).toBe('GET')
        expect(s.requests[0].body.length).toBe(0)
        expect(s.requests[0].headers['x-forwarded-for']).toBe('::1')
    })

    it('JSON 이 아닌 응답은 글 그대로(ok:false), HTML 로 시작하면 안내 글, 머리는 유지', async () => {
        const text = await serve((_req, res) => { res.writeHead(200, { 'x-h': '1' }); res.end('plain words') })
        const r1 = await client().globalFetch(`${text.origin}/`, { ...viaProxy, body: {} })
        expect(r1).toMatchObject({ ok: false, status: 200, data: 'plain words' })
        expect(r1.headers['x-h']).toBe('1')
        const html = await serve((_req, res) => { res.writeHead(502); res.end('<!DOCTYPE html><html></html>') })
        const r2 = await client().globalFetch(`${html.origin}/`, { ...viaProxy, body: {} })
        expect(r2).toMatchObject({ ok: false, status: 502, data: 'Responded HTML. Is your URL, API key, and password correct?' })
    })

    it('GET 에 본문을 주면 프록시 길에서도 같은 오류 글, 400, 바깥 요청 없음', async () => {
        const s = await serve((_req, res) => json(res, { ok: 1 }))
        const r = await client().globalFetch(`${s.origin}/g`, { ...viaProxy, method: 'GET', body: { a: 1 } })
        expect(r).toEqual({ ok: false, data: "TypeError: Failed to execute 'fetch' on 'Window': Request with GET/HEAD method cannot have body.", headers: {}, status: 400 })
        expect(s.requests.length).toBe(0)
    })

    it('rawResponse 는 바이트 그대로', async () => {
        const s = await serve((_req, res) => { res.writeHead(200); res.end(Buffer.from([9, 8, 7])) })
        const { rec, calls } = recorder()
        const r = await client({ fetchLog: rec }).globalFetch(`${s.origin}/`, { ...viaProxy, body: {}, rawResponse: true })
        expect(Array.from(r.data as Uint8Array)).toEqual([9, 8, 7])
        expect(calls.global[0].response).toBe('Uint8Array Response')
        expect(calls.global[0].success).toBe(true)
    })

    it('arg.headers 에 Content-Type 을 채워 넣는다(원본이 arg 를 고친다)', async () => {
        const s = await serve((_req, res) => json(res, {}))
        const arg: GlobalFetchArgs = { ...viaProxy, body: {} }
        await client().globalFetch(`${s.origin}/`, arg)
        expect(arg.headers).toEqual({ 'Content-Type': 'application/json' })
    })

    it('대상에 닿지 못하면 서버의 500 안내 HTML 을 받은 것과 같다', async () => {
        const origin = await unusedOrigin()
        const r = await client().globalFetch(`${origin}/`, { ...viaProxy, body: {} })
        expect(r).toMatchObject({ ok: false, status: 500, data: 'Responded HTML. Is your URL, API key, and password correct?' })
        expect(r.headers['content-type']).toBe('text/html; charset=utf-8')
    })

    it('시간 제한/끊김은 400 과 오류 글', async () => {
        const s = await serve(() => { /* 응답하지 않는다 */ })
        const r = await client().globalFetch(`${s.origin}/`, { ...viaProxy, body: {}, requestTimeoutMs: 50 })
        expect(r).toMatchObject({ ok: false, status: 400, headers: {} })
        expect(r.data).toContain('AbortError')
    })

    it('사설망 경로(local_network)는 알려진 호스트여도 프록시 길', async () => {
        const s = await serve((_req, res) => json(res, {}))
        const r = await client({ forwardedFor: '9.9.9.9' }).globalFetch(`${s.origin}/`, { body: {}, networkRoute: 'local_network', plainFetchForce: true })
        expect(r.ok).toBe(true)
        expect(s.requests[0].headers['x-forwarded-for']).toBe('9.9.9.9')
    })

    it('usePlainFetch 설정이 켜져 있으면 알려지지 않은 호스트도 직접(프록시의 x-forwarded-for 가 없다)', async () => {
        const s = await serve((_req, res) => json(res, {}))
        // 127.0.0.1 은 어느 쪽이든 직접이라, 설정이 읽히는 것만 확인한다
        let reads = 0
        const c = createNodeHttpClient({ getSettings: () => { reads++; return { usePlainFetch: true } }, forwardedFor: '9.9.9.9' })
        await c.globalFetch(`${s.origin}/`, { body: {} })
        expect(reads).toBe(1)
        expect(s.requests[0].headers['x-forwarded-for']).toBeUndefined()
    })
})

describe('fetchNative: 직접 보내는 길(globalApi.svelte.ts:2162-2168)', () => {
    it('POST: 문자열·Uint8Array·ArrayBuffer 본문 그대로, 머리 그대로, Response 를 돌려준다', async () => {
        const s = await serve((req, res) => { res.writeHead(201, { 'x-echo': String(req.headers['x-in']) }); res.end('pong') })
        const c = client()
        const r1 = await c.fetchNative(`${s.origin}/a`, { body: 'héllo', headers: { 'x-in': 'one' } })
        expect(r1.status).toBe(201)
        expect(r1.headers.get('x-echo')).toBe('one')
        expect(await r1.text()).toBe('pong')
        await c.fetchNative(`${s.origin}/b`, { body: new Uint8Array([0, 1, 2, 250]), method: 'PUT' })
        await c.fetchNative(`${s.origin}/c`, { body: new Uint8Array([5, 6]).buffer })
        expect(s.requests[0].method).toBe('POST')
        expect(s.requests[0].body.toString('utf-8')).toBe('héllo')
        expect(s.requests[1].method).toBe('PUT')
        expect(Array.from(s.requests[1].body)).toEqual([0, 1, 2, 250])
        expect(Array.from(s.requests[2].body)).toEqual([5, 6])
        expect(s.requests[0].headers['x-forwarded-for']).toBeUndefined()
    })

    it('GET, DELETE 는 본문을 버린다', async () => {
        const s = await serve((_req, res) => { res.writeHead(200); res.end('x') })
        await client().fetchNative(`${s.origin}/`, { method: 'GET', body: 'ignored' })
        await client().fetchNative(`${s.origin}/`, { method: 'DELETE' })
        expect(s.requests.map((r) => [r.method, r.body.length])).toEqual([['GET', 0], ['DELETE', 0]])
    })

    it('본문 검사: 방법을 정했는데 본문이 없으면 던진다. 방법이 없고 본문도 없으면 Invalid body type', async () => {
        const c = client()
        await expect(c.fetchNative('http://127.0.0.1:1/', { method: 'POST' })).rejects.toThrow('Body is required for POST and PUT requests')
        await expect(c.fetchNative('http://127.0.0.1:1/', { method: 'PUT' })).rejects.toThrow('Body is required for POST and PUT requests')
        await expect(c.fetchNative('http://127.0.0.1:1/', {})).rejects.toThrow('Invalid body type')
        await expect(c.fetchNative('http://127.0.0.1:1/', { body: 5 as any })).rejects.toThrow('Invalid body type')
    })

    it('연결 실패는 던진다', async () => {
        const origin = await unusedOrigin()
        await expect(client().fetchNative(`${origin}/`, { body: '{}' })).rejects.toThrow()
    })

    it('문자열 본문은 interceptor 가 있을 때만 가로챈다(바이트 본문은 건드리지 않는다)', async () => {
        const s = await serve((_req, res) => { res.writeHead(200); res.end('x') })
        const c = client({ bodyInterceptors: () => [{ id: 'i', callback: async (b: string, t: string) => `${b}+${t}` }] })
        await c.fetchNative(`${s.origin}/`, { body: 'b', interceptor: 'kind' })
        await c.fetchNative(`${s.origin}/`, { body: 'b' })
        await c.fetchNative(`${s.origin}/`, { body: new TextEncoder().encode('raw'), interceptor: 'kind' })
        expect(s.requests.map((r) => r.body.toString())).toEqual(['b+kind', 'b', 'raw'])
    })

    it('요청 기록: logFetch 가 거짓이 아니면 본문·머리·주소를 남기고, 스트림 완료 뒤 실제 응답 본문을 기록한다', async () => {
        const s = await serve((_req, res) => { res.writeHead(200); res.end('data: hello\n\n') })
        const { rec, calls } = recorder()
        const c = client({ fetchLog: rec })
        const res = await c.fetchNative(`${s.origin}/`, { body: '{"k":1}', headers: { h: '1' }, chatId: 'z' })
        expect(await res.text()).toBe('data: hello\n\n')
        await c.fetchNative(`${s.origin}/`, { body: '{}', logFetch: false })
        expect(calls.added).toEqual([{ body: '{"k":1}', headers: { h: '1' }, response: 'Streamed Fetch', success: true, url: `${s.origin}/`, resType: 'stream', chatId: 'z' }])
        expect(calls.responses).toEqual([{ index: 0, response: 'data: hello\n\n' }])
    })

    it('요청 기록: 사설망 proxyFetch 스트림 응답도 Streamed Fetch 대신 실제 수신 본문을 기록한다', async () => {
        const s = await serve((_req, res) => { res.writeHead(200, { 'content-type': 'text/event-stream' }); res.end('event: message\ndata: {"ok":true}\n\n') })
        const { rec, calls } = recorder()
        const c = client({ fetchLog: rec })
        const res = await c.fetchNative(`${s.origin}/v1/messages`, { networkRoute: 'local_network', body: '{"k":1}', chatId: 'p1' })
        expect(await res.text()).toBe('event: message\ndata: {"ok":true}\n\n')
        expect(calls.responses).toEqual([{ index: 0, response: 'event: message\ndata: {"ok":true}\n\n' }])
    })

    it('요청 기록: 그림·소리·바이트 응답은 본문을 기록하지 않고 바이트는 그대로 준다', async () => {
        const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0xff, 0x00, 0xfe])
        for (const type of ['image/png', 'audio/mpeg', 'application/octet-stream']) {
            const s = await serve((_req, res) => { res.writeHead(200, { 'content-type': type }); res.end(png) })
            const { rec, calls } = recorder()
            const res = await client({ fetchLog: rec }).fetchNative(`${s.origin}/`, { body: '{}' })
            expect(Array.from(new Uint8Array(await res.arrayBuffer()))).toEqual(Array.from(png))
            expect(calls.added).toHaveLength(1)
            expect(calls.responses).toEqual([])
        }
    })

    it('요청 기록: JSON 계열과 Content-Type 이 없는 응답은 기록한다', async () => {
        for (const type of ['application/json; charset=utf-8', 'application/vnd.api+json', undefined]) {
            const s = await serve((_req, res) => { res.writeHead(200, type ? { 'content-type': type } : {}); res.end('{"a":1}') })
            const { rec, calls } = recorder()
            const res = await client({ fetchLog: rec }).fetchNative(`${s.origin}/`, { body: '{}' })
            expect(await res.text()).toBe('{"a":1}')
            expect(calls.responses).toEqual([{ index: 0, response: '{"a":1}' }])
        }
    })

    it('요청 기록: 소비자가 읽다가 cancel 하면 그때까지 읽은 글만 기록하고 바깥 연결도 끊는다', async () => {
        let closed!: () => void
        const upstreamClosed = new Promise<void>((resolve) => { closed = resolve })
        const s = await serve((_req, res) => {
            res.on('close', closed)
            res.writeHead(200, { 'content-type': 'text/event-stream' })
            res.write('data: first\n\n')
            // 끝내지 않는다: 소비자가 끊어야 닫힌다
        })
        const { rec, calls } = recorder()
        const res = await client({ fetchLog: rec }).fetchNative(`${s.origin}/`, { body: '{}' })
        const reader = res.body!.getReader()
        const first = await reader.read()
        expect(new TextDecoder().decode(first.value)).toBe('data: first\n\n')
        expect(calls.responses).toEqual([])
        await reader.cancel()
        expect(calls.responses).toEqual([{ index: 0, response: 'data: first\n\n' }])
        await upstreamClosed
    })

    it('요청 기록: 상한(512KB 글자)을 넘는 응답은 잘라 기록하고 잘림 표시를 붙인다. 소비자는 전부 받는다', async () => {
        const limit = 512 * 1024
        const body = 'a'.repeat(limit + 1000)
        const s = await serve((_req, res) => { res.writeHead(200, { 'content-type': 'text/plain' }); res.end(body) })
        const { rec, calls } = recorder()
        const res = await client({ fetchLog: rec }).fetchNative(`${s.origin}/`, { body: '{}' })
        expect((await res.text()).length).toBe(limit + 1000)
        expect(calls.responses).toHaveLength(1)
        expect(calls.responses[0].response).toBe(`${'a'.repeat(limit)}\n[truncated]`)
    })

    it('requestTimeoutMs 는 머리가 올 때까지만 지킨다', async () => {
        const s = await serve(() => { /* 응답하지 않는다 */ })
        await expect(client().fetchNative(`${s.origin}/`, { body: '{}', requestTimeoutMs: 50 })).rejects.toThrow()
    })
})

describe('fetchNative: 사설망 경로, 서버의 /proxy2 를 거치던 길(server.cjs:770-916)', () => {
    const local = { networkRoute: 'local_network' } as const

    it('POST: 본문을 JSON 으로 다시 쓰고 x-forwarded-for 를 더하며 응답 머리를 걸러 낸다', async () => {
        const s = await serve((_req, res) => { res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', 'x-keep': 'k' }); res.end('data: 1\n\n') })
        const r = await client({ forwardedFor: '10.9.9.9' }).fetchNative(`${s.origin}/v1/chat`, { ...local, body: '{ "m" : [1, 2] }', headers: { 'x-in': 'z' } })
        expect(r.status).toBe(200)
        expect(r.headers.get('x-keep')).toBe('k')
        expect(r.headers.get('cache-control')).toBeNull()
        expect(await r.text()).toBe('data: 1\n\n')
        const got = s.requests[0]
        expect(got.body.toString()).toBe('{"m":[1,2]}')
        expect(got.headers['x-forwarded-for']).toBe('10.9.9.9')
        expect(got.headers['x-in']).toBe('z')
    })

    it('GET 은 GET, PUT·DELETE 는 서버에 그 경로가 없어 404 안내 HTML', async () => {
        const s = await serve((_req, res) => { res.writeHead(200); res.end('ok') })
        const c = client()
        const g = await c.fetchNative(`${s.origin}/`, { ...local, method: 'GET' })
        expect(await g.text()).toBe('ok')
        expect(s.requests[0].method).toBe('GET')
        const put = await c.fetchNative(`${s.origin}/`, { ...local, method: 'PUT', body: '{}' })
        expect(put.status).toBe(404)
        expect(await put.text()).toContain('Cannot PUT /proxy2')
        const del = await c.fetchNative(`${s.origin}/`, { ...local, method: 'DELETE' })
        expect(del.status).toBe(404)
        expect(s.requests.length).toBe(1)
    })

    it('JSON 이 아닌 본문은 서버가 400 으로 거절한 것과 같다', async () => {
        const s = await serve((_req, res) => { res.writeHead(200); res.end('ok') })
        const r = await client().fetchNative(`${s.origin}/`, { ...local, body: 'not json' })
        expect(r.status).toBe(400)
        expect((await r.text()).startsWith('<!DOCTYPE html>')).toBe(true)
        expect(s.requests.length).toBe(0)
    })

    it('대상에 닿지 못하면 500 안내 HTML', async () => {
        const origin = await unusedOrigin()
        const r = await client().fetchNative(`${origin}/`, { ...local, body: '{}' })
        expect(r.status).toBe(500)
        expect((await r.text()).startsWith('<!DOCTYPE html>')).toBe(true)
    })
})

describe('fetchNative: 사설망 스트리밍 작업(openai_streaming, server.cjs:359-565, 1088-1135)', () => {
    const job = { networkRoute: 'local_network', interceptor: 'openai_streaming' } as const

    it('본문은 바이트 그대로, host·content-length 는 서버가 정하고, 걸러야 할 머리는 지운다', async () => {
        const s = await serve((_req, res) => {
            res.writeHead(200, { 'content-type': 'text/event-stream', 'content-security-policy': 'x', 'clear-site-data': '"x"', 'x-keep': 'k' })
            res.write('data: a\n\n')
            setTimeout(() => { res.write('data: b\n\n'); res.end() }, 20)
        })
        const body = '{ "stream" :  true }'
        const r = await client({ forwardedFor: '10.1.1.1' }).fetchNative(`${s.origin}/v1/chat/completions`, {
            ...job,
            body,
            headers: { Authorization: 'Bearer k', 'risu-auth': 'secret', 'risu-timeout-ms': '1', 'content-length': '999', connection: 'close' },
        })
        expect(r.status).toBe(200)
        expect(r.headers.get('x-keep')).toBe('k')
        expect(r.headers.get('content-security-policy')).toBeNull()
        expect(r.headers.get('clear-site-data')).toBeNull()
        expect(await r.text()).toBe('data: a\n\ndata: b\n\n')
        const got = s.requests[0]
        expect(got.method).toBe('POST')
        expect(got.body.toString()).toBe(body)
        expect(got.headers.host).toBe(s.origin.replace('http://', ''))
        expect(got.headers['content-length']).toBe(String(Buffer.byteLength(body)))
        expect(got.headers['x-forwarded-for']).toBe('10.1.1.1')
        expect(got.headers.authorization).toBe('Bearer k')
        expect(got.headers['risu-auth']).toBeUndefined()
        expect(got.headers['risu-timeout-ms']).toBeUndefined()
    })

    it('대상이 오류 상태로 답하면 그 상태와 본문을 그대로 넘긴다', async () => {
        const s = await serve((_req, res) => { res.writeHead(429, { 'content-type': 'application/json' }); res.end('{"error":"slow"}') })
        const r = await client().fetchNative(`${s.origin}/`, { ...job, body: '{}' })
        expect(r.status).toBe(429)
        expect(await r.text()).toBe('{"error":"slow"}')
    })

    it('대상에 닿지 못하면 504 와 시간 초과 안내 글', async () => {
        const origin = await unusedOrigin()
        const r = await client().fetchNative(`${origin}/`, { ...job, body: '{}' })
        expect(r.status).toBe(504)
        expect(r.headers.get('content-type')).toBe('text/plain; charset=utf-8')
        expect(await r.text()).toBe('Cloudflare/origin timeout (504). The origin server did not start sending response in time.')
    })

    it('머리가 오기 전에 신호가 끊기면 499 와 Aborted', async () => {
        const s = await serve(() => { /* 응답하지 않는다 */ })
        const ac = new AbortController()
        const p = client().fetchNative(`${s.origin}/`, { ...job, body: '{}', signal: ac.signal })
        setTimeout(() => ac.abort(), 30)
        const r = await p
        expect(r.status).toBe(499)
        expect(await r.text()).toBe('Aborted')
    })

    it('미리 끊긴 신호는 signal.reason 으로 reject 하고 /proxy2 로 물러나 경고를 남기며 요청은 나가지 않는다(globalApi.svelte.ts:1696-1711, 2130-2155)', async () => {
        const s = await serve((_req, res) => { res.writeHead(200); res.end('x') })
        const ac = new AbortController()
        ac.abort()
        const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
        await expect(client({ logger }).fetchNative(`${s.origin}/`, { ...job, body: '{}', signal: ac.signal })).rejects.toBe(ac.signal.reason)
        expect(s.requests.length).toBe(0)
        expect(logger.warn).toHaveBeenCalledTimes(1)
        expect(logger.warn.mock.calls[0][0]).toBe('[ProxyJobWS] fallback to /proxy2 due to error:')
    })

    it('미리 끊긴 신호에 requestTimeoutMs 가 있으면 브라우저 기본 이유(AbortError)로 reject 한다', async () => {
        const s = await serve((_req, res) => { res.writeHead(200); res.end('x') })
        const ac = new AbortController()
        ac.abort()
        const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
        let caught: unknown
        try {
            await client({ logger }).fetchNative(`${s.origin}/`, { ...job, body: '{}', signal: ac.signal, requestTimeoutMs: 5000 })
        }
        catch (e) {
            caught = e
        }
        expect(String(caught)).toBe('AbortError: signal is aborted without reason')
        expect((caught as { name: string }).name).toBe('AbortError')
        expect(s.requests.length).toBe(0)
        expect(logger.warn).toHaveBeenCalledTimes(1)
        expect(logger.warn.mock.calls[0][0]).toBe('[ProxyJobWS] fallback to /proxy2 due to error:')
    })

    it('머리를 받은 뒤의 마감은 오류 글 없이 정상으로 끝난다(server.cjs:390-391, 542-554, 1608-1609)', async () => {
        const events: string[] = []
        let closed!: () => void
        const serverClosed = new Promise<void>((resolve) => { closed = resolve })
        let finishedAtClose: boolean | null = null
        const s = await serve((_req, res) => {
            res.on('close', () => { events.push('close'); finishedAtClose = res.writableFinished; closed() })
            res.writeHead(200, { 'content-type': 'text/event-stream' })
            res.write('a')
            setTimeout(() => { if (!res.destroyed) res.write('b') }, 600)
            setTimeout(() => { if (!res.destroyed) { res.write('c'); events.push('wrote c') } }, 1300)
            setTimeout(() => { if (!res.destroyed) { events.push('end'); res.end() } }, 1400)
        })
        const r = await client().fetchNative(`${s.origin}/`, { ...job, body: '{}', requestTimeoutMs: 1000 })
        expect(r.status).toBe(200)
        expect(await r.text()).toBe('ab')
        await serverClosed
        expect(events).toEqual(['wrote c', 'close'])
        expect(finishedAtClose).toBe(false)
    }, 10000)

    it('본문 취소는 바깥 요청을 끊지 않는다. 바깥 서버는 끝까지 정상으로 쓴다(globalApi.svelte.ts:1743-1749, server.cjs:1554-1564)', async () => {
        const events: string[] = []
        let closed!: () => void
        const serverClosed = new Promise<void>((resolve) => { closed = resolve })
        let finishedAtClose: boolean | null = null
        const s = await serve((_req, res) => {
            res.on('finish', () => events.push('finish'))
            res.on('close', () => { finishedAtClose = res.writableFinished; closed() })
            res.writeHead(200, { 'content-type': 'text/event-stream' })
            res.write('a')
            setTimeout(() => { events.push('wrote b'); res.write('b'); res.end() }, 200)
        })
        const r = await client().fetchNative(`${s.origin}/`, { ...job, body: '{}' })
        const reader = r.body!.getReader()
        const first = await reader.read()
        expect(new TextDecoder().decode(first.value)).toBe('a')
        await reader.cancel()
        await serverClosed
        expect(events).toEqual(['wrote b', 'finish'])
        expect(finishedAtClose).toBe(true)
    }, 10000)

    it('요청 기록: 응답 조각이 끝나면 전체 글을 기록에 남긴다', async () => {
        const s = await serve((_req, res) => { res.writeHead(200); res.end('stream body') })
        const { rec, calls } = recorder()
        const r = await client({ fetchLog: rec }).fetchNative(`${s.origin}/`, { ...job, body: '{}' })
        expect(await r.text()).toBe('stream body')
        await new Promise((resolve) => setTimeout(resolve, 20))
        expect(calls.responses).toEqual([{ index: 0, response: 'stream body' }])
    })

    it('서버 기준 사설망이 아닌 주소는 작업을 거절해 /proxy2 길로 물러난다(본문이 JSON 으로 다시 쓰인다)', async () => {
        // 단일 이름 호스트는 브라우저 쪽 판정으로는 사설망이지만 서버 쪽 판정으로는 아니다. 이름 풀이가 필요해 여기서는 주소 판정만 확인한다.
        const { canUseLocalStreamJob } = await import('./localStreamJob')
        expect(canUseLocalStreamJob('http://litellm:4000/v1', new Uint8Array([1]))).toBe(false)
        expect(canUseLocalStreamJob('http://127.0.0.1:4000/v1', new Uint8Array([1]))).toBe(true)
        expect(canUseLocalStreamJob('http://127.0.0.1:4000/v1', undefined)).toBe(false)
        expect(canUseLocalStreamJob('http://127.0.0.1:4000/v1', new Uint8Array(6 * 1024 * 1024 + 1))).toBe(false)
        expect(canUseLocalStreamJob('http://127.0.0.1:4000/v1', new Uint8Array(6 * 1024 * 1024))).toBe(true)
    })
})
