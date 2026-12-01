import { describe, expect, it } from 'vitest'
import { setupGuiActions } from './guiActions.testkit'
import { SIDE_BAR_ARROW_ACTION } from './SideBarArrowActions'

describe('SideBarArrow 동작', () => {
    it('close: sideBarClosing 을 참으로(원본 9행)', async () => {
        const t = setupGuiActions()
        await t.run(SIDE_BAR_ARROW_ACTION.close, null)
        expect(t.session.stores.sideBarClosing.get()).toBe(true)
        expect(t.session.stores.sideBarStore.get()).toBe(true) // 1280 폭이라 처음부터 열려 있다
    })

    it('open: sideBarClosing 을 거짓으로, sideBarStore 를 참으로(원본 13-15행)', async () => {
        const t = setupGuiActions()
        t.session.stores.sideBarStore.set(false)
        t.session.stores.sideBarClosing.set(true)
        await t.run(SIDE_BAR_ARROW_ACTION.open, null)
        expect(t.session.stores.sideBarClosing.get()).toBe(false)
        expect(t.session.stores.sideBarStore.get()).toBe(true)
    })

    it('인자가 있으면 거절한다', () => {
        const t = setupGuiActions()
        expect(t.start(SIDE_BAR_ARROW_ACTION.close, { a: 1 }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(t.start(SIDE_BAR_ARROW_ACTION.open, null, 1)).toEqual({ status: 'rejected', reason: 'invalid_input' })
    })
})
