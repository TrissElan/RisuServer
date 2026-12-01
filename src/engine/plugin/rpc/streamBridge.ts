import type { IdGenerator } from '../../../ports/id'
import type { RpcMessage } from '../../../ports/pluginSandbox'

// 스트림을 샌드박스와 주고받는다.
// 원본은 ReadableStream 하나마다 MessageChannel 을 만들어 포트를 넘겼다. 서버판은 스트림 번호(streamId)로 가리키고
// STREAM_PULL(조각 요청), STREAM_CANCEL(취소), STREAM_CHUNK(조각, 끝, 오류 끝) 메시지를 주고받는다(src/ports/pluginSandbox.ts).
// 원본: reference/src/ts/plugins/apiV3/factory.ts:476-479, 660-797

type Cleanup = (error?: Error) => void

interface StreamSource {
    pull(): void
    cancel(): void
}

// 원본: reference/src/ts/plugins/apiV3/factory.ts:476-479, 660-797
export class StreamBridge {
    // 내가 보내는 스트림(상대가 pull, cancel 한다)
    private readonly sources = new Map<string, StreamSource>()
    // 내가 받는 스트림(상대가 chunk 를 보낸다)
    private readonly sinks = new Map<string, (chunk: RpcMessage) => void>()
    // 원본: factory.ts:476-479 — 샌드박스가 없어지면 진행 중인 스트림을 정리하기 위한 것
    private readonly activeStreamCleanups = new Set<Cleanup>()

    constructor(
        private readonly send: (message: RpcMessage) => void,
        private readonly ids: IdGenerator,
    ) {}

    // 원본: reference/src/ts/plugins/apiV3/factory.ts:660-730 (replaceStreamsWithPorts). 포트 목록은 없다.
    replaceStreamsWithPorts(obj: any): { result: any; cleanups: Cleanup[] } {
        const cleanups: Cleanup[] = []
        if (!obj || typeof obj !== 'object') return { result: obj, cleanups }

        const replace = (val: any): any => {
            if (!(val instanceof ReadableStream)) return val

            const streamId = 'stream_' + this.ids.uuid()

            const reader = val.getReader()
            let credits = 0
            let reading = false
            let finished = false

            const finish = () => {
                finished = true
                this.sources.delete(streamId)
                this.activeStreamCleanups.delete(cleanup)
            }

            const cleanup = () => {
                reader.cancel().catch(() => {})
                finish()
            }
            this.activeStreamCleanups.add(cleanup)
            cleanups.push(cleanup)

            const pump = async () => {
                if (reading || finished) return
                reading = true
                try {
                    while (credits > 0 && !finished) {
                        credits--
                        const { done, value } = await reader.read()
                        if (finished) return
                        if (done) { this.send({ type: 'STREAM_CHUNK', streamId, done: true }); finish(); return }
                        this.send({ type: 'STREAM_CHUNK', streamId, done: false, value })
                    }
                } catch (e: any) {
                    try { this.send({ type: 'STREAM_CHUNK', streamId, done: true, error: e.message }) } catch (_) {}
                    finish()
                } finally {
                    reading = false
                }
            }

            this.sources.set(streamId, {
                pull: () => {
                    credits++
                    pump()
                },
                cancel: () => {
                    reader.cancel()
                    finish()
                },
            })

            return { __type: 'STREAM_PORT', streamId }
        }

        if (obj instanceof ReadableStream) return { result: replace(obj), cleanups }
        if (obj.constructor === Object) {
            const out: any = {}
            for (const k of Object.keys(obj)) out[k] = replace(obj[k])
            return { result: out, cleanups }
        }

        return { result: obj, cleanups }
    }

    // 원본: reference/src/ts/plugins/apiV3/factory.ts:732-790 (reconstructStreamsFromPorts)
    reconstructStreamsFromPorts(obj: any): any {
        if (!obj || typeof obj !== 'object') return obj

        const reconstruct = (val: any): any => {
            if (val?.__type !== 'STREAM_PORT' || typeof val.streamId !== 'string') return val

            const streamId: string = val.streamId

            const cleanups = this.activeStreamCleanups
            const sinks = this.sinks
            const send = this.send
            let cleanup: Cleanup | null = null
            const unregister = () => {
                if (cleanup) {
                    cleanups.delete(cleanup)
                    cleanup = null
                }
            }

            return new ReadableStream({
                start(controller) {
                    sinks.set(streamId, (e: RpcMessage) => {
                        if (e.done) {
                            if (e.error) controller.error(new Error(e.error))
                            else controller.close()
                            sinks.delete(streamId)
                            unregister()
                        } else {
                            controller.enqueue(e.value)
                        }
                    })
                    cleanup = (error?: Error) => {
                        controller.error(error ?? new Error('Sandbox terminated'))
                        sinks.delete(streamId)
                    }
                    cleanups.add(cleanup)
                },
                pull() {
                    send({ type: 'STREAM_PULL', streamId })
                },
                cancel() {
                    send({ type: 'STREAM_CANCEL', streamId })
                    sinks.delete(streamId)
                    unregister()
                },
            })
        }

        if (obj.__type === 'STREAM_PORT') return reconstruct(obj)
        if (obj.constructor === Object) {
            const out: any = {}
            for (const k of Object.keys(obj)) out[k] = reconstruct(obj[k])
            return out
        }

        return obj
    }

    // 샌드박스가 보낸 STREAM_* 메시지를 맞는 스트림에 전한다. 이 메시지가 아니면 false.
    // 원본에서는 MessagePort 의 onmessage 가 하던 일이다(factory.ts:709-717, 752-762).
    handleMessage(message: RpcMessage): boolean {
        if (message.type === 'STREAM_PULL') {
            this.sources.get(message.streamId!)?.pull()
            return true
        }
        if (message.type === 'STREAM_CANCEL') {
            this.sources.get(message.streamId!)?.cancel()
            return true
        }
        if (message.type === 'STREAM_CHUNK') {
            this.sinks.get(message.streamId!)?.(message)
            return true
        }
        return false
    }

    // 원본: reference/src/ts/plugins/apiV3/factory.ts:792-797 (closeActiveStreams)
    // 받던 스트림은 error 로 끝낸다(없으면 원본 글 'Sandbox terminated'). 샌드박스가 스스로 끝났을 때는 'Sandbox exited: ...' 가 온다.
    closeActiveStreams(error?: Error): void {
        for (const cleanup of [...this.activeStreamCleanups]) {
            try { cleanup(error) } catch (_) {}
        }
        this.activeStreamCleanups.clear()
    }
}
