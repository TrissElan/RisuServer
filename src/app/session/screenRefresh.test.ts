import { describe, expect, it } from 'vitest'
import { createTestSession } from './session.testkit'

describe('세션의 ScreenRefresh', () => {
    it('reloadGui 는 ReloadGUIPointer 를 1 올리고 ReloadChatPointer 를 비운다', () => {
        const { session } = createTestSession()
        session.stores.ReloadChatPointer.set({ 0: 3 })
        session.refresh.reloadGui()
        session.refresh.reloadGui()
        expect(session.stores.ReloadGUIPointer.get()).toBe(2)
        expect(session.stores.ReloadChatPointer.get()).toEqual({})
    })

    it('reloadChatAt 은 그 채팅의 표시만 1 올린다(숫자·문자열 모두)', () => {
        const { session } = createTestSession()
        session.refresh.reloadChatAt(2)
        session.refresh.reloadChatAt(2)
        session.refresh.reloadChatAt('5')
        expect(session.stores.ReloadChatPointer.get()).toEqual({ 2: 2, 5: 1 })
        expect(session.stores.ReloadGUIPointer.get()).toBe(0)
    })

    it('올릴 때마다 화면 바뀜이 알려진다', async () => {
        const { session } = createTestSession()
        const names: string[] = []
        session.subscribe((c) => names.push(...c.names))
        session.refresh.reloadChatAt(0)
        await Promise.resolve()
        await Promise.resolve()
        expect(names).toContain('ReloadChatPointer')
    })
})
