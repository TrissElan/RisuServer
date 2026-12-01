import type { IdGenerator } from '../../../ports/id'
import type { RpcMessage } from '../../../ports/pluginSandbox'
import type { AbortSignalRef, CallbackRef } from './refs'

interface PendingCallback {
    resolve: (value: any) => void
    reject: (reason: any) => void
}

// 샌드박스 안의 함수(콜백)를 본체에서 부를 수 있는 함수로 감싼다.
// 원본: reference/src/ts/plugins/apiV3/factory.ts:472-474 (callbackWrapperCache, pendingCallbacks), 582-631, 825-839
export class CallbackBridge {
    private readonly wrapperCache = new Map<string, Function>()
    private readonly pendingCallbacks = new Map<string, PendingCallback>()
    private closedError: Error | null = null

    constructor(
        private readonly send: (message: RpcMessage) => void,
        private readonly ids: IdGenerator,
        // 본체의 값을 샌드박스로 보낼 모양으로 바꾸는 함수(원본 this.serialize)
        private readonly serialize: (value: any) => any,
    ) {}

    // 원본: reference/src/ts/plugins/apiV3/factory.ts:582-631
    wrapperFor(cbRef: CallbackRef): Function {
        const cached = this.wrapperCache.get(cbRef.id)
        if (cached) return cached

        const wrapper = async (...innerArgs: any[]) => {
            // 샌드박스가 끝난 뒤의 호출은 보내지도, 기다리지도 않고 바로 거부한다.
            if (this.closedError) return Promise.reject(new Error(this.closedError.message))
            return new Promise((resolve, reject) => {
                const reqId = 'cb_req_' + this.ids.uuid()
                this.pendingCallbacks.set(reqId, { resolve, reject })

                // AbortSignal cannot be structured-cloned for postMessage.
                // Convert to a serializable ref and forward abort events
                // via a separate ABORT_SIGNAL message.
                const sanitizedArgs = innerArgs.map(arg => {
                    if (arg instanceof AbortSignal) {
                        const abortId = 'abort_' + this.ids.uuid()
                        const ref: AbortSignalRef = {
                            __type: 'ABORT_SIGNAL_REF',
                            abortId,
                            aborted: arg.aborted,
                        }
                        if (!arg.aborted) {
                            arg.addEventListener('abort', () => {
                                try {
                                    this.send({ type: 'ABORT_SIGNAL', abortId })
                                } catch (_) { /* sandbox already gone */ }
                            }, { once: true })
                        }
                        return ref
                    }
                    return this.serialize(arg)
                })

                this.send({
                    type: 'INVOKE_CALLBACK',
                    id: cbRef.id,
                    reqId,
                    args: sanitizedArgs,
                })
            })
        }
        this.wrapperCache.set(cbRef.id, wrapper)
        return wrapper
    }

    // CALLBACK_RETURN 메시지를 기다리던 호출에 전한다. 원본: reference/src/ts/plugins/apiV3/factory.ts:825-839
    handleReturn(message: RpcMessage, reconstructStreams: (result: any) => any): void {
        const req = this.pendingCallbacks.get(message.reqId!)
        if (req) {
            if (message.error) req.reject(new Error(message.error))
            else {
                try {
                    req.resolve(reconstructStreams(message.result))
                } catch (e) {
                    req.reject(e)
                }
            }
            this.pendingCallbacks.delete(message.reqId!)
        }
    }

    // 원본: 없음 — AGENTS.md 플러그인 절(끝난 플러그인의 콜백은 바로 오류). 원본 factory.ts:959-972 는 pendingCallbacks 를 비우기만 했다
    close(error: Error): void {
        this.closedError = error
        const pending = [...this.pendingCallbacks.values()]
        this.pendingCallbacks.clear()
        this.wrapperCache.clear()
        for (const req of pending) req.reject(error)
    }
}
