// 원본의 사설망 스트리밍 작업(reference/server/node/server.cjs:359-565, 1088-1135 의 /proxy-stream-jobs 와
// reference/src/ts/globalApi.svelte.ts:1681-1861 의 fetchViaProxyJobWs)을 서버 안에서 그대로 한다.
// 원본은 브라우저가 작업을 만들고 웹소켓으로 조각을 받았다. 이 서버판은 같은 요청을 사설망 대상에 바로 보내고
// 브라우저가 받던 것과 같은 Response 를 만든다(머리 걸러 내기, 오류 문구, 시간 제한 포함).
import http from 'node:http'
import https from 'node:https'
import {
    PROXY_STREAM_MAX_BODY_BASE64_BYTES,
    formatProxyStreamErrorMessage,
    normalizeForwardHeaders,
    normalizeProxyResponseHeaders,
    normalizeProxyStreamTimeoutMs,
    sanitizeTargetUrl,
} from './serverProxyRules'

export interface LocalStreamJobRequest {
    body: Uint8Array
    headers?: { [key: string]: string }
    method: 'POST' | 'GET' | 'PUT' | 'DELETE'
    signal?: AbortSignal
    requestTimeoutMs?: number
    // 원본 서버가 req.ip 로 넣던 x-forwarded-for 값. 모르면 넣지 않는다.
    forwardedFor?: string
    // 응답 본문 스트림을 한 번 거치게 하는 자리(요청 기록에 응답을 남기는 용도. 원본 pipeFetchLog)
    pipeBody?: (readable: ReadableStream<Uint8Array>) => ReadableStream<Uint8Array>
}

// 원본이 작업 만들기(POST /proxy-stream-jobs)를 거절하던 조건의 반대: 대상이 서버 기준 사설망이고 본문이 8MiB(base64 길이) 이하.
// 거절되면 원본은 /proxy2 로 물러났다(globalApi.svelte.ts:2130-2132). 본문이 없으면(GET) 원본은 Buffer.from(undefined) 이 던져 역시 물러난다.
// 원본: reference/src/ts/globalApi.svelte.ts:2113-2133, reference/server/node/server.cjs:1093-1111
export function canUseLocalStreamJob(url: string, body: Uint8Array | undefined): boolean {
    if (body === undefined) {
        return false
    }
    if (sanitizeTargetUrl(url) === null) {
        return false
    }
    return Math.ceil(body.length / 3) * 4 <= PROXY_STREAM_MAX_BODY_BASE64_BYTES
}

class JobAbortError extends Error {
    constructor() {
        super('Proxy stream job aborted')
        this.name = 'AbortError'
    }
}

// 원본: reference/src/ts/globalApi.svelte.ts:1681-1861, reference/server/node/server.cjs:359-565
export function fetchViaLocalStreamJob(url: string, arg: LocalStreamJobRequest): Promise<Response> {
    const targetUrl = sanitizeTargetUrl(url)
    if (targetUrl === null) {
        return Promise.reject(new Error('Proxy stream job creation failed: 400 Invalid target URL'))
    }
    // 원본 fetchViaProxyJobWs 는 맨 먼저 fetch('/proxy-stream-jobs', {signal}) 를 부르므로 신호가 이미 끊겨 있으면
    // 브라우저 fetch 가 signal.reason 으로 reject 한다. 요청은 나가지 않는다(1696-1711).
    if (arg.signal?.aborted) {
        return Promise.reject(arg.signal.reason)
    }
    const timeoutMs = normalizeProxyStreamTimeoutMs(Number(arg.requestTimeoutMs))
    const encoder = new TextEncoder()

    return new Promise<Response>((resolve) => {
        let streamController: ReadableStreamDefaultController<Uint8Array> | null = null
        let headersReady = false
        let settled = false
        let upstreamRequest: http.ClientRequest | null = null
        let jobAbort: JobAbortError | null = null
        let deadlinePassed = false

        const readable = new ReadableStream<Uint8Array>({
            start(controller) {
                streamController = controller
            },
            // 원본 브라우저 쪽 cancel 은 ws.close() 만 한다(globalApi.svelte.ts:1743-1749). 서버 작업은 바깥 응답을 끝까지 읽는다
            // (server.cjs:1554-1564). 그래서 더 넣지 않게만 하고 바깥 요청은 그대로 둔다. 마감 타이머도 남는다.
            cancel() {
                settled = true
            },
        })
        const body = arg.pipeBody ? arg.pipeBody(readable) : readable

        // 머리 전 마감은 요청을 부수고 504(원본 server.cjs:557). 머리를 받은 뒤에는 abort 감시가 떨어져 있어(390-391)
        // 마감은 job.abortController.abort()(1608-1609)로만 오고, 본문 읽기 고리(542-552)가 다음 조각을 버리고 끝낸다.
        const deadline = setTimeout(() => {
            if (!headersReady) {
                jobAbort = new JobAbortError()
                upstreamRequest?.destroy(jobAbort)
                return
            }
            deadlinePassed = true
        }, timeoutMs)

        const sendHeaders = (status: number, headers: HeadersInit) => {
            if (headersReady) {
                return
            }
            headersReady = true
            arg.signal?.removeEventListener('abort', onClientAbort)
            resolve(new Response(body, { status, headers: new Headers(headers) }))
        }

        const closeAndEnd = () => {
            if (settled) {
                return
            }
            settled = true
            clearTimeout(deadline)
            try {
                streamController?.close()
            }
            catch {
                // no-op
            }
        }

        // 원본 'error' 사건: 상태 504, 글은 formatProxyStreamErrorMessage 가 만든다.
        const failJob = (message: string) => {
            const text = formatProxyStreamErrorMessage(504, message)
            sendHeaders(504, { 'content-type': 'text/plain; charset=utf-8' })
            if (!settled) {
                streamController?.enqueue(encoder.encode(text))
                closeAndEnd()
            }
        }

        // 원본 abortHandler: 머리가 오기 전에 브라우저 쪽 신호가 끊기면 499 와 'Aborted' 를 돌려주고 작업을 지운다.
        function onClientAbort() {
            sendHeaders(499, { 'content-type': 'text/plain; charset=utf-8' })
            if (!settled) {
                streamController?.enqueue(encoder.encode('Aborted'))
            }
            const request = upstreamRequest
            closeAndEnd()
            request?.destroy(new JobAbortError())
        }

        arg.signal?.addEventListener('abort', onClientAbort, { once: true })

        const headers = normalizeForwardHeaders(arg.headers)
        if (!headers['x-forwarded-for'] && arg.forwardedFor !== undefined) {
            headers['x-forwarded-for'] = arg.forwardedFor
        }
        const bodyBuffer = arg.body.length > 0 ? Buffer.from(arg.body) : undefined

        const parsedUrl = new URL(targetUrl)
        const client = parsedUrl.protocol === 'https:' ? https : http
        const requestHeaders = normalizeForwardHeaders(headers)
        if (!requestHeaders['host']) {
            requestHeaders['host'] = parsedUrl.host
        }
        if (bodyBuffer && !requestHeaders['content-length']) {
            requestHeaders['content-length'] = String(bodyBuffer.length)
        }

        const request = client.request(parsedUrl, { method: arg.method, headers: requestHeaders }, (res) => {
            const filtered: Record<string, string> = {}
            for (const [key, value] of Object.entries(normalizeProxyResponseHeaders(res.headers))) {
                if (key === 'content-security-policy' || key === 'content-security-policy-report-only' || key === 'clear-site-data') {
                    continue
                }
                filtered[key] = value
            }
            sendHeaders(res.statusCode || 502, filtered)

            res.on('data', (value: Buffer) => {
                if (deadlinePassed) {
                    closeAndEnd()
                    res.destroy()
                    return
                }
                if (settled) {
                    return
                }
                if (value && value.length > 0) {
                    streamController?.enqueue(new Uint8Array(value))
                }
            })
            res.on('end', () => {
                clearTimeout(deadline)
                closeAndEnd()
            })
            res.on('error', (error) => {
                clearTimeout(deadline)
                failJob(jobAbort ? jobAbort.message : `${error}`)
            })
            res.on('close', () => {
                clearTimeout(deadline)
                if (!res.complete && !settled) {
                    failJob(jobAbort ? jobAbort.message : 'Upstream connection closed')
                }
            })
        })
        upstreamRequest = request

        request.on('error', (error) => {
            clearTimeout(deadline)
            if (settled) {
                return
            }
            failJob(jobAbort ? jobAbort.message : `${error}`)
        })

        request.setTimeout(timeoutMs, () => {
            request.destroy(new Error(`Upstream request timed out after ${timeoutMs}ms`))
        })

        if (bodyBuffer && arg.method !== 'GET') {
            request.write(bodyBuffer)
        }
        request.end()
    })
}
