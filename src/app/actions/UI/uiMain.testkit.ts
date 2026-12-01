// 시험 전용: UI 폴더 바로 아래 컴포넌트 동작 시험이 함께 쓰는 틀.
import type { Database } from '../../../domain/database'
import { createActionRegistry } from '../../session/actions'
import type { ActionRegistry } from '../../session/actions'
import { createTestSession } from '../../session/session.testkit'
import { createRunner, registerParentActions } from '../core/parentActions.testkit'
import { registerUiMainActions } from './index'

export type { ParentEvent } from '../core/parentActions.testkit'

export function setupUiMainActions(opts: { db?: Partial<Database>, random?: () => number, sleep?: (ms: number) => Promise<void>, register?: (registry: ActionRegistry) => void } = {}) {
    const t = createTestSession()
    const db = { ...t.db, promptTemplate: [], promptSettings: {}, ...opts.db } as unknown as Database
    const registry = createActionRegistry({ logger: t.logger })
    if (opts.register) {
        opts.register(registry)
    } else {
        registerUiMainActions(registry, {
            logger: t.logger,
            getDatabase: () => db,
            random: { random: opts.random ?? (() => 0.5) },
            sleep: opts.sleep ?? (() => new Promise<void>(() => {})),
        })
    }
    const { events, ref } = registerParentActions(registry, ['bindOpened', 'bindDragged', 'bindDragOver', 'onDrop'])
    const changed: string[] = []
    t.session.subscribe((c) => changed.push(...c.names))
    const run = createRunner(registry, t.session)
    return { ...t, db, registry, events, ref, changed, run }
}
