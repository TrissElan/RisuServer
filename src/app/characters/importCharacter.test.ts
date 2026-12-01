import { describe, expect, it } from 'vitest'
import { createFakeDialog, lang, makeDb } from './characters.testkit'
import { importCharacter, importCharacterProcess } from './importCharacter'
import type { ImportCharacterDeps } from './importCharacter'

// 기대값은 reference/src/ts/characterCards.ts:41-85, 387-396, 774-1091 에서 읽었다.
const bytes = (s: string) => new TextEncoder().encode(s)

function setup() {
    let n = 0
    const fake = createFakeDialog()
    const db = makeDb()
    const deps: ImportCharacterDeps = {
        db,
        dialog: fake.dialog,
        lang,
        card: {
            assets: { saveAsset: async () => 'assets/x.png' },
            progress: { set: () => { } },
            prompts: { inputCardPassword: async () => '', confirmLowLevelAccess: async () => true },
            ids: { newId: () => `new-id-${++n}` },
            sleeper: { sleep: async () => { } },
        },
    }
    return { fake, db, deps }
}

const v2Card = (name: string) => JSON.stringify({
    spec: 'chara_card_v2', spec_version: '2.0',
    data: { name, description: 'd', first_mes: 'hi', extensions: {} },
})

describe('importCharacterProcess', () => {
    it('규격 카드 JSON: 캐릭터를 DB 끝에 넣고 성공을 알리고 번호를 돌려준다(가져오기 수는 세지 않는다)', async () => {
        const { fake, db, deps } = setup()
        const r = await importCharacterProcess(deps, { name: 'a.json', data: bytes(v2Card('Neo')) })
        expect(r).toBe(0)
        expect(db.characters).toHaveLength(1)
        expect(db.characters[0]).toMatchObject({ name: 'Neo', firstMessage: 'hi', desc: 'd', imported: true })
        expect(fake.of('alertNormal')).toEqual([[lang.importedCharacter]])
        expect(db.statics.imports).toBe(0)
    })
    it('규격이 아닌 옛 카드 JSON: 변환해 넣고 성공을 알린다', async () => {
        const { fake, db, deps } = setup()
        await importCharacterProcess(deps, { name: 'a.json', data: bytes(JSON.stringify({ name: 'Old', description: 'd', first_mes: 'hello' })) })
        expect(db.characters[0]).toMatchObject({ name: 'Old', firstMessage: 'hello' })
        expect(fake.of('alertNormal')).toEqual([[lang.importedCharacter]])
    })
    it('읽을 데이터가 없으면 noData 를 알리고 null', async () => {
        const { fake, db, deps } = setup()
        expect(await importCharacterProcess(deps, { name: 'a.json', data: bytes('{"foo":1}') })).toBeNull()
        expect(fake.of('alertError')).toEqual([[lang.errors.noData]])
        expect(db.characters).toEqual([])
    })
    it('json, charx, jpg, jpeg, png 가 아닌 이름이면 가져오기 수를 하나 세고 noData', async () => {
        const { fake, db, deps } = setup()
        expect(await importCharacterProcess(deps, { name: 'a.txt', data: bytes('x') })).toBeNull()
        expect(db.statics.imports).toBe(1)
        expect(fake.of('alertError')).toEqual([[lang.errors.noData]])
    })
    it('스트림으로 들어온 json 은 아무 알림 없이 무시한다', async () => {
        const { fake, deps } = setup()
        async function* stream() { yield bytes(v2Card('S')) }
        expect(await importCharacterProcess(deps, { name: 'a.json', data: stream() })).toBeNull()
        expect(fake.calls).toEqual([])
    })
    it('읽다가 나는 오류(깨진 JSON)는 부른 쪽으로 넘어간다', async () => {
        const { deps } = setup()
        await expect(importCharacterProcess(deps, { name: 'a.json', data: bytes('{') })).rejects.toBeInstanceOf(SyntaxError)
    })
})

describe('importCharacter', () => {
    it('고른 파일을 차례로 가져온다', async () => {
        const { fake, db, deps } = setup()
        await importCharacter(deps, [{ name: 'a.json', data: bytes(v2Card('One')) }, { name: 'b.json', data: bytes(v2Card('Two')) }])
        expect(db.characters.map(c => c.name)).toEqual(['One', 'Two'])
        expect(fake.of('alertNormal')).toHaveLength(2)
        expect(db.characterOrder.length).toBe(2)
    })
    it('고르지 않으면 아무것도 하지 않는다', async () => {
        const { fake, deps } = setup()
        expect(await importCharacter(deps, null)).toBeUndefined()
        expect(fake.calls).toEqual([])
    })
    it('오류가 나면 알리고 null 을 돌려준다. 앞 파일은 이미 들어 있다', async () => {
        const { fake, db, deps } = setup()
        const r = await importCharacter(deps, [{ name: 'a.json', data: bytes(v2Card('One')) }, { name: 'b.json', data: bytes('{') }])
        expect(r).toBeNull()
        expect(db.characters.map(c => c.name)).toEqual(['One'])
        expect(fake.of('alertError')).toHaveLength(1)
    })
})
