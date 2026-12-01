import { describe, expect, it } from 'vitest'
import { CHECK_INPUT_ACTION } from './CheckInputActions'
import { setupGuiActions } from './guiActions.testkit'

describe('CheckInput change 동작', () => {
    it('bind 를 먼저, 이어서 onChange 를 같은 값으로 부른다(원본 CheckInput.svelte:41-45)', async () => {
        const t = setupGuiActions()
        await t.run(CHECK_INPUT_ACTION.change, { bind: t.ref('bind'), onChange: t.ref('onChange') }, true)
        await t.run(CHECK_INPUT_ACTION.change, { bind: t.ref('bind'), onChange: t.ref('onChange') }, false)
        expect(t.events).toEqual([
            { name: 'bind', input: true }, { name: 'onChange', input: true },
            { name: 'bind', input: false }, { name: 'onChange', input: false },
        ])
    })

    it('bind 나 onChange 가 없으면 있는 것만 부른다', async () => {
        const t = setupGuiActions()
        await t.run(CHECK_INPUT_ACTION.change, { bind: null, onChange: t.ref('onChange') }, true)
        await t.run(CHECK_INPUT_ACTION.change, { bind: t.ref('bind'), onChange: null }, true)
        expect(t.events).toEqual([{ name: 'onChange', input: true }, { name: 'bind', input: true }])
    })

    it('부모 동작의 인자를 그대로 넘긴다', async () => {
        const t = setupGuiActions()
        let seen: unknown = null
        t.registry.register({ name: 'test/Parent.svelte#args', run: ({ args }) => { seen = args } })
        await t.run(CHECK_INPUT_ACTION.change, { bind: t.ref('args', { id: 7 }), onChange: null }, true)
        expect(seen).toEqual({ id: 7 })
    })

    it('참/거짓이 아닌 입력과 모양이 틀린 인자는 거절한다', async () => {
        const t = setupGuiActions()
        expect(t.start(CHECK_INPUT_ACTION.change, { bind: null, onChange: null }, 'yes')).toEqual({ status: 'rejected', reason: 'invalid_input' })
        expect(t.start(CHECK_INPUT_ACTION.change, 'x', true)).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(t.start(CHECK_INPUT_ACTION.change, { bind: { name: 3 } }, true)).toEqual({ status: 'rejected', reason: 'invalid_args' })
    })

    it('부모 동작이 거절되면 서버 기록에 남기고 끝낸다', async () => {
        const t = setupGuiActions()
        await t.run(CHECK_INPUT_ACTION.change, { bind: { name: 'test/Nothing.svelte#x' }, onChange: t.ref('onChange') }, true)
        expect(t.logger.errors.length).toBe(1)
        expect(t.events).toEqual([{ name: 'onChange', input: true }])
    })
})
