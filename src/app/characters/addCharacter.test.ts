import { describe, expect, it } from 'vitest'
import { createClock, createFakeDialog, createIds, createStore, lang, makeDb } from './characters.testkit'
import { addCharacter } from './addCharacter'
import type { AddCharacterDeps } from './addCharacter'

// 기대값은 reference/src/ts/characters.ts:842-874 에서 읽었다.
const bytes = (s: string) => new TextEncoder().encode(s)

function setup(script: Parameters<typeof createFakeDialog>[0], picked: { name: string, data: Uint8Array }[] | null = null) {
    const fake = createFakeDialog(script)
    const db = makeDb()
    const stores = {
        selectedCharID: createStore(5),
        MobileGUIStack: createStore(0),
        OpenRealmStore: createStore(false),
        doingChat: createStore(false),
    }
    let picks = 0
    const errors: unknown[] = []
    const deps: AddCharacterDeps = {
        db,
        dialog: fake.dialog,
        lang,
        stores,
        ids: createIds(),
        clock: createClock(),
        logger: { error: (...a: unknown[]) => { errors.push(a) } },
        card: {
            assets: { saveAsset: async () => 'assets/x.png' },
            progress: { set: () => { } },
            prompts: { inputCardPassword: async () => '', confirmLowLevelAccess: async () => true },
            ids: { newId: () => 'new-id' },
            sleeper: { sleep: async () => { } },
        },
        coldStorage: { get: async () => null },
        pickFiles: async () => { picks++; return picked },
    }
    return { fake, db, stores, deps, errors, picks: () => picks }
}

describe('addCharacter', () => {
    it('처음부터 만들기: 빈 캐릭터를 더하고 선택하며, 화면 단계는 100 에서 1 로 간다', async () => {
        const { db, stores, deps } = setup({ addCharacter: 'createfromScratch' })
        let reset = 0
        await addCharacter(deps, { reseter: () => { reset++ } })
        expect(db.characters).toHaveLength(1)
        expect(db.characters[0].type).toBe('character')
        expect(reset).toBe(1)
        expect(stores.selectedCharID.get()).toBe(0)
        expect(stores.MobileGUIStack.history).toEqual([100, 1])
    })
    it('그룹 만들기: 그룹을 더하고 선택한다', async () => {
        const { db, stores, deps } = setup({ addCharacter: 'createGroup' })
        await addCharacter(deps)
        expect(db.characters[0].type).toBe('group')
        expect(stores.selectedCharID.get()).toBe(0)
    })
    it('파일 가져오기: 파일을 고르게 해서 가져오고 마지막 캐릭터를 선택한다', async () => {
        const card = JSON.stringify({ spec: 'chara_card_v2', spec_version: '2.0', data: { name: 'Neo', first_mes: 'hi', extensions: {} } })
        const { db, stores, deps, picks, fake } = setup({ addCharacter: 'importCharacter' }, [{ name: 'a.json', data: bytes(card) }])
        await addCharacter(deps)
        expect(picks()).toBe(1)
        expect(db.characters.map(c => c.name)).toEqual(['Neo'])
        expect(stores.selectedCharID.get()).toBe(0)
        expect(fake.of('alertNormal')).toEqual([[lang.importedCharacter]])
    })
    it('파일 가져오기에서 고르지 않으면 DB 가 비어 있어 선택하지 않는다', async () => {
        const { db, stores, deps } = setup({ addCharacter: 'importCharacter' }, null)
        await addCharacter(deps)
        expect(db.characters).toEqual([])
        expect(stores.selectedCharID.history).toEqual([])
        expect(stores.MobileGUIStack.history).toEqual([100, 1])
    })
    it('허브에서 가져오기: 선택을 풀고 허브 창을 열며 화면 단계는 0. reseter 는 부르지 않는다', async () => {
        const { db, stores, deps } = setup({ addCharacter: 'importFromRealm' })
        let reset = 0
        await addCharacter(deps, { reseter: () => { reset++ } })
        expect(reset).toBe(0)
        expect(stores.selectedCharID.history).toEqual([-1])
        expect(stores.OpenRealmStore.history).toEqual([true])
        expect(stores.MobileGUIStack.history).toEqual([100, 0])
        expect(db.characters).toEqual([])
    })
    it('그 밖의 값(창을 닫음)이면 reseter 만 부르고 화면 단계를 1 로 한다', async () => {
        const { db, stores, deps } = setup({ addCharacter: '' })
        let reset = 0
        await addCharacter(deps, { reseter: () => { reset++ } })
        expect(reset).toBe(1)
        expect(db.characters).toEqual([])
        expect(stores.MobileGUIStack.history).toEqual([100, 1])
        expect(stores.selectedCharID.history).toEqual([])
    })
})
