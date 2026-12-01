// client/ 의 브라우저 JS 를 jsdom 에 올려 시험하는 도우미.
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { JSDOM } from 'jsdom'

export type ClientFile = 'morph.js' | 'elements.js' | 'regions.js' | 'commands.js' | 'verbs.js' | 'actions.js' | 'main.js' | 'login.js'

export interface RecordedRequest {
    url: string
    method: string
    headers: Record<string, string>
    // JSON 본문이면 풀어 둔 값, 아니면 보낸 그대로
    body: unknown
}

export interface FakeResponse {
    status?: number
    json?: unknown
    bytes?: Uint8Array
}

export type FakeHandler = (request: RecordedRequest) => FakeResponse | Promise<FakeResponse>

export class FakeEventSource {
    static instances: FakeEventSource[] = []
    readonly url: string
    readyState = 1
    onerror: (() => void) | null = null
    private readonly listeners = new Map<string, Array<(event: { data: string }) => void>>()

    constructor(url: string) {
        this.url = url
        FakeEventSource.instances.push(this)
    }

    addEventListener(type: string, listener: (event: { data: string }) => void): void {
        const list = this.listeners.get(type) ?? []
        list.push(listener)
        this.listeners.set(type, list)
    }

    close(): void {
        this.readyState = 2
    }

    // 서버가 이벤트를 보낸 것처럼 한다.
    emit(type: string, data: unknown): void {
        for (const listener of this.listeners.get(type) ?? []) {
            listener({ data: JSON.stringify(data) })
        }
    }
}

export interface TestBrowser {
    win: any
    doc: Document
    requests: RecordedRequest[]
    eventSources: FakeEventSource[]
    opened: string[]
    setHandler(handler: FakeHandler): void
    // 요청이 n 개 모일 때까지 기다린다.
    waitForRequests(count: number, timeoutMs?: number): Promise<void>
    close(): void
}

const CLIENT_DIR = path.resolve('client')

export function createTestBrowser(options: { html?: string, files: ClientFile[], url?: string, handler?: FakeHandler, beforeLoad?: (win: any) => void }): TestBrowser {
    const dom = new JSDOM(`<!doctype html><html><body>${options.html ?? '<div id="app"></div>'}</body></html>`, {
        runScripts: 'outside-only',
        pretendToBeVisual: true,
        url: options.url ?? 'http://localhost/',
    })
    const win = dom.window as any
    const requests: RecordedRequest[] = []
    const opened: string[] = []
    let handler: FakeHandler = options.handler ?? (() => ({ json: {} }))
    FakeEventSource.instances = []
    win.EventSource = FakeEventSource
    win.open = (url: string) => { opened.push(url) }
    win.fetch = async (url: string, init: { method?: string, headers?: Record<string, string>, body?: unknown } = {}) => {
        const headers = Object.fromEntries(Object.entries(init.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]))
        let body: unknown = init.body
        if (typeof body === 'string' && headers['content-type']?.startsWith('application/json')) {
            body = JSON.parse(body)
        }
        const request: RecordedRequest = { url, method: init.method ?? 'GET', headers, body }
        requests.push(request)
        const response = await handler(request)
        const status = response.status ?? 200
        return {
            ok: status >= 200 && status < 300,
            status,
            json: async () => response.json ?? {},
            arrayBuffer: async () => (response.bytes ?? new Uint8Array()).buffer,
        }
    }
    options.beforeLoad?.(win)
    for (const file of options.files) {
        win.eval(readFileSync(path.join(CLIENT_DIR, file), 'utf8'))
    }
    return {
        win,
        doc: win.document,
        requests,
        eventSources: FakeEventSource.instances,
        opened,
        setHandler(next) {
            handler = next
        },
        async waitForRequests(count, timeoutMs = 2000) {
            for (let waited = 0; requests.length < count; waited += 5) {
                if (waited > timeoutMs) {
                    throw new Error(`요청 ${count}개를 기다렸지만 ${requests.length}개뿐이다`)
                }
                await new Promise((resolve) => setTimeout(resolve, 5))
            }
        },
        close() {
            win.close()
        },
    }
}

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

// #app 안을 html 로 바꾼다(영역 표시 주석을 직접 쓴다).
export function setApp(browser: TestBrowser, html: string): void {
    browser.doc.getElementById('app')!.innerHTML = html
}
