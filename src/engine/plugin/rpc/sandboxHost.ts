import type { IdGenerator } from '../../../ports/id'
import type { Logger } from '../../../ports/logger'
import type {
    PluginSandbox,
    PluginSandboxLauncher,
    RpcMessage,
    SandboxLogLevel,
} from '../../../ports/pluginSandbox'
import { ArgDecoder } from './argDecoder'
import { CallbackBridge } from './callbackBridge'
import { InstanceRegistry } from './instanceRegistry'
import { serializeValue } from './serialize'
import { StreamBridge } from './streamBridge'

export interface SandboxHostDeps {
    // 샌드박스를 띄우는 곳(원본 iframe 을 만들던 자리)
    launcher: PluginSandboxLauncher
    ids: IdGenerator
    // 원본이 console 로 찍던 것(호출·응답 기록, 전달 실패)과 샌드박스 안의 console 출력을 남긴다. 없으면 남기지 않는다.
    logger?: Logger
    // 샌드박스가 스스로 끝났을 때(죽음, 응답 없음). terminate() 를 부른 경우에는 부르지 않는다.
    onExit?: (reason: string) => void
}

// 원본: reference/src/ts/plugins/apiV3/factory.ts:462-973 (SandboxHost) 의 본체 쪽 로직.
// 원본의 iframe 만들기, CSP, DOM 에 붙이기는 옮기지 않는다. 샌드박스와는 PluginSandbox 포트로만 말한다.
export class SandboxHost {
    private sandbox: PluginSandbox | null = null
    private terminated = false
    private readonly registry = new InstanceRegistry()
    private readonly streams: StreamBridge
    private readonly callbacks: CallbackBridge
    private readonly args: ArgDecoder
    private readonly pendingExecs = new Map<string, { resolve: (value: any) => void; reject: (reason: any) => void }>()

    // apiFactory: 플러그인이 CALL_ROOT 로 부르는 API 표(원본 constructor(apiFactory))
    constructor(private readonly apiFactory: any, private readonly deps: SandboxHostDeps) {
        const send = (message: RpcMessage) => this.sandbox?.postMessage(message)
        this.streams = new StreamBridge(send, deps.ids)
        this.callbacks = new CallbackBridge(send, deps.ids, (value) => serializeValue(value, this.registry))
        this.args = new ArgDecoder(this.callbacks, this.registry)
    }

    // 원본: reference/src/ts/plugins/apiV3/factory.ts:485-511
    public executeInIframe(code: string): Promise<any> {
        return new Promise((resolve, reject) => {
            if (!this.sandbox) {
                reject(new Error('Sandbox is not running'))
                return
            }
            const reqId = 'exec_' + this.deps.ids.uuid()
            this.pendingExecs.set(reqId, { resolve, reject })
            this.sandbox.postMessage({
                type: 'EXECUTE_CODE',
                reqId,
                code,
            })
        })
    }

    // 원본 run(container, userCode) 에서 iframe 을 만들고 붙이는 부분을 뺀 것. 샌드박스를 띄우고 플러그인 코드를 싣는다.
    // 돌려주는 함수는 terminate() 와 같다(원본: factory.ts:954-956).
    public run(userCode: string): () => void {
        if (this.sandbox || this.terminated) throw new Error('Sandbox host is already used')

        this.sandbox = this.deps.launcher.launch({
            code: userCode,
            onMessage: (message) => {
                void this.handleMessage(message).catch((e) => this.deps.logger?.error('Failed to handle sandbox message:', e))
            },
            onExit: (reason) => this.handleExit(reason),
            onLog: (level, args) => this.logFromSandbox(level, args),
        })

        return () => {
            this.terminate()
        }
    }

    // 원본: reference/src/ts/plugins/apiV3/factory.ts:959-972
    public terminate() {
        // 이미 끝났으면(terminate 를 이미 불렀거나 스스로 끝났으면) 다시 정리하지 않는다. 스스로 끝난 뒤의 거부 글('Sandbox exited: ...')을 지키기 위해서다.
        if (this.terminated) return
        const sandbox = this.sandbox
        this.sandbox = null
        this.terminated = true
        sandbox?.terminate()
        this.cleanup(new Error('Sandbox terminated'))
    }

    // 샌드박스가 스스로 끝났을 때. 걸려 있던 호출을 오류로 끝내고 정리한다.
    private handleExit(reason: string) {
        if (!this.sandbox) return
        this.sandbox = null
        this.terminated = true
        this.cleanup(new Error('Sandbox exited: ' + reason))
        this.deps.onExit?.(reason)
    }

    // terminate 때의 정리(원본 factory.ts:967-971)에, 걸려 있는 호출을 오류로 끝내는 것을 더했다.
    private cleanup(error: Error) {
        this.streams.closeActiveStreams(error)
        this.registry.clear()
        this.callbacks.close(error)
        this.args.clear()
        const execs = [...this.pendingExecs.values()]
        this.pendingExecs.clear()
        for (const exec of execs) exec.reject(error)
    }

    private logFromSandbox(level: SandboxLogLevel, args: string[]) {
        const logger = this.deps.logger
        if (!logger) return
        if (level === 'log') logger.info('[plugin]', ...args)
        else logger[level]('[plugin]', ...args)
    }

    // 원본: reference/src/ts/plugins/apiV3/factory.ts:820-919 (messageHandler)
    private async handleMessage(data: RpcMessage): Promise<void> {
        if (!this.sandbox) return

        if (data.type === 'CALLBACK_RETURN') {
            this.callbacks.handleReturn(data, (result) => this.streams.reconstructStreamsFromPorts(result))
            return
        }

        if (data.type === 'ABORT_SIGNAL') {
            this.args.abort(data.abortId!)
            return
        }

        if (data.type === 'RELEASE_INSTANCE') {
            if (data.id) this.registry.delete(data.id!)
            if (Array.isArray(data.ids)) for (const id of data.ids) this.registry.delete(id)
            return
        }

        if (data.type === 'EXEC_RESULT') {
            // 원본: reference/src/ts/plugins/apiV3/factory.ts:489-501
            const exec = this.pendingExecs.get(data.reqId!)
            if (exec) {
                this.pendingExecs.delete(data.reqId!)
                if (data.error) {
                    exec.reject(new Error(data.error))
                } else {
                    exec.resolve(data.result)
                }
            }
            return
        }

        if (this.streams.handleMessage(data)) return

        if (data.type === 'CALL_ROOT' || data.type === 'CALL_INSTANCE') {
            const response: RpcMessage = { type: 'RESPONSE', reqId: data.reqId }
            const usedAbortIds: string[] = []
            let streamCleanups: (() => void)[] = []

            const rollbackStreams = () => {
                for (const cleanup of streamCleanups) {
                    try { cleanup() } catch (_) {}
                }
                streamCleanups = []
            }

            try {

                const args = this.args.decode(data.args || [], usedAbortIds)
                let result: any


                if (data.type === 'CALL_ROOT') {
                    const fn = this.apiFactory[data.method!]
                    if (typeof fn !== 'function') throw new Error(`API method ${data.method} not found`)
                    result = await fn(...args)
                } else {
                    const instance = this.registry.get(data.id!)
                    if (!instance) throw new Error('Instance not found or released')
                    if (typeof instance[data.method!] !== 'function') throw new Error(`Method ${data.method} missing on instance`)
                    result = await instance[data.method!](...args)
                }


                response.result = serializeValue(result, this.registry)
                const { result: streamResult, cleanups } = this.streams.replaceStreamsWithPorts(response.result)
                response.result = streamResult
                streamCleanups = cleanups

            } catch (err: any) {
                rollbackStreams()
                delete response.result
                response.error = err?.message || String(err || 'Host execution error')
            } finally {
                this.args.forget(usedAbortIds)
            }

            // 응답을 보내기 전에 샌드박스가 없어졌으면(원본에서는 iframe 이 이미 떼어진 때) 만든 스트림을 정리한다.
            if (!this.sandbox) rollbackStreams()
            this.deps.logger?.debug('Original request:', data)
            this.deps.logger?.debug('Original response:', response)
            try {
                this.sandbox?.postMessage(response)
            } catch (error) {
                rollbackStreams()
                try {
                    this.sandbox?.postMessage({
                        type: 'RESPONSE',
                        reqId: data.reqId,
                        error: 'Failed to post message to iframe: ' + ((error as any)?.message || String(error || 'Unknown error')),
                    })
                } catch (_) {}
                this.deps.logger?.error('Failed to post message to iframe:', error)
            }
        }
    }
}
