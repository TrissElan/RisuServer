// 진짜 서버(127.0.0.1)에 붙는 jsdom 브라우저. 시험 전용 도우미이다.
// - window.fetch: 127.0.0.1 의 서버로 진짜 요청을 보내고, 쿠키 상자(CookieJar)로 로그인 쿠키를 주고받는다.
// - window.EventSource: fetch 스트림으로 서버의 이벤트 줄을 읽는 구현.
// - client/ 의 JS: GET / 로 받은 문서의 <script src> 순서(src/web/document.ts 가 정한 순서)대로 서버에서 받아 올린다.
// 바깥 인터넷에는 요청하지 않는다(문서의 외부 스타일시트와 글꼴은 jsdom 이 불러오지 않는다).
import { JSDOM } from 'jsdom'

export class CookieJar {
    readonly cookies = new Map<string, string>()

    collect(res: Response): void {
        for (const line of res.headers.getSetCookie()) {
            const [pair] = line.split(';')
            const eq = pair.indexOf('=')
            this.cookies.set(pair.slice(0, eq), pair.slice(eq + 1))
        }
    }

    header(): string {
        return [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ')
    }
}

export interface ReceivedEvent {
    type: string
    // JSON 으로 풀어 둔 값(풀 수 없으면 글 그대로)
    data: unknown
}

export interface RealBrowser {
    readonly win: any
    readonly doc: Document
    readonly base: string
    readonly jar: CookieJar
    // 이벤트 줄로 받은 이벤트(받은 순서)
    readonly events: ReceivedEvent[]
    // window.fetch 와 같은 것(상대 주소를 서버 주소 기준으로 푼다)
    fetch(url: string, init?: RequestInit): Promise<Response>
    // 조건이 참이 될 때까지 기다린다. 시간이 지나면 what 을 담아 던진다.
    waitFor(what: string, condition: () => boolean | Promise<boolean>, timeoutMs?: number): Promise<void>
    close(): void
}

class StreamEventSource {
    readyState = 0
    onerror: (() => void) | null = null
    private readonly listeners = new Map<string, Array<(event: { data: string }) => void>>()
    private readonly abort = new AbortController()

    constructor(url: string, private readonly send: (url: string, init: RequestInit) => Promise<Response>, private readonly record: (type: string, data: string) => void) {
        void this.run(url)
    }

    addEventListener(type: string, listener: (event: { data: string }) => void): void {
        const list = this.listeners.get(type) ?? []
        list.push(listener)
        this.listeners.set(type, list)
    }

    close(): void {
        this.readyState = 2
        this.abort.abort()
    }

    private async run(url: string): Promise<void> {
        try {
            const res = await this.send(url, { headers: { accept: 'text/event-stream' }, signal: this.abort.signal })
            if (res.status !== 200 || !res.body) {
                this.readyState = 2
                this.onerror?.()
                return
            }
            this.readyState = 1
            const reader = res.body.getReader()
            const decoder = new TextDecoder()
            let buffer = ''
            while (true) {
                const { value, done } = await reader.read()
                if (done) {
                    break
                }
                buffer += decoder.decode(value, { stream: true })
                let index: number
                while ((index = buffer.indexOf('\n\n')) !== -1) {
                    const block = buffer.slice(0, index)
                    buffer = buffer.slice(index + 2)
                    let type = 'message'
                    const data: string[] = []
                    for (const line of block.split('\n')) {
                        if (line.startsWith('event:')) type = line.slice(6).trim()
                        else if (line.startsWith('data:')) data.push(line.slice(5).trim())
                    }
                    if (data.length > 0) {
                        const text = data.join('\n')
                        this.record(type, text)
                        for (const listener of this.listeners.get(type) ?? []) {
                            listener({ data: text })
                        }
                    }
                }
            }
        } catch {
            // 닫았거나 서버가 끊었다
        }
        if (this.readyState !== 2) {
            // 진짜 EventSource 처럼 다시 연결 중인 상태(이 도우미는 다시 연결하지 않는다)
            this.readyState = 0
            this.onerror?.()
        }
    }
}

export async function openRealBrowser(options: { base: string, jar: CookieJar, path?: string }): Promise<RealBrowser> {
    const { base, jar } = options

    const send = async (url: string, init: RequestInit = {}): Promise<Response> => {
        const headers = new Headers(init.headers)
        headers.set('cookie', jar.header())
        headers.set('origin', base)
        let body: any = init.body
        // jsdom 의 File·Blob 은 Node 의 fetch 가 모르는 것이라 바이트로 바꿔 보낸다
        if (body !== undefined && body !== null && typeof body !== 'string' && typeof body.arrayBuffer === 'function' && !(body instanceof Uint8Array)) {
            body = new Uint8Array(await body.arrayBuffer())
        }
        const res = await fetch(new URL(url, base), { ...init, headers, body, redirect: 'manual' })
        jar.collect(res)
        return res
    }

    const page = await send(options.path ?? '/')
    if (page.status !== 200) {
        throw new Error(`첫 문서를 받지 못했다: ${page.status}`)
    }
    const dom = new JSDOM(await page.text(), { url: `${base}${options.path ?? '/'}`, runScripts: 'outside-only', pretendToBeVisual: true })
    const win = dom.window as any
    const events: ReceivedEvent[] = []
    const sources: StreamEventSource[] = []
    win.fetch = (url: string, init?: RequestInit) => send(url, init)
    win.EventSource = function (url: string) {
        const source = new StreamEventSource(url, send, (type, data) => {
            let parsed: unknown = data
            try {
                parsed = JSON.parse(data)
            } catch {
                // 글 그대로 둔다
            }
            events.push({ type, data: parsed })
        })
        sources.push(source)
        return source
    }
    win.open = () => null
    win.scrollTo = () => undefined

    // document.ts 가 정한 순서대로 올린다
    const srcs = Array.from(win.document.querySelectorAll('script[src]') as NodeListOf<HTMLScriptElement>).map((script) => script.getAttribute('src') as string)
    for (const src of srcs) {
        const res = await send(src)
        if (res.status !== 200) {
            throw new Error(`브라우저 JS 를 받지 못했다: ${src} ${res.status}`)
        }
        win.eval(await res.text())
    }

    return {
        win,
        doc: win.document,
        base,
        jar,
        events,
        fetch: send,
        async waitFor(what, condition, timeoutMs = 5000) {
            const started = Date.now()
            while (!(await condition())) {
                if (Date.now() - started > timeoutMs) {
                    throw new Error(`기다리던 것이 오지 않았다: ${what}`)
                }
                await new Promise((resolve) => setTimeout(resolve, 10))
            }
        },
        close() {
            for (const source of sources) {
                source.close()
            }
            win.close()
        },
    }
}
