// HTTP 서버(Node 내장 http, 웹 프레임워크 없음).
//
// 경로(protocol.ts 의 ROUTES)
//  GET  /                     전체 HTML 문서. 로그인하지 않았으면 로그인 화면.
//  POST /_/login, /_/setup    로그인, 처음 비밀번호 정하기(폼). 성공하면 303 으로 / 로 보낸다.
//  GET  /_/events             서버 -> 브라우저 이벤트 줄. regions(바뀐 영역), command(브라우저에서만 되는 일), closed(세션이 끝남).
//  POST /_/act                동작 실행. 응답은 { status, sync }.
//  POST /_/upload             파일 올리기(본문이 파일 바이트). 응답은 { uploadId, name, type, size }.
//  POST /_/client-info        브라우저 값(언어, 시간대, 화면 크기).
//  POST /_/reply              브라우저 명령의 답.
//  GET  /_/dl/<id>            한 번만 쓸 수 있는 내려받기.
//  GET, HEAD /_/file/<hex>, /_/inlay/<id>   에셋·인레이의 그림·소리(로그인한 세션만. Range 를 받는다).
//  GET  /_/styles.css, /_/client/*, /<resources/public 의 파일>   정적 파일.
//
// 로그인하지 않은 요청은 로그인 화면과 그 정적 파일(CSS, 로그인 JS, 아이콘)만 받는다.
// 브라우저가 연결돼 있지 않아도 서버의 일(동작)은 계속된다. 동작은 요청이 끝나도 끊기지 않고 끝까지 돈다.
import { createServer as createHttpServer } from 'node:http'
import type { IncomingMessage, Server, ServerResponse } from 'node:http'
import { createServer as createHttpsServer } from 'node:https'
import { timingSafeEqual } from 'node:crypto'
import type { Session } from '../app/session/session'
import type { ClientInfo } from '../ports/clientInfo'
import { createPasswordStore } from './auth/passwordStore'
import { createDeviceAuth } from './auth/deviceAuth'
import { renderLoginPage } from './auth/loginPage'
import { createRateLimiter } from './auth/rateLimiter'
import { initialClientInfo, mergeClientInfo } from './clientInfo'
import type { BrowserBridge, WebServer, WebServerDeps } from './contracts'
import { renderAppDocument } from './document'
import { createCommandCenter } from './events/browserBridge'
import { createRootStore } from './events/rootState'
import { createEventHub } from './events/eventHub'
import { createRegionSync } from './events/regionSync'
import type { RegionSync } from './events/regionSync'
import { BodyTooLargeError, JsonBodyError, readBody, readForm, readJson, redirect, sendHtml, sendJson, sendText } from './http/body'
import { mediaContentType, parseRange } from './http/media'
import { clientAddress, compileTrust, isSecureRequest, resolveClientAddress } from './http/trustProxy'
import { parseCookies, serializeCookie } from './http/cookies'
import { isOriginAllowed } from './http/origin'
import { COOKIE_AUTH, COOKIE_SESSION, ROUTES } from './protocol'
import type { ActRequest, ActResponse, ReplyRequest } from './protocol'
import { resolveStaticFile, sendStaticFile, statStaticFile } from './staticFiles'
import { createDownloadStore } from './transfer/downloadStore'
import { createUploadStore } from './transfer/uploadStore'

// 로그인하지 않아도 받는 정적 파일(로그인 화면이 쓰는 것). /none.webp 는 원본 server.cjs 의 express.static(dist) 이 로그인 없이 내려 주는 파일이라 넣었다.
const PUBLIC_BEFORE_LOGIN = new Set(['/logo_16.png', '/logo_32.png', '/logo_256.png', '/manifest.json', '/none.webp'])
const LOGIN_CLIENT_FILES = new Set(['login.js'])

// 원본: reference/server/node/server.cjs:104-124
const LOGIN_LIMIT = { windowMs: 30 * 1000, max: 10, message: 'Too many attempts. Please wait and try again later.' }
const PAGE_LIMIT = { windowMs: 60 * 1000, max: 2000, message: 'Too many requests. Please retry shortly.' }

const MAX_UPLOAD_NAME = 1024
// 동작 하나가 실을 수 있는 올린 파일의 수
const MAX_FILES_PER_ACTION = 64

interface Runtime {
    session: Session
    sync: RegionSync
    // 이 세션을 만든 로그인(토큰 해시)
    owner: string
    unsubscribe: () => void
}

function firstHeader(value: string | string[] | undefined): string | undefined {
    return Array.isArray(value) ? value[0] : value
}

function asciiFileName(name: string): string {
    const cleaned = name.replaceAll(/[^\x20-\x7e]|["\\;]/g, '_')
    return cleaned === '' ? 'download' : cleaned
}

function isSameClientInfo(a: ClientInfo, b: ClientInfo): boolean {
    return a.screenWidth === b.screenWidth && a.screenHeight === b.screenHeight && a.language === b.language && a.timeZone === b.timeZone && a.userAgent === b.userAgent
}

export function createWebServer(deps: WebServerDeps): WebServer {
    const port = deps.port ?? 6001
    const maxBody = deps.maxBodyBytes ?? 1024 * 1024 * 1024
    const actionWaitMs = deps.actionWaitMs ?? 1000
    const allowedOrigins = deps.allowedOrigins ?? []
    const cookieMaxAge = deps.loginCookieMaxAgeSec ?? 400 * 24 * 60 * 60
    const disableAuth = deps.disableAuth === true
    // 원본의 app.set('trust proxy', ...). 잘못된 값이면 여기서 TypeError 를 던져 서버가 만들어지지 않는다.
    const trust = compileTrust(deps.trustProxy)

    const password = createPasswordStore(deps.authStore)
    const devices = createDeviceAuth({ store: deps.authStore, ids: deps.ids })
    const loginLimiter = createRateLimiter({ clock: deps.clock, windowMs: LOGIN_LIMIT.windowMs, max: LOGIN_LIMIT.max })
    const pageLimiter = createRateLimiter({ clock: deps.clock, windowMs: PAGE_LIMIT.windowMs, max: PAGE_LIMIT.max })
    const uploads = createUploadStore({ clock: deps.clock, ids: deps.ids, random: deps.random, ttlMs: deps.uploadTtlMs ?? 10 * 60 * 1000, maxBytesPerSession: deps.maxUploadBytesPerSession })
    const downloads = createDownloadStore({ clock: deps.clock, ids: deps.ids, random: deps.random, ttlMs: deps.downloadTtlMs ?? 5 * 60 * 1000 })
    const runtimes = new Map<string, Runtime>()
    let setupToken = ''
    let server: Server | null = null
    const cancels: Array<() => void> = []

    // 허브와 명령 센터는 서로를 쓰므로(연결이 끊기면 기다림을 끝낸다) 아래에서 순서대로 만든다.
    let commandCenter: ReturnType<typeof createCommandCenter>
    const hub = createEventHub({
        onDisconnect: (sessionId, remaining) => commandCenter.onDisconnect(sessionId, remaining),
    })
    const rootStore = createRootStore()
    commandCenter = createCommandCenter({ hub, ids: deps.ids, downloads, uploads, root: rootStore })

    function dropRuntime(sessionId: string): void {
        const runtime = runtimes.get(sessionId)
        runtimes.delete(sessionId)
        runtime?.unsubscribe()
        hub.send(sessionId, 'closed', {})
        hub.closeSession(sessionId)
        commandCenter.dropSession(sessionId)
        uploads.dropSession(sessionId)
        downloads.dropSession(sessionId)
    }

    function createRuntime(session: Session, owner: string): Runtime {
        const sync = createRegionSync({ session, screen: deps.screen, hub, logger: deps.logger, currentUrl: deps.currentUrl })
        const runtime: Runtime = {
            session,
            sync,
            owner,
            unsubscribe: session.subscribe((change) => {
                if (change.closed) {
                    dropRuntime(session.id)
                    return
                }
                sync.schedule(change.names)
            }),
        }
        runtimes.set(session.id, runtime)
        return runtime
    }

    // 쿠키로 로그인을 확인한다. 로그인한 브라우저의 토큰 해시를 돌려준다.
    function authenticate(req: IncomingMessage): string | undefined {
        if (disableAuth) {
            return 'no-auth'
        }
        const token = parseCookies(req.headers.cookie).get(COOKIE_AUTH)
        return devices.keyOf(token)
    }

    // 쿠키의 세션이 이 로그인의 것이고 아직 살아 있으면 돌려준다.
    function existingRuntime(req: IncomingMessage, owner: string): Runtime | undefined {
        const sid = parseCookies(req.headers.cookie).get(COOKIE_SESSION)
        if (!sid) {
            return undefined
        }
        const runtime = runtimes.get(sid)
        if (!runtime || runtime.owner !== owner) {
            return undefined
        }
        // get 은 '쓰였다'고 적는다. 치워졌으면 undefined
        if (!deps.sessions.get(sid)) {
            dropRuntime(sid)
            return undefined
        }
        return runtime
    }

    function sendLoginPage(res: ServerResponse, status: number, state: Parameters<typeof renderLoginPage>[0], headers: Record<string, string | string[]> = {}): void {
        sendHtml(res, status, renderLoginPage(state), headers)
    }

    function limitHeaders(result: { limit: number, remaining: number, resetInSec: number }, blocked: boolean): Record<string, string> {
        const headers: Record<string, string> = {
            'ratelimit-limit': String(result.limit),
            'ratelimit-remaining': String(result.remaining),
            'ratelimit-reset': String(result.resetInSec),
        }
        if (blocked) {
            headers['retry-after'] = String(result.resetInSec)
        }
        return headers
    }

    // ---- 로그인 ----

    // 원본: reference/server/node/server.cjs:1177-1190 (/api/login)
    async function handleLogin(req: IncomingMessage, res: ServerResponse): Promise<void> {
        if (disableAuth) {
            redirect(res, ROUTES.page)
            return
        }
        const limited = loginLimiter.hit(clientAddress(req, trust))
        if (!limited.allowed) {
            sendLoginPage(res, 429, { kind: 'error', message: LOGIN_LIMIT.message }, limitHeaders(limited, true))
            return
        }
        if (!password.isSet()) {
            sendLoginPage(res, 400, { kind: 'error', message: 'Password not set' })
            return
        }
        const form = await readForm(req, 64 * 1024)
        const input = form.get('password')
        if (typeof input === 'string' && password.verify(input)) {
            const token = await devices.register()
            redirect(res, ROUTES.page, {
                'set-cookie': serializeCookie(COOKIE_AUTH, token, { maxAgeSec: cookieMaxAge, secure: isSecureRequest(req, trust) }),
            })
            return
        }
        sendLoginPage(res, 400, { kind: 'error', message: 'Password incorrect' })
    }

    // 원본: reference/server/node/server.cjs:67-74 (isValidSetupToken), 1203-1227 (/api/set_password)
    async function handleSetup(req: IncomingMessage, res: ServerResponse): Promise<void> {
        if (disableAuth) {
            redirect(res, ROUTES.page)
            return
        }
        const limited = loginLimiter.hit(clientAddress(req, trust))
        if (!limited.allowed) {
            sendLoginPage(res, 429, { kind: 'error', message: LOGIN_LIMIT.message }, limitHeaders(limited, true))
            return
        }
        if (password.isSet()) {
            sendLoginPage(res, 400, { kind: 'error', message: 'already set' })
            return
        }
        const form = await readForm(req, 64 * 1024)
        const given = form.get('setupToken')
        let valid = false
        if (setupToken !== '' && typeof given === 'string') {
            const expected = new TextEncoder().encode(setupToken)
            const received = new TextEncoder().encode(given)
            valid = expected.byteLength === received.byteLength && timingSafeEqual(expected, received)
        }
        if (!valid) {
            sendLoginPage(res, 403, { kind: 'error', message: 'Invalid setup link. Open the setup link printed in the server log.' })
            return
        }
        const input = form.get('password')
        if (typeof input !== 'string') {
            sendLoginPage(res, 400, { kind: 'error', message: 'Invalid password' })
            return
        }
        try {
            await password.set(input)
        } catch (error) {
            deps.logger.error('[Server] Failed to save password:', error)
            sendLoginPage(res, 500, { kind: 'error', message: 'Failed to save password' })
            return
        }
        setupToken = ''
        redirect(res, ROUTES.page)
    }

    // ---- 화면 ----

    async function handlePage(req: IncomingMessage, res: ServerResponse, pathname: string = ROUTES.page): Promise<void> {
        // 원본: reference/server/node/server.cjs:635-639 (로그인 여부와 상관없이 GET / 마다 맨 처음 남긴다. x-forwarded-for 머리가 있으면 그 글 그대로, 없으면 req.ip, 그것도 없으면 소켓 주소)
        const logged = firstHeader(req.headers['x-forwarded-for']) || resolveClientAddress(req, trust) || req.socket.remoteAddress || 'Unknown IP'
        deps.logger.info(`[Server] ${new Date(deps.clock.now()).toISOString()} | Connection from: ${logged}`)
        const address = clientAddress(req, trust)
        const owner = authenticate(req)
        if (owner === undefined) {
            const limited = pageLimiter.hit(address)
            if (!limited.allowed) {
                sendText(res, 429, PAGE_LIMIT.message, limitHeaders(limited, true))
                return
            }
            sendLoginPage(res, 200, password.isSet() ? { kind: 'login' } : { kind: 'setup' })
            return
        }
        const headers: Record<string, string> = {}
        let runtime = existingRuntime(req, owner)
        const created = !runtime
        if (!runtime) {
            const session = deps.sessions.create(initialClientInfo(firstHeader(req.headers['accept-language']), firstHeader(req.headers['user-agent'])))
            runtime = createRuntime(session, owner)
            headers['set-cookie'] = serializeCookie(COOKIE_SESSION, session.id, { secure: isSecureRequest(req, trust) })
        }
        runtime.session.setClientAddress(address)
        // 원본 bootstrap.ts:249-251: 페이지를 불러올 때의 창 너비로 모바일 화면 여부를 정한다.
        // 새 세션은 아직 브라우저의 창 너비를 모른다(기본값 1280). 그래서 정하지 않고, 브라우저가 처음 너비를 알릴 때 정한다(Session.updateClientInfo).
        // 이미 있던 세션은 지금 아는 너비로 다시 정한다.
        if (!created) {
            runtime.session.decideMobileGui()
        }
        // 원본: 화면 컴포넌트가 처음 그려질 때 도는 효과(사이드바·캐릭터 설정의 open). 서버가 화면을 그리기 전에 조립이 부른다.
        try {
            deps.onPageOpen?.(runtime.session, pathname)
        } catch (error) {
            deps.logger.error('화면을 열 때 동작이 실패했다', error)
        }
        const body = await runtime.sync.renderDocumentBody()
        sendHtml(res, 200, renderAppDocument(body, rootStore.attributes(runtime.session.id)), headers)
    }

    function requireRuntime(req: IncomingMessage, res: ServerResponse): Runtime | null {
        const owner = authenticate(req)
        if (owner === undefined) {
            sendJson(res, 401, { error: 'unauthenticated' })
            return null
        }
        const runtime = existingRuntime(req, owner)
        if (!runtime) {
            sendJson(res, 410, { error: 'session_gone' })
            return null
        }
        runtime.session.setClientAddress(clientAddress(req, trust))
        return runtime
    }

    async function handleEvents(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const runtime = requireRuntime(req, res)
        if (!runtime) {
            return
        }
        const stream = hub.connect(runtime.session.id, res)
        commandCenter.replayRoot(runtime.session.id, stream)
        await runtime.sync.connect(stream)
    }

    // 동작이 끝나거나 ms 가 지나면 돌려준다.
    function waitForDone(done: Promise<void>, ms: number): Promise<'done' | 'pending'> {
        return new Promise((resolve) => {
            const cancel = deps.scheduler.after(ms, () => resolve('pending'))
            void done.then(() => {
                cancel()
                resolve('done')
            })
        })
    }

    async function handleAct(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const runtime = requireRuntime(req, res)
        if (!runtime) {
            return
        }
        const body = await readJson(req, maxBody)
        if (typeof body !== 'object' || body === null || Array.isArray(body)) {
            sendJson(res, 400, { error: 'invalid_request' })
            return
        }
        const request = body as Partial<ActRequest>
        if (typeof request.name !== 'string' || (request.detach !== undefined && typeof request.detach !== 'boolean')) {
            sendJson(res, 400, { error: 'invalid_request' })
            return
        }
        // 입력에 올린 파일 참조(files: [{ uploadId }])가 있으면 올린 파일로 바꿔 동작에 넘긴다(모양은 protocol.ts 의 ActRequest).
        let input: unknown = request.input
        if (typeof input === 'object' && input !== null && !Array.isArray(input) && Object.prototype.hasOwnProperty.call(input, 'files') && Array.isArray((input as { files: unknown }).files)) {
            const refs = (input as { files: unknown[] }).files
            const ids: string[] = []
            for (const ref of refs) {
                const uploadId = typeof ref === 'object' && ref !== null ? (ref as { uploadId?: unknown }).uploadId : undefined
                if (typeof uploadId !== 'string') {
                    sendJson(res, 400, { error: 'invalid_upload' })
                    return
                }
                ids.push(uploadId)
            }
            const files = ids.length > MAX_FILES_PER_ACTION ? null : uploads.take(runtime.session.id, ids)
            if (!files) {
                sendJson(res, 400, { error: 'invalid_upload' })
                return
            }
            input = { ...(input as object), files }
        }
        const seqBefore = runtime.sync.currentSeq()
        const started = deps.actions.start(runtime.session, request.name, request.args, input)
        if (started.status === 'rejected') {
            sendJson(res, 400, { error: started.reason })
            return
        }
        if (request.detach) {
            const response: ActResponse = { status: 'pending', sync: null }
            sendJson(res, 200, response)
            return
        }
        const status = await waitForDone(started.done, actionWaitMs)
        await runtime.sync.flush()
        // 동작이 일으킨 바뀜은 이벤트로 먼저 나갔을 수도 있으므로, 동작을 시작한 뒤 나간 메시지를 모두 합쳐 답한다.
        const response: ActResponse = { status, sync: runtime.sync.since(seqBefore) }
        sendJson(res, 200, response)
    }

    async function handleUpload(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const runtime = requireRuntime(req, res)
        if (!runtime) {
            return
        }
        let name = 'file'
        const rawName = firstHeader(req.headers['x-file-name'])
        if (rawName !== undefined) {
            try {
                name = decodeURIComponent(rawName)
            } catch {
                sendJson(res, 400, { error: 'invalid_name' })
                return
            }
            if (name.length > MAX_UPLOAD_NAME) {
                sendJson(res, 400, { error: 'invalid_name' })
                return
            }
        }
        const type = (firstHeader(req.headers['content-type']) ?? 'application/octet-stream').slice(0, 255)
        const bytes = await readBody(req, maxBody)
        const ref = uploads.put(runtime.session.id, { name, type, size: bytes.byteLength, bytes })
        sendJson(res, 200, ref)
    }

    async function handleClientInfo(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const runtime = requireRuntime(req, res)
        if (!runtime) {
            return
        }
        const body = await readJson(req, 64 * 1024)
        const previous = runtime.session.clientInfo()
        const next = mergeClientInfo(previous, body)
        if (!isSameClientInfo(previous, next)) {
            runtime.session.updateClientInfo(next)
        }
        sendJson(res, 200, { ok: true })
    }

    async function handleReply(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const runtime = requireRuntime(req, res)
        if (!runtime) {
            return
        }
        const body = await readJson(req, maxBody)
        const reply = body as Partial<ReplyRequest> | null
        if (typeof reply !== 'object' || reply === null || typeof reply.id !== 'string' || typeof reply.ok !== 'boolean') {
            sendJson(res, 400, { error: 'invalid_request' })
            return
        }
        const found = commandCenter.reply(runtime.session.id, { id: reply.id, ok: reply.ok, result: reply.result, error: typeof reply.error === 'string' ? reply.error : undefined })
        if (!found) {
            sendJson(res, 404, { error: 'unknown_command' })
            return
        }
        sendJson(res, 200, { ok: true })
    }

    function handleDownload(req: IncomingMessage, res: ServerResponse, id: string): void {
        const runtime = requireRuntime(req, res)
        if (!runtime) {
            return
        }
        const file = downloads.consume(runtime.session.id, id)
        if (!file) {
            sendText(res, 404, 'Not Found')
            return
        }
        res.writeHead(200, {
            'content-type': file.mimeType || 'application/octet-stream',
            'content-length': String(file.bytes.byteLength),
            'content-disposition': `attachment; filename="${asciiFileName(file.name)}"; filename*=UTF-8''${encodeURIComponent(file.name).replaceAll(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`,
            'cache-control': 'no-store',
            'x-content-type-options': 'nosniff',
        })
        res.end(file.bytes)
    }

    // ---- 에셋·인레이 ----

    function sendMedia(req: IncomingMessage, res: ServerResponse, bytes: Uint8Array, type: string, known: boolean): void {
        const size = bytes.byteLength
        const headers: Record<string, string> = {
            'content-type': type,
            'accept-ranges': 'bytes',
            'cache-control': 'private, no-cache',
            // 그림 파일(svg 등)을 주소로 바로 열어도 같은 출처의 스크립트가 돌지 않게 한다.
            'content-security-policy': 'sandbox',
        }
        if (known) {
            headers['x-content-type-options'] = 'nosniff'
        }
        const range = parseRange(firstHeader(req.headers.range), size)
        if (range.kind === 'unsatisfiable') {
            res.writeHead(416, { ...headers, 'content-range': `bytes */${size}`, 'content-length': '0' })
            res.end()
            return
        }
        let body = bytes
        if (range.kind === 'range') {
            body = bytes.subarray(range.start, range.end + 1)
            headers['content-range'] = `bytes ${range.start}-${range.end}/${size}`
        }
        headers['content-length'] = String(body.byteLength)
        res.writeHead(range.kind === 'range' ? 206 : 200, headers)
        res.end(req.method === 'HEAD' ? undefined : body)
    }

    // 원본의 서비스 워커 경로(reference/src/ts/globalApi.svelte.ts:139-147)는 에셋 키를 UTF-8 16진수로 쓴다.
    function decodeAssetKey(hex: string): string | null {
        if (!/^(?:[0-9a-fA-F]{2})+$/.test(hex)) {
            return null
        }
        const bytes = new Uint8Array(hex.length / 2)
        for (let i = 0; i < bytes.length; i++) {
            bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16)
        }
        try {
            return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
        } catch {
            return null
        }
    }

    async function handleMedia(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<void> {
        const runtime = requireRuntime(req, res)
        if (!runtime) {
            return
        }
        if (pathname.startsWith(ROUTES.asset)) {
            const key = decodeAssetKey(pathname.slice(ROUTES.asset.length))
            const bytes = key !== null && key.startsWith('assets/') ? await deps.media.readAsset(key) : null
            if (key === null || bytes === null) {
                sendText(res, 404, 'Not Found')
                return
            }
            const type = mediaContentType(key)
            sendMedia(req, res, bytes, type ?? 'application/octet-stream', type !== undefined)
            return
        }
        let id: string
        try {
            id = decodeURIComponent(pathname.slice(ROUTES.inlay.length))
        } catch {
            sendText(res, 404, 'Not Found')
            return
        }
        const inlay = id === '' ? null : await deps.media.readInlay(id)
        if (!inlay) {
            sendText(res, 404, 'Not Found')
            return
        }
        sendMedia(req, res, inlay.bytes, inlay.type, true)
    }

    // ---- 정적 파일 ----

    async function handleStatic(req: IncomingMessage, res: ServerResponse, pathname: string): Promise<void> {
        const loggedIn = authenticate(req) !== undefined
        if (pathname === ROUTES.css) {
            const found = await statStaticFile(deps.cssFile)
            if (!found) {
                sendText(res, 404, 'Not Found')
                return
            }
            sendStaticFile(req, res, found, { cacheControl: 'no-cache' })
            return
        }
        if (pathname.startsWith(ROUTES.clientDir)) {
            const rest = pathname.slice(ROUTES.clientDir.length)
            if (!loggedIn && !LOGIN_CLIENT_FILES.has(rest)) {
                sendText(res, 401, 'Unauthorized')
                return
            }
            const found = await resolveStaticFile(deps.clientDir, rest)
            if (!found) {
                sendText(res, 404, 'Not Found')
                return
            }
            sendStaticFile(req, res, found, { cacheControl: 'no-cache' })
            return
        }
        if (pathname.startsWith('/_/')) {
            sendText(res, 404, 'Not Found')
            return
        }
        if (!loggedIn && !PUBLIC_BEFORE_LOGIN.has(pathname)) {
            sendText(res, 401, 'Unauthorized')
            return
        }
        // publicDir 밖에 있는 정적 파일(주소 → 파일 경로). 원본은 dist 에 복사해 두었지만 이 프로젝트는 복사본을 두지 않고 resources 의 파일을 그대로 내려 준다.
        const aliased = deps.publicFiles?.[pathname]
        const found = aliased !== undefined ? await statStaticFile(aliased) : await resolveStaticFile(deps.publicDir, pathname)
        if (!found) {
            sendText(res, 404, 'Not Found')
            return
        }
        sendStaticFile(req, res, found, { cacheControl: 'public, max-age=3600' })
    }

    // ---- 요청 나누기 ----

    async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
        const method = req.method ?? 'GET'
        // 요청 대상의 경로 부분만 쓴다(URL 로 풀면 '//host/x' 가 다른 주소로 읽힌다).
        const target = req.url ?? '/'
        if (!target.startsWith('/')) {
            sendText(res, 400, 'Bad Request')
            return
        }
        const cut = target.search(/[?#]/)
        const pathname = cut < 0 ? target : target.slice(0, cut)
        if (!isOriginAllowed({
            origin: firstHeader(req.headers.origin),
            secFetchSite: firstHeader(req.headers['sec-fetch-site']),
            host: firstHeader(req.headers.host),
            allowedOrigins,
        })) {
            sendText(res, 403, 'Forbidden')
            return
        }

        if (method === 'POST') {
            switch (pathname) {
                case ROUTES.login: return handleLogin(req, res)
                case ROUTES.setup: return handleSetup(req, res)
                case ROUTES.act: return handleAct(req, res)
                case ROUTES.upload: return handleUpload(req, res)
                case ROUTES.clientInfo: return handleClientInfo(req, res)
                case ROUTES.reply: return handleReply(req, res)
                default:
                    sendText(res, 404, 'Not Found')
                    return
            }
        }
        if (method !== 'GET' && method !== 'HEAD') {
            sendText(res, 405, 'Method Not Allowed', { allow: 'GET, HEAD, POST' })
            return
        }
        if (pathname === ROUTES.page || deps.resolvePageRoute?.(pathname)) {
            return handlePage(req, res, pathname)
        }
        if (pathname === ROUTES.events) {
            return handleEvents(req, res)
        }
        if (pathname.startsWith(ROUTES.download)) {
            handleDownload(req, res, pathname.slice(ROUTES.download.length))
            return
        }
        if (pathname.startsWith(ROUTES.asset) || pathname.startsWith(ROUTES.inlay)) {
            return handleMedia(req, res, pathname)
        }
        return handleStatic(req, res, pathname)
    }

    function onRequest(req: IncomingMessage, res: ServerResponse): void {
        route(req, res).catch((error: unknown) => {
            if (res.headersSent) {
                res.destroy()
                return
            }
            if (error instanceof BodyTooLargeError) {
                // 원본: reference/server/node/server.cjs:30-43 (본문이 너무 크면 413)
                sendJson(res, 413, { error: 'Payload too large' }, { connection: 'close' })
                return
            }
            if (error instanceof JsonBodyError) {
                sendJson(res, 400, { error: 'invalid_request' })
                return
            }
            deps.logger.error('요청 처리 중 오류', error)
            sendText(res, 500, 'Internal Server Error')
        })
    }

    function sweep(): void {
        for (const id of deps.sessions.sweep()) {
            dropRuntime(id)
        }
        loginLimiter.purge()
        pageLimiter.purge()
        uploads.purge()
        downloads.purge()
    }

    const webServer: WebServer = {
        async listen() {
            if (server) {
                throw new Error('이미 열려 있다')
            }
            if (!disableAuth) {
                await password.load()
                await devices.load()
                // 원본: reference/server/node/server.cjs:65 (처음 비밀번호를 정할 때만 쓰는 한 번용 토큰)
                setupToken = password.isSet() ? '' : (deps.ids.uuid() + deps.ids.uuid()).replaceAll('-', '')
            } else {
                setupToken = ''
            }
            const created = deps.tls ? createHttpsServer({ key: deps.tls.key, cert: deps.tls.cert }, onRequest) : createHttpServer(onRequest)
            server = created
            await new Promise<void>((resolve, reject) => {
                created.once('error', reject)
                created.listen(port, deps.host, () => {
                    created.off('error', reject)
                    resolve()
                })
            })
            const address = created.address()
            const actual = typeof address === 'object' && address ? address.port : port
            const protocol = deps.tls ? 'https' : 'http'
            // 원본: reference/server/node/server.cjs:1583-1587, 1592-1596, 76-82
            deps.logger.info(`[Server] ${protocol.toUpperCase()} server is running.`)
            deps.logger.info(`[Server] ${protocol}://localhost:${actual}/`)
            if (setupToken !== '') {
                deps.logger.info('[Server] No password is set. Open this link to set it up (replace localhost with your server address if remote):')
                deps.logger.info(`[Server] ${protocol}://localhost:${actual}/#setup=${setupToken}`)
            }
            cancels.push(deps.scheduler.every(deps.heartbeatIntervalMs ?? 15000, () => {
                hub.heartbeat()
                // 이벤트가 연결된 세션은 쓰이고 있는 것이다.
                for (const sessionId of hub.sessionIds()) {
                    deps.sessions.get(sessionId)
                }
            }))
            cancels.push(deps.scheduler.every(deps.sweepIntervalMs ?? 60000, sweep))
            return { host: deps.host ?? (typeof address === 'object' && address ? address.address : ''), port: actual }
        },
        async close() {
            for (const cancel of cancels.splice(0)) {
                cancel()
            }
            hub.closeAll()
            for (const runtime of [...runtimes.values()]) {
                runtime.unsubscribe()
            }
            runtimes.clear()
            const current = server
            server = null
            if (!current) {
                return
            }
            await new Promise<void>((resolve) => {
                current.close(() => resolve())
                current.closeAllConnections()
            })
        },
        browser(sessionId): BrowserBridge {
            return commandCenter.bridgeFor(sessionId)
        },
        setupToken: () => setupToken,
    }
    return webServer
}
