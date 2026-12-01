import { describe, expect, it } from 'vitest'
import { setupGuiActions } from './guiActions.testkit'
import { OPTIONAL_INPUT_ACTION } from './OptionalInputActions'

describe('OptionalInput toggleNull 동작(원본 25-40행)', () => {
    const args = (t: ReturnType<typeof setupGuiActions>, extra: Record<string, unknown>) => ({ bind: t.ref('bind'), numberMode: false, boolMode: false, isNull: true, ...extra })

    it('값이 없으면 numberMode 는 0, boolMode 는 false, 아니면 빈 글', async () => {
        const t = setupGuiActions()
        await t.run(OPTIONAL_INPUT_ACTION.toggleNull, args(t, { numberMode: true }), true)
        await t.run(OPTIONAL_INPUT_ACTION.toggleNull, args(t, { boolMode: true }), true)
        await t.run(OPTIONAL_INPUT_ACTION.toggleNull, args(t, {}), true)
        expect(t.events.map((e) => e.input)).toEqual([0, false, ''])
    })

    it('numberMode 가 boolMode 보다 먼저이다', async () => {
        const t = setupGuiActions()
        await t.run(OPTIONAL_INPUT_ACTION.toggleNull, args(t, { numberMode: true, boolMode: true }), true)
        expect(t.events.map((e) => e.input)).toEqual([0])
    })

    it('값이 있으면 null 로', async () => {
        const t = setupGuiActions()
        await t.run(OPTIONAL_INPUT_ACTION.toggleNull, args(t, { isNull: false, numberMode: true }), false)
        expect(t.events).toEqual([{ name: 'bind', input: null }])
    })

    it('인자가 틀리면 거절한다', () => {
        const t = setupGuiActions()
        expect(t.start(OPTIONAL_INPUT_ACTION.toggleNull, { bind: null }, true)).toEqual({ status: 'rejected', reason: 'invalid_args' })
    })
})

describe('OptionalInput valToggle 동작(원본 18-20행)', () => {
    it('그릴 때의 값을 뒤집어 bind 에 준다', async () => {
        const t = setupGuiActions()
        await t.run(OPTIONAL_INPUT_ACTION.valToggle, { bind: t.ref('bind'), value: true })
        await t.run(OPTIONAL_INPUT_ACTION.valToggle, { bind: t.ref('bind'), value: false })
        expect(t.events.map((e) => e.input)).toEqual([false, true])
    })

    it('불리언이 아닌 값은 거절한다', () => {
        const t = setupGuiActions()
        expect(t.start(OPTIONAL_INPUT_ACTION.valToggle, { bind: null, value: 'x' }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
    })
})
