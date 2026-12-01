import { describe, expect, it } from 'vitest'
import { createFakeDialog, createIds, createStore, lang, makeChar, makeDb, makeGroup } from './characters.testkit'
import { addGroupChar, rmCharFromGroup } from './groupMembers'

// 기대값은 reference/src/ts/process/group.ts:9-44 에서 읽었다.
function setup(script: Parameters<typeof createFakeDialog>[0]) {
    const fake = createFakeDialog(script)
    const a = makeChar({ name: 'A', chaId: 'a', firstMessage: 'hello from A' })
    const b = makeChar({ name: 'B', chaId: 'b', firstMessage: 'hello from B' })
    const group = makeGroup({ characters: ['a'], characterTalks: [4 / 6], characterActive: [true] })
    const db = makeDb({ characters: [a, b, group] })
    return { fake, group, deps: { db, dialog: fake.dialog, lang, stores: { selectedCharID: createStore(2) }, ids: createIds() } }
}

describe('addGroupChar', () => {
    it('고른 캐릭터를 더하고, 첫 메시지를 불러오겠다고 하면 그 캐릭터의 말로 넣는다', async () => {
        const { fake, group, deps } = setup({ selectChar: 'b', confirms: [true] })
        await addGroupChar(deps)
        expect(group.characters).toEqual(['a', 'b'])
        expect(group.characterTalks).toEqual([4 / 6, 1 / 6 * 4])
        expect(group.characterActive).toEqual([true, true])
        expect(group.chats[0].message).toEqual([{ role: 'char', data: 'hello from B', saying: 'b' }])
        expect(fake.of('alertConfirm')).toEqual([[lang.askLoadFirstMsg]])
    })
    it('첫 메시지를 불러오지 않겠다고 하면 캐릭터만 더한다', async () => {
        const { group, deps } = setup({ selectChar: 'b', confirms: [false] })
        await addGroupChar(deps)
        expect(group.characters).toEqual(['a', 'b'])
        expect(group.chats[0].message).toEqual([])
    })
    it('이미 있는 캐릭터면 오류를 알리고 아무것도 더하지 않는다(첫 메시지도 묻지 않는다)', async () => {
        const { fake, group, deps } = setup({ selectChar: 'a' })
        await addGroupChar(deps)
        expect(fake.of('alertError')).toEqual([[lang.errors.alreadyCharInGroup]])
        expect(fake.of('alertConfirm')).toEqual([])
        expect(group.characters).toEqual(['a'])
    })
    it('고르지 않으면 아무것도 하지 않는다. 그룹이 아니면 묻지도 않는다', async () => {
        const none = setup({ selectChar: '' })
        await addGroupChar(none.deps)
        expect(none.group.characters).toEqual(['a'])

        const notGroup = setup({ selectChar: 'b' })
        notGroup.deps.stores.selectedCharID.set(0)
        await addGroupChar(notGroup.deps)
        expect(notGroup.fake.calls).toEqual([])
    })
})

describe('rmCharFromGroup', () => {
    it('번호의 캐릭터와 그 말할 확률, 활성 표시를 뺀다', () => {
        const { group, deps } = setup({})
        group.characters = ['a', 'b', 'c']
        group.characterTalks = [1, 2, 3]
        group.characterActive = [true, false, true]
        rmCharFromGroup(deps, 1)
        expect(group.characters).toEqual(['a', 'c'])
        expect(group.characterTalks).toEqual([1, 3])
        expect(group.characterActive).toEqual([true, true])
    })
    it('그룹이 아니면 아무것도 하지 않는다', () => {
        const { deps } = setup({})
        deps.stores.selectedCharID.set(0)
        rmCharFromGroup(deps, 0)
        expect(deps.db.characters).toHaveLength(3)
    })
})
