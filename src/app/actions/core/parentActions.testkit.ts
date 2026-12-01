// 시험 전용: 동작 시험이 함께 쓰는 '부모 동작' 틀. 부모 동작('test/Parent.svelte#...')이 받은 입력을 events 에 적는다.
import type { ActionRegistry } from '../../session/actions'
import type { Session } from '../../session/session'

export interface ParentEvent {
    name: string
    input: unknown
}

// 부모 동작을 등록하고, 받은 입력이 쌓이는 목록과 그 동작을 가리키는 참조 만들기를 돌려준다.
export function registerParentActions(registry: ActionRegistry, names: readonly string[]) {
    const events: ParentEvent[] = []
    for (const name of names) {
        registry.register({ name: `test/Parent.svelte#${name}`, run: ({ input }) => { events.push({ name, input }) } })
    }
    const ref = (name: string, args?: Record<string, unknown>) => ({ name: `test/Parent.svelte#${name}`, ...(args ? { args } : {}) })
    return { events, ref }
}

// 동작을 시작하고 끝나기를 기다리는 도우미.
export function createRunner(registry: ActionRegistry, session: Session) {
    return async (name: string, args: unknown, input: unknown = null) => {
        const result = registry.start(session, name, args, input)
        if (result.status === 'started') {
            await result.done
        }
        return result
    }
}
