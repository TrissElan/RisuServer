// HttpClient 의 Node 구현. 원본의 Node 서버판 동작(isNodeServer 참, isTauri 거짓)을 서버 안에서 한다.
// 원본은 브라우저가 서버의 /proxy2 로 보내면 서버가 바깥으로 대신 보냈다. 여기서는 서버가 직접 바깥으로 보내되,
// 바깥 서버가 받는 요청(주소, 메서드, 머리, 본문)과 호출한 쪽이 받는 결과는 그 프록시를 거친 것과 같게 만든다.
import type {
    BodyInterceptor,
    FetchLogRecorder,
    FetchNativeArgs,
    GlobalFetchArgs,
    GlobalFetchResult,
    HttpClient,
    HttpClientHooks,
} from '../../ports/http'
import type { Logger } from '../../ports/logger'
import { parseUrlLikeBrowser, toBrowserFetchError } from './browserFetchErrors'
import { canUseLocalStreamJob, fetchViaLocalStreamJob } from './localStreamJob'
import { proxyFetch } from './proxyFetch'
import { type HttpRouteSettings, selectFetchNativeRoute, selectGlobalFetchRoute } from './routeSelection'
import { buildTimeoutSignal } from './timeoutSignal'

export interface NodeHttpClientOptions extends HttpClientHooks {
    // 원본이 getDatabase() 로 읽던 설정. 요청할 때마다 부른다.
    getSettings: () => HttpRouteSettings
    // 원본 서버가 프록시 요청에 넣던 x-forwarded-for 값(req.ip). 브라우저의 주소를 아는 쪽(web)이 넘긴다. 모르면 넣지 않는다.
    forwardedFor?: string
    // 원본이 console 로 남기던 오류·경고
    logger?: Logger
}

// Chromium 이 GET/HEAD 에 본문을 주면 던지는 오류의 문구. 원본 Node 서버판에서 이 fetch 는 브라우저가 했다.
const BROWSER_GET_BODY_ERROR = "Failed to execute 'fetch' on 'Window': Request with GET/HEAD method cannot have body."

// 원본: reference/src/ts/globalApi.svelte.ts:1669-1679 (pipeFetchLog)
function pipeFetchLog(recorder: FetchLogRecorder, fetchLogIndex: number, readable: ReadableStream<Uint8Array>): ReadableStream<Uint8Array> {
    const splited = readable.tee()
    void (async () => {
        const text = await (new Response(splited[0])).text()
        recorder.setFetchLogResponse(fetchLogIndex, text)
    })().catch(() => { /* 기록 실패는 요청에 영향을 주지 않는다 */ })
    return splited[1]
}

// 원본의 Object.fromEntries(response.headers)
function headersToObject(headers: Headers): { [key: string]: string } {
    const result: { [key: string]: string } = {}
    headers.forEach((value, key) => {
        result[key] = value
    })
    return result
}

// 프록시를 거칠 때 머리는 JSON 글(risu-header)로 오가며 문자열이 아닌 값은 사라진다.
function throughJsonHeaders(headers: { [key: string]: string }): Record<string, string> {
    return JSON.parse(JSON.stringify(headers))
}

// 원본: reference/src/ts/globalApi.svelte.ts:838-897, 2175-2183 외 (globalFetch, fetchNative 의 Node 서버판)
export function createNodeHttpClient(options: NodeHttpClientOptions): HttpClient {
    const { getSettings, forwardedFor, logger, fetchLog } = options
    const interceptors = (): readonly BodyInterceptor[] => options.bodyInterceptors?.() ?? []

    // 원본: reference/src/ts/globalApi.svelte.ts:945-956
    async function fetchWithPlainFetch(url: string, arg: GlobalFetchArgs): Promise<GlobalFetchResult> {
        try {
            // 원본은 fetch(new URL(url), ...) 이므로 주소 해석이 먼저고, GET 에 본문을 주는 오류는 그 다음 fetch 가 던진다.
            const target = parseUrlLikeBrowser(url);
            const plainMethod = arg.method ?? "POST";
            if (plainMethod === 'GET' && JSON.stringify(arg.body) !== undefined) {
                return { ok: false, data: `TypeError: ${BROWSER_GET_BODY_ERROR}`, headers: {}, status: 400 };
            }
            const headers = { 'Content-Type': 'application/json', ...arg.headers };
            const response = await fetch(target, { body: JSON.stringify(arg.body), headers, method: arg.method ?? "POST", signal: arg.abortSignal });
            const data = arg.rawResponse ? new Uint8Array(await response.arrayBuffer()) : await response.json();
            const ok = response.ok && response.status >= 200 && response.status < 300;
            fetchLog?.addFetchLogInGlobalFetch(data, ok, url, arg, response.status);
            return { ok, data, headers: headersToObject(response.headers), status: response.status };
        } catch (error) {
            // 연결 실패의 글은 브라우저(Chromium)의 것으로 낸다.
            return { ok: false, data: `${toBrowserFetchError(error)}`, headers: {}, status: 400 };
        }
    }

    // 원본: reference/src/ts/globalApi.svelte.ts:1005-1045 (서버의 /proxy2 를 거치던 길)
    async function fetchWithProxy(url: string, arg: GlobalFetchArgs): Promise<GlobalFetchResult> {
        try {
            arg.headers ??= {};
            arg.headers["Content-Type"] ??= arg.body instanceof URLSearchParams ? "application/x-www-form-urlencoded" : "application/json";
            const isForm = arg.body instanceof URLSearchParams
            const method = arg.method ?? "POST"
            const bodyText: string | undefined = isForm ? arg.body.toString() : JSON.stringify(arg.body);
            if (method === 'GET' && bodyText !== undefined) {
                // 브라우저의 fetch 가 던지던 것
                throw new TypeError(BROWSER_GET_BODY_ERROR)
            }

            const response = await proxyFetch({
                url,
                method,
                headers: throughJsonHeaders(arg.headers),
                bodyText,
                bodyIsUrlEncodedForm: isForm,
                signal: arg.abortSignal,
                forwardedFor,
            });
            const isSuccess = response.ok && response.status >= 200 && response.status < 300;

            if (arg.rawResponse) {
                const data = new Uint8Array(await response.arrayBuffer());
                fetchLog?.addFetchLogInGlobalFetch("Uint8Array Response", isSuccess, url, arg, response.status);
                return { ok: isSuccess, data, headers: headersToObject(response.headers), status: response.status };
            }

            const text = await response.text();
            try {
                const data = JSON.parse(text);
                fetchLog?.addFetchLogInGlobalFetch(data, isSuccess, url, arg, response.status);
                return { ok: isSuccess, data, headers: headersToObject(response.headers), status: response.status };
            } catch (error) {
                const errorMsg = text.startsWith('<!DOCTYPE') ? "Responded HTML. Is your URL, API key, and password correct?" : text;
                fetchLog?.addFetchLogInGlobalFetch(text, false, url, arg, response.status);
                return { ok: false, data: errorMsg, headers: headersToObject(response.headers), status: response.status };
            }
        } catch (error) {
            return { ok: false, data: `${error}`, headers: {}, status: 400 };
        }
    }

    return {
        async globalFetch(url: string, arg: GlobalFetchArgs = {}): Promise<GlobalFetchResult> {
            try {
                if (arg.abortSignal?.aborted) { return { ok: false, data: 'aborted', headers: {}, status: 400 }; }

                const route = selectGlobalFetchRoute(url, arg, getSettings())

                if (arg.interceptor) {
                    for (const interceptor of interceptors()) {
                        try {
                            arg.body = await interceptor.callback(arg.body, arg.interceptor) || arg.body
                        }
                        catch (e) {
                            logger?.error(e)
                        }
                    }
                }

                const timeoutSignal = buildTimeoutSignal(arg.abortSignal, arg.requestTimeoutMs)
                const requestArg = timeoutSignal.signal === arg.abortSignal
                    ? arg
                    : { ...arg, abortSignal: timeoutSignal.signal }

                try {
                    if (route === 'plain') {
                        return await fetchWithPlainFetch(url, requestArg);
                    }
                    return await fetchWithProxy(url, requestArg);
                } finally {
                    timeoutSignal.cleanup();
                }

            } catch (error) {
                logger?.error(error);
                return { ok: false, data: `${error}`, headers: {}, status: 400 };
            }
        },

        async fetchNative(url: string, arg: FetchNativeArgs): Promise<Response> {
            const useInterceptor = !!arg.interceptor
            if (arg.body === undefined && (arg.method === 'POST' || arg.method === 'PUT')) {
                throw new Error('Body is required for POST and PUT requests')
            }

            arg.method = arg.method ?? 'POST'

            const headers = arg.headers ?? {}
            let realBody: Uint8Array | undefined

            if (arg.method === 'GET' || arg.method === 'DELETE') {
                realBody = undefined
            }
            else if (typeof arg.body === 'string') {
                let body: string = arg.body
                if (useInterceptor) {
                    for (const interceptor of interceptors()) {
                        try {
                            body = await interceptor.callback(body, arg.interceptor!) || body
                        }
                        catch (e) {
                            logger?.error(e)
                        }
                    }
                }
                realBody = new TextEncoder().encode(body)
            }
            else if (arg.body instanceof Uint8Array) {
                realBody = arg.body
            }
            else if (arg.body instanceof ArrayBuffer) {
                realBody = new Uint8Array(arg.body)
            }
            else {
                throw new Error('Invalid body type')
            }

            const route = selectFetchNativeRoute(url, arg.networkRoute)
            const timeoutSignal = buildTimeoutSignal(arg.signal, arg.requestTimeoutMs)
            const requestSignal = timeoutSignal.signal
            const shouldLogFetch = arg.logFetch ?? true
            let fetchLogIndex: number | null = null
            if (shouldLogFetch && fetchLog) {
                fetchLogIndex = fetchLog.addFetchLog({
                    body: new TextDecoder().decode(realBody),
                    headers: arg.headers,
                    response: 'Streamed Fetch',
                    success: true,
                    url: url,
                    resType: 'stream',
                    chatId: arg.chatId,
                })
            }
            try {
                if (route === 'proxy') {
                    const useProxyJob = arg.interceptor === 'openai_streaming' && arg.method === 'POST'
                    if (useProxyJob && canUseLocalStreamJob(url, realBody)) {
                        const logIndex = fetchLogIndex
                        const recorder = fetchLog
                        // 원본 2119-2133: 작업 길이 던지면 경고를 남기고 /proxy2 로 물러난다
                        try {
                            return await fetchViaLocalStreamJob(url, {
                                body: realBody!,
                                headers,
                                method: arg.method,
                                signal: requestSignal,
                                requestTimeoutMs: arg.requestTimeoutMs,
                                forwardedFor,
                                pipeBody: recorder && logIndex !== null
                                    ? (readable) => pipeFetchLog(recorder, logIndex, readable)
                                    : undefined,
                            })
                        }
                        catch (err) {
                            logger?.warn('[ProxyJobWS] fallback to /proxy2 due to error:', err)
                        }
                    }

                    const r = await proxyFetch({
                        url,
                        method: arg.method,
                        headers: throughJsonHeaders(headers),
                        bodyText: realBody ? new TextDecoder().decode(realBody) : undefined,
                        signal: requestSignal,
                        forwardedFor,
                    })
                    return new Response(r.body, {
                        headers: r.headers,
                        status: r.status
                    })
                }
                try {
                    return await fetch(url, {
                        body: realBody as any,
                        headers: headers,
                        method: arg.method,
                        signal: requestSignal,
                    })
                }
                catch (error) {
                    // 브라우저의 fetch 가 던지던 오류 글로 바꿔 던진다.
                    throw toBrowserFetchError(error)
                }
            } finally {
                timeoutSignal.cleanup()
            }
        },
    }
}
