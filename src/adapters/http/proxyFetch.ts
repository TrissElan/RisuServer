// 원본 Node 서버의 /proxy2 가 하던 일(reference/server/node/server.cjs:770-916)을 서버 안에서 그대로 한다.
// 원본은 브라우저가 /proxy2 로 보내면 서버가 대상에 대신 보내고 응답을 돌려주었다. 이 서버판은 같은 요청을 바로 대상에 보내고,
// 브라우저가 받던 것과 같은 모양의 Response 를 만든다(응답 머리 걸러 내기, 오류를 HTML 로 돌려주기 포함).
import { expressErrorResponse, expressJsonRoundTrip, filterProxyResponseHeaders } from './serverProxyRules'

export interface ProxyRequest {
    // 대상 주소(원본의 risu-url 머리)
    url: string
    method: 'GET' | 'POST' | 'PUT' | 'DELETE'
    // 대상에 보낼 머리(원본의 risu-header 머리). x-forwarded-for 가 없으면 forwardedFor 로 채운다.
    headers: Record<string, string>
    // 브라우저가 프록시에 보낸 본문 글. 본문이 없으면 undefined.
    bodyText?: string
    // 본문이 application/x-www-form-urlencoded 로 가던 경우(서버에 그 형식을 읽는 처리가 없어 본문이 {} 가 된다)
    bodyIsUrlEncodedForm?: boolean
    // 브라우저를 향한 첫 요청이 이 신호로 끊기던 자리. 끊기면 fetch 의 오류를 그대로 던진다.
    signal?: AbortSignal
    // 원본 서버가 req.ip 로 넣던 x-forwarded-for 값. 모르면 넣지 않는다.
    forwardedFor?: string
}

// 원본: reference/server/node/server.cjs:770-849 (POST), 851-916 (GET), 1081-1087 (경로 등록: GET·POST 만 있다)
export async function proxyFetch(req: ProxyRequest): Promise<Response> {
    // 브라우저의 fetch('/proxy2') 는 신호가 이미 끊겨 있으면 서버에 닿기 전에 signal.reason 으로 reject 한다.
    if (req.signal?.aborted) {
        throw req.signal.reason
    }
    if (req.method !== 'GET' && req.method !== 'POST') {
        // 원본 서버는 /proxy2 에 GET, POST 만 등록한다. 나머지 메서드는 Express 의 404 이다.
        return expressErrorResponse(404, `Cannot ${req.method} /proxy2`)
    }

    const header: Record<string, string> = { ...req.headers }
    if (!header['x-forwarded-for'] && req.forwardedFor !== undefined) {
        header['x-forwarded-for'] = req.forwardedFor
    }

    let body: string | undefined
    if (req.method === 'POST') {
        const rewritten = req.bodyIsUrlEncodedForm ? '{}' : expressJsonRoundTrip(req.bodyText)
        if (rewritten === null) {
            return expressErrorResponse(400, 'SyntaxError: Unexpected token in JSON')
        }
        body = rewritten
    }

    let upstream: Response
    try {
        upstream = await fetch(req.url, {
            method: req.method,
            headers: header,
            body,
            signal: req.signal,
        })
    }
    catch (err) {
        if (req.signal?.aborted) {
            throw err
        }
        return expressErrorResponse(500, `${err}`)
    }

    const head = filterProxyResponseHeaders(upstream.headers)
    head.set('x-powered-by', 'Express')
    return new Response(upstream.body, {
        status: upstream.status,
        headers: head,
    })
}
