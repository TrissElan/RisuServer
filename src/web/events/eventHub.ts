// 서버 -> 브라우저 이벤트 줄(Server-Sent Events). 세션마다 연결 여러 개(탭)를 들고 있다.
import type { ServerResponse } from 'node:http'

// 한 연결에 쌓인 쓰지 못한 바이트가 이보다 많으면 그 연결을 끊는다(브라우저가 받지 않고 있다).
const MAX_BUFFERED_BYTES = 16 * 1024 * 1024

export interface EventStream {
    readonly sessionId: string
    readonly res: ServerResponse
}

export interface EventHub {
    // 응답을 이벤트 줄로 바꾸고 연결로 등록한다.
    connect(sessionId: string, res: ServerResponse): EventStream
    // 세션의 모든 연결(except 는 뺀다)에 보낸다. 보낸 연결 수를 돌려준다.
    send(sessionId: string, event: string, data: unknown, except?: EventStream): number
    sendTo(stream: EventStream, event: string, data: unknown): void
    count(sessionId: string): number
    sessionIds(): string[]
    // 모든 연결에 빈 줄(주석)을 보내 끊긴 연결을 알아차리게 한다.
    heartbeat(): void
    // 세션의 연결을 모두 끝낸다.
    closeSession(sessionId: string): void
    closeAll(): void
}

export function createEventHub(deps: { onDisconnect: (sessionId: string, remaining: number) => void }): EventHub {
    const streams = new Map<string, Set<EventStream>>()

    function write(stream: EventStream, text: string): void {
        const res = stream.res
        if (res.destroyed || res.writableEnded) {
            return
        }
        if (res.writableLength > MAX_BUFFERED_BYTES) {
            res.destroy()
            return
        }
        res.write(text)
    }

    function frame(event: string, data: unknown): string {
        // JSON 은 줄바꿈을 포함하지 않으므로 data 한 줄이다.
        return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`
    }

    return {
        connect(sessionId, res) {
            res.writeHead(200, {
                'content-type': 'text/event-stream; charset=utf-8',
                'cache-control': 'no-store, no-transform',
                'x-accel-buffering': 'no',
                'x-content-type-options': 'nosniff',
            })
            res.socket?.setTimeout(0)
            res.socket?.setNoDelay(true)
            const stream: EventStream = { sessionId, res }
            let set = streams.get(sessionId)
            if (!set) {
                set = new Set()
                streams.set(sessionId, set)
            }
            set.add(stream)
            res.on('close', () => {
                const current = streams.get(sessionId)
                if (!current?.delete(stream)) {
                    return
                }
                if (current.size === 0) {
                    streams.delete(sessionId)
                }
                deps.onDisconnect(sessionId, current.size)
            })
            res.write(': connected\n\n')
            return stream
        },
        send(sessionId, event, data, except) {
            const set = streams.get(sessionId)
            if (!set) {
                return 0
            }
            const text = frame(event, data)
            let sent = 0
            for (const stream of [...set]) {
                if (stream === except) {
                    continue
                }
                write(stream, text)
                sent++
            }
            return sent
        },
        sendTo(stream, event, data) {
            write(stream, frame(event, data))
        },
        count: (sessionId) => streams.get(sessionId)?.size ?? 0,
        sessionIds: () => [...streams.keys()],
        heartbeat() {
            for (const set of streams.values()) {
                for (const stream of set) {
                    write(stream, ': hb\n\n')
                }
            }
        },
        closeSession(sessionId) {
            const set = streams.get(sessionId)
            if (!set) {
                return
            }
            for (const stream of [...set]) {
                stream.res.end()
            }
        },
        closeAll() {
            for (const set of [...streams.values()]) {
                for (const stream of [...set]) {
                    stream.res.end()
                }
            }
        },
    }
}
