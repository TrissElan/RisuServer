import { describe, expect, it } from 'vitest'
import { createClock, createFakeDialog, createStore, lang, makeChar, makeDb } from './characters.testkit'
import { removeChar } from './removeChar'

// 기대값은 reference/src/ts/characters.ts:809-840 에서 읽었다.
function setup(script: Parameters<typeof createFakeDialog>[0] = { confirms: [true, true] }) {
    const fake = createFakeDialog(script)
    const a = makeChar({ name: 'A', chaId: 'a' })
    const b = makeChar({ name: 'B', chaId: 'b' })
    const db = makeDb({ characters: [a, b] })
    const clock = createClock()
    const flag = { count: 0 }
    const selectedCharID = createStore(1)
    return { fake, a, b, db, flag, selectedCharID, deps: { db, dialog: fake.dialog, lang, clock, stores: { selectedCharID }, requestFullEncoderReload: () => { flag.count++ } } }
}

describe('removeChar', () => {
    it('normal: 두 번 확인한 뒤 휴지통 시각만 적고 선택을 푼다', async () => {
        const { fake, a, b, db, flag, selectedCharID, deps } = setup()
        await removeChar(deps, 0, 'A')
        expect(fake.of('alertConfirm')).toEqual([[lang.removeConfirm + 'A'], [lang.removeConfirm2 + 'A']])
        expect(a.trashTime).toBe(1_700_000_000_000)
        expect(b.trashTime).toBeUndefined()
        expect(db.characters).toHaveLength(2)
        expect(flag.count).toBe(1)
        expect(selectedCharID.get()).toBe(-1)
    })
    it('첫 확인이나 두 번째 확인에서 거절하면 아무것도 바꾸지 않는다', async () => {
        const first = setup({ confirms: [false] })
        await removeChar(first.deps, 0, 'A')
        expect(first.fake.of('alertConfirm')).toHaveLength(1)
        expect(first.a.trashTime).toBeUndefined()
        expect(first.flag.count).toBe(0)
        expect(first.selectedCharID.get()).toBe(1)

        const second = setup({ confirms: [true, false] })
        await removeChar(second.deps, 0, 'A')
        expect(second.fake.of('alertConfirm')).toHaveLength(2)
        expect(second.a.trashTime).toBeUndefined()
        expect(second.flag.count).toBe(0)
    })
    it('permanent: 확인한 뒤 목록에서 뺀다. 문자열은 chaId 로 찾는다', async () => {
        const { db, b, flag, deps } = setup()
        await removeChar(deps, 'a', 'A', 'permanent')
        expect(db.characters).toEqual([b])
        expect(flag.count).toBe(1)
    })
    it('permanentForce: 묻지 않고 뺀다', async () => {
        const { fake, db, a, flag, deps } = setup({})
        await removeChar(deps, 1, 'B', 'permanentForce')
        expect(fake.calls).toEqual([])
        expect(db.characters).toEqual([a])
        expect(flag.count).toBe(1)
    })
    it('없는 id 이거나 번호가 넘치면 아무것도 바꾸지 않는다(확인은 이미 했다)', async () => {
        const missing = setup()
        await removeChar(missing.deps, 'zzz', 'X', 'permanent')
        expect(missing.db.characters).toHaveLength(2)
        expect(missing.flag.count).toBe(0)
        expect(missing.selectedCharID.get()).toBe(1)

        const over = setup()
        await removeChar(over.deps, 2, 'X', 'permanent')
        expect(over.db.characters).toHaveLength(2)
        expect(over.flag.count).toBe(0)
    })
})
