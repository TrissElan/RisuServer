// bumpReloadKeys: 원본의 reloadKeys += 1 과 같은 자리에서 DB 바뀜 알림을 한 번 부른다.
import { describe, expect, it } from 'vitest'
import { bumpReloadKeys } from './roomAccess'
import { setupSingleRoom } from './sendChat.testkit'
import type { SendChatState } from './state'

describe('bumpReloadKeys', () => {
    it('한 번 부르면 reloadKeys 가 1 오르고 DB 바뀜 알림이 한 번 불린다', () => {
        const s = setupSingleRoom({ responses: [] })
        const state = { selectedChar: 0, selectedChat: 0 } as SendChatState
        expect(s.char.reloadKeys).toBe(0)
        expect(s.calls.databaseChanged).toBe(0)
        bumpReloadKeys(state, s.deps)
        expect(s.char.reloadKeys).toBe(1)
        expect(s.calls.databaseChanged).toBe(1)
    })

    it('알림은 reloadKeys 가 오른 뒤에 불린다', () => {
        const s = setupSingleRoom({ responses: [] })
        const state = { selectedChar: 0, selectedChat: 0 } as SendChatState
        const seen: number[] = []
        s.deps.notifyDatabaseChanged = () => { seen.push(s.char.reloadKeys as number) }
        bumpReloadKeys(state, s.deps)
        bumpReloadKeys(state, s.deps)
        expect(seen).toEqual([1, 2])
    })
})
