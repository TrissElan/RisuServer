import { describe, expect, it } from 'vitest'
import { setupGuiActions } from './guiActions.testkit'
import { SEGMENTED_CONTROL_ACTION } from './SegmentedControlActions'

describe('SegmentedControl select 동작(handleSelect)', () => {
    it('단추의 value 를 부모의 bind 에 준다(글, 숫자, 0)', async () => {
        const t = setupGuiActions()
        for (const value of ['card', 3, 0, '']) {
            await t.run(SEGMENTED_CONTROL_ACTION.select, { bind: t.ref('bind'), value })
        }
        expect(t.events.map((e) => e.input)).toEqual(['card', 3, 0, ''])
    })

    it('bind 가 없으면 아무것도 하지 않는다', async () => {
        const t = setupGuiActions()
        await t.run(SEGMENTED_CONTROL_ACTION.select, { bind: null, value: 'x' })
        expect(t.events).toEqual([])
    })

    it('value 가 글이나 숫자가 아니면 거절한다', () => {
        const t = setupGuiActions()
        expect(t.start(SEGMENTED_CONTROL_ACTION.select, { bind: null, value: null }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(t.start(SEGMENTED_CONTROL_ACTION.select, { bind: null }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
    })
})
