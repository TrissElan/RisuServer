import type { CallbackBridge } from './callbackBridge'
import type { InstanceRegistry } from './instanceRegistry'
import type { AbortSignalRef, CallbackRef, RemoteRef } from './refs'

// 샌드박스가 보낸 호출 인자를 본체의 값으로 되돌린다(콜백 → 함수, 원격 참조 → 객체, 중단 신호 참조 → AbortSignal).
// 원본: reference/src/ts/plugins/apiV3/factory.ts:470 (abortControllers), 580-658 (deserializeArgs), 841-848, 900
export class ArgDecoder {
    private readonly abortControllers = new Map<string, AbortController>()

    constructor(
        private readonly callbacks: CallbackBridge,
        private readonly registry: InstanceRegistry,
    ) {}

    // 원본: reference/src/ts/plugins/apiV3/factory.ts:580-658
    decode(args: any[], usedAbortIds?: string[]): any[] {
        return args.map(arg => {
            if (arg && arg.__type === 'CALLBACK_REF') {
                return this.callbacks.wrapperFor(arg as CallbackRef)
            }
            if (arg && arg.__type === 'REMOTE_REF') {
                const remoteRef = arg as RemoteRef
                const instance = this.registry.get(remoteRef.id)
                if (instance) {
                    return instance
                }
                throw new Error('Instance not found or released')
            }
            if (arg && typeof arg === 'object' && arg.constructor === Object) {
                let out: any = null
                for (const [key, val] of Object.entries<any>(arg)) {
                    if (val && val.__type === 'ABORT_SIGNAL_REF') {
                        if (!out) out = { ...arg }
                        const abortRef = val as AbortSignalRef, controller = new AbortController()

                        if (abortRef.aborted) controller.abort()
                        else this.abortControllers.set(abortRef.abortId, controller)

                        usedAbortIds?.push(abortRef.abortId)
                        out[key] = controller.signal
                    }
                }
                if (out) return out
            }
            return arg
        })
    }

    // 샌드박스가 ABORT_SIGNAL 을 보냈을 때. 원본: reference/src/ts/plugins/apiV3/factory.ts:841-848
    abort(abortId: string): void {
        const controller = this.abortControllers.get(abortId)
        if (controller) {
            controller.abort()
            this.abortControllers.delete(abortId)
        }
    }

    // 호출이 끝나면 그 호출에서 만든 중단 신호 등록을 지운다. 원본: reference/src/ts/plugins/apiV3/factory.ts:900
    forget(abortIds: string[]): void {
        for (const id of abortIds) this.abortControllers.delete(id)
    }

    // 원본: reference/src/ts/plugins/apiV3/factory.ts:970
    clear(): void {
        this.abortControllers.clear()
    }
}
