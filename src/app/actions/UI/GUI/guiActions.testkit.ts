// 시험 전용: UI/GUI 위젯 동작 시험이 함께 쓰는 틀. 부모 동작('test/Parent.svelte#...')이 받은 입력을 events 에 적는다.
import { createTestSession } from '../../../session/session.testkit'
import { createActionRegistry } from '../../../session/actions'
import type { ActionRegistry } from '../../../session/actions'
import { createRunner, registerParentActions } from '../../core/parentActions.testkit'
import { registerUiGuiActions } from './index'

export type { ParentEvent } from '../../core/parentActions.testkit'

export function setupGuiActions(registerOnly?: (registry: ActionRegistry, logger: ReturnType<typeof createTestSession>['logger']) => void) {
    const t = createTestSession()
    const registry = createActionRegistry({ logger: t.logger })
    if (registerOnly) {
        registerOnly(registry, t.logger)
    } else {
        registerUiGuiActions(registry, { logger: t.logger })
    }
    const { events, ref } = registerParentActions(registry, ['bind', 'onChange', 'onchange', 'onInput', 'set'])
    const start = (name: string, args: unknown, input: unknown) => registry.start(t.session, name, args, input)
    const run = createRunner(registry, t.session)
    return { ...t, registry, events, ref, start, run }
}
