import { describe, expect, it } from 'vitest'
import { createClock, createFakeDialog, createIds, createStore, lang, makeChar, makeDb } from './characters.testkit'
import { changeChar } from './changeChar'

// 기대값은 reference/src/ts/characters.ts:876-898 에서 읽었다.
function setup(coldItems: Record<string, unknown> = {}) {
    const fake = createFakeDialog()
    const a = makeChar({ name: 'A', chaId: 'a' })
    const cold = makeChar({ name: 'Cold', chaId: 'cold-id' })
    cold.coldstorage = 'key1'
    const db = makeDb({ characters: [a, cold] })
    const selectedCharID = createStore(-1)
    const doingChat = createStore(false)
    const asked: string[] = []
    return {
        fake, a, cold, db, selectedCharID, doingChat, asked,
        deps: {
            db,
            dialog: fake.dialog,
            lang,
            stores: { selectedCharID, doingChat },
            coldStorage: { get: async (k: string) => { asked.push(k); return coldItems[k] ?? null } },
            clock: createClock(),
            ids: createIds(),
        },
    }
}

describe('changeChar', () => {
    it('채팅 중이면 아무것도 하지 않고 reseter 도 부르지 않는다', async () => {
        const { deps, doingChat, selectedCharID } = setup()
        doingChat.set(true)
        let reset = 0
        await changeChar(deps, 0, { reseter: () => { reset++ } })
        expect(reset).toBe(0)
        expect(selectedCharID.history).toEqual([])
    })
    it('reseter 를 부르고, 캐릭터를 보정하고(마지막 접속 시각), 선택한다', async () => {
        const { deps, a, selectedCharID } = setup()
        let reset = 0
        await changeChar(deps, 0, { reseter: () => { reset++ } })
        expect(reset).toBe(1)
        expect(a.lastInteraction).toBe(1_700_000_000_000)
        expect(selectedCharID.get()).toBe(0)
    })
    it('보관된 캐릭터는 보관 항목의 캐릭터로 바꾼 뒤 선택한다', async () => {
        const restored = makeChar({ name: 'Restored', chaId: 'cold-id' })
        const { deps, db, asked, selectedCharID } = setup({ key1: { character: restored } })
        await changeChar(deps, 1)
        expect(asked).toEqual(['key1'])
        expect(db.characters[1]).toBe(restored)
        expect(selectedCharID.get()).toBe(1)
    })
    it('보관 항목이 없거나 다른 캐릭터이면 오류를 알리고 선택하지 않는다', async () => {
        const none = setup()
        await changeChar(none.deps, 1)
        expect(none.fake.of('alertError')).toEqual([[lang.errors.coldStorageRestoreFailed]])
        expect(none.selectedCharID.history).toEqual([])
        expect(none.db.characters[1]).toBe(none.cold)

        const other = setup({ key1: { character: makeChar({ chaId: 'different' }) } })
        await changeChar(other.deps, 1)
        expect(other.fake.of('alertError')).toHaveLength(1)
        expect(other.selectedCharID.history).toEqual([])
    })
})
