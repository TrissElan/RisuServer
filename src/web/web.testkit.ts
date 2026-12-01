// src/web 의 테스트가 함께 쓰는 도우미. 서버를 127.0.0.1 의 임의 포트에 띄우고 실제 요청으로 확인할 수 있게 한다.
import { createHash, randomUUID } from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { createActionRegistry } from '../app/session/actions'
import type { ActionRegistry } from '../app/session/actions'
import { createSessionManager } from '../app/session/sessionManager'
import type { SessionManager } from '../app/session/sessionManager'
import { createClock, createFakeDb, createLogger, createMemoryBlobStore, yieldTurn } from '../app/session/session.testkit'
import { languageFor } from '../shared/lang'
import { createRegionRegistry, createViewContext, dep, html } from '../view/core'
import type { Html, ViewServices } from '../view/core'
import type { CreateSessionScreen, Scheduler, WebServer, WebServerDeps } from './contracts'
import { createWebServer } from './server'

export const TMP_ROOT = path.resolve('node_modules/.tmp/E3')

// 손으로 돌리는 스케줄러
export function createFakeScheduler(): Scheduler & { tick(ms: number): void, fireAfter(): number, everyCount(): number, afterCount(): number } {
    const everys = new Set<{ ms: number, fn: () => void }>()
    const afters = new Set<() => void>()
    return {
        every(ms, fn) {
            const entry = { ms, fn }
            everys.add(entry)
            return () => { everys.delete(entry) }
        },
        after(_ms, fn) {
            afters.add(fn)
            return () => { afters.delete(fn) }
        },
        tick(ms) {
            for (const entry of [...everys]) {
                if (entry.ms === ms) {
                    entry.fn()
                }
            }
        },
        fireAfter() {
            const list = [...afters]
            afters.clear()
            list.forEach((fn) => fn())
            return list.length
        },
        everyCount: () => everys.size,
        afterCount: () => afters.size,
    }
}

// 시험용 화면: view/core 의 영역으로 만든 작은 화면(진짜 RegionRegistry 를 거친다).
// 뿌리 영역 test-root 안에 head 영역과 main 영역이 있고, 지역 상태 testExtra.extra 가 참이면 뿌리 영역 안에 문단이 더해진다.
// main 영역은 지역 상태 test.count 를 그린다.
export const TEST_ROOT_ID = 'test-root'

export const createTestScreen: CreateSessionScreen = (session) => {
    const regions = createRegionRegistry<Html>()
    const renderRoot = async (): Promise<Html> => {
        const ctx = createViewContext({
            session,
            language: languageFor('en'),
            clock: { now: () => 0 },
            config: { legalConfigured: false },
            services: {} as ViewServices,
            getDatabase: () => undefined,
            regions,
        })
        return ctx.region(TEST_ROOT_ID, [dep.local('testExtra')], async (rootCtx) => {
            const extra = rootCtx.local.store<boolean>('testExtra', 'extra', () => false).get()
            const head = await rootCtx.region('head', [], async () => html`<div class="head">head</div>`)
            const main = await rootCtx.region('main', [dep.local('test')], async (mainCtx) => {
                const count = mainCtx.local.store<number>('test', 'count', () => 0).get()
                return html`<div data-count="${count}"><button data-act="test#inc">count ${count}</button></div>`
            })
            return html`${head}${main}${extra ? html`<p>extra</p>` : ''}`
        })
    }
    return {
        rootId: TEST_ROOT_ID,
        renderRoot: async () => (await renderRoot()).html,
        affected: (names) => regions.affected(names),
        render: async (id) => (await regions.render(id))?.html ?? null,
    }
}

export function sha256Hex(text: string): string {
    return createHash('sha256').update(text, 'utf8').digest('hex')
}

export interface Harness {
    url: string
    port: number
    server: WebServer
    sessions: SessionManager
    actions: ActionRegistry
    scheduler: ReturnType<typeof createFakeScheduler>
    clock: ReturnType<typeof createClock>
    authStore: ReturnType<typeof createMemoryBlobStore>
    logs: string[]
    errors: unknown[][]
    root: string
    publicDir: string
    outsideFile: string
    // 동작이 끝나기를 기다리는 시험용 문 (test#slow 가 기다린다)
    gate: { open(): void }
    // GET /_/file/..., /_/inlay/... 가 읽는 곳(시험이 채운다)
    assets: Map<string, Uint8Array>
    inlays: Map<string, { bytes: Uint8Array, type: string }>
    close(): Promise<void>
}

export interface HarnessOptions {
    screen?: CreateSessionScreen
    deps?: Partial<WebServerDeps>
    authStore?: ReturnType<typeof createMemoryBlobStore>
}

let counter = 0

export async function startHarness(options: HarnessOptions = {}): Promise<Harness> {
    const root = path.join(TMP_ROOT, `h${process.pid}-${++counter}`)
    let created: { close(): Promise<void> } | undefined
    try {
        return await buildHarness(options, root, (server) => { created = server })
    } catch (error) {
        // 만들다 실패하면 이미 띄운 서버를 닫고 임시 폴더를 지운 뒤 다시 던진다
        try { await created?.close() } catch { /* 닫기 실패는 원래 오류를 가리지 않는다 */ }
        await fs.rm(root, { recursive: true, force: true })
        throw error
    }
}

async function buildHarness(options: HarnessOptions, root: string, onServer: (server: { close(): Promise<void> }) => void): Promise<Harness> {
    const publicDir = path.join(root, 'public')
    await fs.mkdir(publicDir, { recursive: true })
    await fs.writeFile(path.join(publicDir, 'logo_16.png'), 'PNG16')
    await fs.writeFile(path.join(publicDir, 'secret.txt'), 'secret-file')
    await fs.mkdir(path.join(publicDir, 'sub'), { recursive: true })
    await fs.writeFile(path.join(publicDir, 'sub', 'a.txt'), 'sub-a')
    const outsideFile = path.join(root, 'outside.txt')
    await fs.writeFile(outsideFile, 'outside-secret')
    const cssFile = path.join(root, 'styles.css')
    await fs.writeFile(cssFile, 'body{color:red}')

    const clock = createClock()
    // 토큰의 모양을 실제와 같게 하려고 진짜 uuid 를 쓴다.
    const ids = { uuid: () => randomUUID() }
    const logger = createLogger()
    const logs: string[] = []
    const loggerWithLogs = { ...logger, info: (...args: unknown[]) => { logs.push(args.map(String).join(' ')) } }
    const authStore = options.authStore ?? createMemoryBlobStore()
    const scheduler = createFakeScheduler()
    const sessions = createSessionManager({
        clock,
        ids,
        logger: loggerWithLogs,
        blobStore: createMemoryBlobStore(),
        getDatabase: () => createFakeDb(),
        getLanguage: () => languageFor('en'),
        yieldTurn,
        idleMs: 60_000,
    })
    const actions = createActionRegistry({ logger: loggerWithLogs })
    let release: () => void = () => {}
    const gatePromise = new Promise<void>((resolve) => { release = resolve })
    const gate = { open: () => release() }
    actions.register({
        name: 'test#inc',
        run: ({ session }) => {
            const store = session.local.store<number>('test', 'count', () => 0)
            store.set(store.get() + 1)
        },
    })
    actions.register({
        name: 'test#slow',
        run: async ({ session }) => {
            const store = session.local.store<number>('test', 'count', () => 0)
            store.set(store.get() + 1)
            await gatePromise
            store.set(store.get() + 10)
        },
    })
    actions.register({
        name: 'test#echo',
        run: ({ session, args, input }) => {
            session.local.store<string>('test', 'echo', () => '').set(JSON.stringify({ args, input }))
        },
    })
    actions.register({
        name: 'test#upload',
        parseInput: (raw) => raw as never,
        run: ({ session, input }) => {
            const value = input as unknown as { value: unknown, files: Array<{ name: string, type: string, size: number, bytes: Uint8Array }> }
            session.local.store<string>('test', 'echo', () => '').set(JSON.stringify({
                value: value.value,
                files: value.files.map((f) => ({ name: f.name, type: f.type, size: f.size, text: new TextDecoder().decode(f.bytes) })),
            }))
        },
    })

        const assets = new Map<string, Uint8Array>()
    const inlays = new Map<string, { bytes: Uint8Array, type: string }>()
    const server = createWebServer({
        port: 0,
        host: '127.0.0.1',
        sessions,
        actions,
        screen: options.screen ?? createTestScreen,
        media: {
            readAsset: async (key) => assets.get(key) ?? null,
            readInlay: async (id) => inlays.get(id) ?? null,
        },
        clientDir: path.resolve('client'),
        cssFile,
        publicDir,
        authStore,
        clock,
        ids,
        random: { random: () => 0.123456 },
        logger: loggerWithLogs,
        scheduler,
        ...options.deps,
    })
    onServer(server)
    const address = await server.listen()
    return {
        url: `http://127.0.0.1:${address.port}`,
        port: address.port,
        server,
        sessions,
        actions,
        scheduler,
        clock,
        authStore,
        logs,
        errors: logger.errors,
        root,
        publicDir,
        outsideFile,
        gate,
        assets,
        inlays,
        async close() {
            await server.close()
            await fs.rm(root, { recursive: true, force: true })
        },
    }
}

// 쿠키 보관(이름 -> 값)
export class CookieJar {
    private readonly values = new Map<string, string>()

    update(response: Response): void {
        for (const line of response.headers.getSetCookie()) {
            const [pair] = line.split(';')
            const index = pair.indexOf('=')
            this.values.set(pair.slice(0, index), pair.slice(index + 1))
        }
    }

    set(name: string, value: string): void {
        this.values.set(name, value)
    }

    delete(name: string): void {
        this.values.delete(name)
    }

    get(name: string): string | undefined {
        return this.values.get(name)
    }

    header(): string {
        return [...this.values].map(([k, v]) => `${k}=${v}`).join('; ')
    }
}

export interface Client {
    jar: CookieJar
    request(pathname: string, init?: RequestInit): Promise<Response>
    json(pathname: string, body: unknown, headers?: Record<string, string>): Promise<Response>
}

export function createClient(h: Harness): Client {
    const jar = new CookieJar()
    const request = async (pathname: string, init: RequestInit = {}) => {
        const headers = new Headers(init.headers)
        const cookie = jar.header()
        if (cookie) {
            headers.set('cookie', cookie)
        }
        const response = await fetch(h.url + pathname, { redirect: 'manual', ...init, headers })
        jar.update(response)
        return response
    }
    return {
        jar,
        request,
        json: (pathname, body, headers = {}) => request(pathname, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }),
    }
}

function form(values: Record<string, string>): { headers: Record<string, string>, body: string } {
    return { headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(values).toString() }
}

// 처음 비밀번호를 정하고 로그인한 클라이언트(쿠키가 채워진다)
export async function loggedInClient(h: Harness, password = 'pw1'): Promise<Client> {
    const client = createClient(h)
    if (h.server.setupToken() !== '') {
        const setup = await client.request('/_/setup', { method: 'POST', ...form({ password, setupToken: h.server.setupToken() }) })
        if (setup.status !== 303) {
            throw new Error(`설정 실패 ${setup.status}`)
        }
    }
    const login = await client.request('/_/login', { method: 'POST', ...form({ password }) })
    if (login.status !== 303) {
        throw new Error(`로그인 실패 ${login.status}`)
    }
    return client
}

export { form as formBody }

// 이벤트 줄 읽기: 응답 본문에서 이벤트 프레임을 하나씩 꺼낸다.
export interface SseEvent {
    event: string
    data: unknown
}

export function createEventReader(response: Response) {
    const reader = response.body!.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    const comments: string[] = []
    return {
        comments,
        async next(): Promise<SseEvent | null> {
            for (;;) {
                const index = buffer.indexOf('\n\n')
                if (index >= 0) {
                    const frame = buffer.slice(0, index)
                    buffer = buffer.slice(index + 2)
                    if (frame.startsWith(':')) {
                        comments.push(frame)
                        continue
                    }
                    const event = /^event: (.*)$/m.exec(frame)?.[1] ?? 'message'
                    const data = /^data: (.*)$/m.exec(frame)?.[1]
                    return { event, data: data === undefined ? undefined : JSON.parse(data) }
                }
                const chunk = await reader.read()
                if (chunk.done) {
                    return null
                }
                buffer += decoder.decode(chunk.value, { stream: true })
            }
        },
        async cancel() {
            await reader.cancel().catch(() => undefined)
        },
    }
}
