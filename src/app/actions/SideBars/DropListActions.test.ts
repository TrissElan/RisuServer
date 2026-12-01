import { describe, expect, it } from 'vitest'
import { createActionRegistry } from '../../session/actions'
import { createTestSession } from '../../session/session.testkit'
import { registerParentActions } from '../core/parentActions.testkit'
import { DROP_LIST_ACTION, registerDropListActions } from './DropListActions'

function setup() {
    const t = createTestSession()
    const registry = createActionRegistry({ logger: t.logger })
    registerDropListActions(registry, { logger: t.logger })
    const { events, ref } = registerParentActions(registry, ['setList'])
    const run = async (name: string, args: unknown) => {
        const result = registry.start(t.session, name, args, null)
        if (result.status === 'started') {
            await result.done
        }
        return result
    }
    return { t, registry, events, ref, run }
}

describe('DropList moveUp/moveDown', () => {
    it('가운데 항목에서 위를 누르면 앞 항목과 바꾼다(원본 13-28행)', async () => {
        const { events, ref, run } = setup()
        await run(DROP_LIST_ACTION.moveUp, { index: 1, list: ['a', 'b', 'c'], bind: ref('setList') })
        expect(events).toEqual([{ name: 'setList', input: ['b', 'a', 'c'] }])
    })

    it('첫 항목에서 위를 누르면 둘째와 바꾼다(원본의 첫 항목 분기)', async () => {
        const { events, ref, run } = setup()
        await run(DROP_LIST_ACTION.moveUp, { index: 0, list: ['a', 'b', 'c'], bind: ref('setList') })
        expect(events).toEqual([{ name: 'setList', input: ['b', 'a', 'c'] }])
    })

    it('가운데 항목에서 아래를 누르면 뒤 항목과 바꾼다(원본 29-44행)', async () => {
        const { events, ref, run } = setup()
        await run(DROP_LIST_ACTION.moveDown, { index: 1, list: ['a', 'b', 'c'], bind: ref('setList') })
        expect(events).toEqual([{ name: 'setList', input: ['a', 'c', 'b'] }])
    })

    it('마지막 항목에서 아래를 누르면 앞 항목과 바꾼다(원본의 마지막 항목 분기)', async () => {
        const { events, ref, run } = setup()
        await run(DROP_LIST_ACTION.moveDown, { index: 2, list: ['a', 'b', 'c'], bind: ref('setList') })
        expect(events).toEqual([{ name: 'setList', input: ['a', 'c', 'b'] }])
    })

    it('bind 가 없으면 아무것도 부르지 않는다', async () => {
        const { events, run } = setup()
        await run(DROP_LIST_ACTION.moveUp, { index: 1, list: ['a', 'b'], bind: null })
        expect(events).toEqual([])
    })

    it('모양이 틀린 인자는 거절한다', async () => {
        const { t, registry } = setup()
        expect(registry.start(t.session, DROP_LIST_ACTION.moveUp, { index: -1, list: ['a'], bind: null }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(registry.start(t.session, DROP_LIST_ACTION.moveUp, { index: 0, list: [1], bind: null }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(registry.start(t.session, DROP_LIST_ACTION.moveUp, { index: 0, list: ['a'], bind: { name: 3 } }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
    })
})
