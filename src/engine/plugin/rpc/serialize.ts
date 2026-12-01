import type { InstanceRegistry } from './instanceRegistry'
import type { RemoteRef } from './refs'

// 본체의 값을 샌드박스로 보낼 모양으로 바꾼다.
// 원본: reference/src/ts/plugins/apiV3/factory.ts:538-577 (SandboxHost.serialize)
export function serializeValue(val: any, registry: InstanceRegistry): any {
    if (
        val &&
        (typeof val === 'object' || typeof val === 'function') &&
        val.__classType === 'REMOTE_REQUIRED'
    ) {
        if (val === null) return null
        if (Array.isArray(val)) return val

        return registry.register(val) as RemoteRef
    }

    if (val instanceof Response) {
        return {
            __type: 'CALLBACK_STREAMS',
            __specialType: 'Response',
            value: val.body,
            init: {
                status: val.status,
                statusText: val.statusText,
                headers: Array.from((val.headers as unknown as { entries(): Iterable<[string, string]> }).entries()),
            },
        }
    }

    if (
        val instanceof WritableStream
        || val instanceof TransformStream
    ) {
        return {
            __type: 'CALLBACK_STREAMS',
            __specialType: 'none',
            value: val,
        }
    }
    return val
}
