// 시험 전용: 모델 고르기 화면 동작 시험이 함께 쓰는 틀. 부모 동작('test/Parent.svelte#...')이 받은 입력을 events 에 적는다.
import type { Database } from '../../../../domain/database'
import { createActionRegistry } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import { createTestSession } from '../../../session/session.testkit'
import { createRunner, registerParentActions } from '../../core/parentActions.testkit'
import { registerUiModelActions } from './index'
import type { ModelRemoteServices } from './modelServices'

export type { ParentEvent } from '../../core/parentActions.testkit'

export function setupModelActions(opts: { db?: Partial<Database>, remote?: Partial<ModelRemoteServices>, register?: (registry: ActionRegistry) => void } = {}) {
    const t = createTestSession()
    const db = { ...t.db, nanogptSubscriptionState: '', ...opts.db } as unknown as Database
    const registry = createActionRegistry({ logger: t.logger })
    const remote: ModelRemoteServices = {
        horde: opts.remote?.horde ?? { getHordeModels: async () => [] },
        nanoGPT: opts.remote?.nanoGPT ?? {
            getNanoGPTBalance: async () => null,
            getNanoGPTSubscription: async () => null,
            getNanoGPTModelProviders: async () => null,
        },
    }
    if (opts.register) {
        opts.register(registry)
    } else {
        registerUiModelActions(registry, { logger: t.logger, getDatabase: () => db, remote })
    }
    const { events, ref } = registerParentActions(registry, ['bind', 'onChange', 'onselect', 'onclick'])
    const changed: string[] = []
    t.session.subscribe((c) => changed.push(...c.names))
    const run = createRunner(registry, t.session)
    return { ...t, db, registry, events, ref, changed, run }
}
