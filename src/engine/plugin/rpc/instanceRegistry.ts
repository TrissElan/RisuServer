import type { RemoteRef } from './refs'

// 샌드박스에 원격 참조로 내보낸 객체를 번호로 붙들어 두는 곳.
// 원본: reference/src/ts/plugins/apiV3/factory.ts:468-469 (instanceRegistry, refIdCounter), 548-550, 634-639, 852-853, 968
export class InstanceRegistry {
    private readonly instances = new Map<string, any>()
    private refIdCounter = 0

    // 원본: reference/src/ts/plugins/apiV3/factory.ts:548-550
    register(value: any): RemoteRef {
        const id = 'ref_' + (++this.refIdCounter)
        this.instances.set(id, value)
        return { __type: 'REMOTE_REF', id }
    }

    get(id: string): any {
        return this.instances.get(id)
    }

    // 원본: reference/src/ts/plugins/apiV3/factory.ts:852-853
    delete(id: string): void {
        this.instances.delete(id)
    }

    // 원본: reference/src/ts/plugins/apiV3/factory.ts:968
    clear(): void {
        this.instances.clear()
    }
}
