import { describe, expect, it } from 'vitest'
import { exportUserPersonaPng } from '../../../../../formats/persona/personaPng'
import { BrowserBuffer } from '../../../../../shared/browserBuffer'
import type { Database } from '../../../../../domain/database'
import { createCheckedActionRegistry, createFakeDb, createTestSession, flushMicrotasks, yieldTurn } from '../../../../session/session.testkit'
import type { PickedFile } from '../../../../shared/fileTransfer'
import { createRunner } from '../../../core/parentActions.testkit'
import { changeUserPersona, saveUserPersona } from './personaOps'
import { PERSONA_SETTINGS_ACTION as A, personaSettingsLocalState, registerPersonaSettingsActions } from './PersonaSettingsActions'

// 기대값은 원본 reference/src/ts/persona.ts 와 reference/src/lib/Setting/Pages/PersonaSettings.svelte 의 핸들러를 읽어 구했다(동작 파일 머리의 대응표).
const PNG = BrowserBuffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')

function seedDb(): Database {
    return createFakeDb({
        personas: [
            { name: 'Alice', icon: '', personaPrompt: 'A prompt', note: 'a' },
            { name: 'Bob', icon: 'assets/b.png', personaPrompt: 'B prompt', note: 'b', id: 'bob-id' },
            { name: 'Carol', icon: '', personaPrompt: 'C prompt', note: 'c' },
        ],
        selectedPersona: 0,
        username: 'Alice',
        userIcon: '',
        personaPrompt: 'A prompt',
        userNote: 'a',
    } as Partial<Database>)
}

function setup(opts: { picked?: PickedFile[], assetStore?: Record<string, Uint8Array>, reencode?: (b: Uint8Array) => Promise<Uint8Array> } = {}) {
    const db = seedDb()
    const t = createTestSession({ db })
    // touchesDatabase 깃발이 맞는지(거짓인 동작이 DB 를 고치면 시험이 실패한다)도 함께 본다.
    const registry = createCheckedActionRegistry({ logger: t.logger, db })
    const picked = [...(opts.picked ?? [])]
    const downloads: { name: string, data: Uint8Array }[] = []
    const saved: Uint8Array[] = []
    let n = 0
    registerPersonaSettingsActions(registry, {
        logger: t.logger,
        getDatabase: () => db,
        getLanguage: () => ({ createfromScratch: 'Create from Scratch', importCharacter: 'Import Character', removeConfirm: 'Remove: ', successExport: 'EXPORTED', successImport: 'IMPORTED', errors: { noData: 'NODATA' } }) as never,
        ids: { uuid: () => `uuid-${++n}` },
        assets: {
            saveAsset: async (data) => { saved.push(data); return `assets/saved-${saved.length}.png` },
            readImage: async (path) => opts.assetStore?.[path] ?? null,
        },
        image: { reencodeImage: opts.reencode ?? (async (b) => b), solidColorPng: async () => PNG },
        sleep: async () => {},
        pickFiles: async () => picked.splice(0),
        download: (_s, file) => { downloads.push(file) },
    })
    const changed: string[] = []
    t.session.subscribe((c) => changed.push(...c.names))
    const runner = createRunner(registry, t.session)
    const run = (name: string, args: unknown = null, input: unknown = null) => runner(name, args, input)
    // 묻는 창이 뜬 뒤 답을 넣는다(실행은 기다리지 않는다)
    const ask = async (name: string, args: unknown, answer: string, input: unknown = null) => {
        const result = registry.start(t.session, name, args, input)
        if (result.status !== 'started') {
            throw new Error('거절됨 ' + result.reason)
        }
        await flushMicrotasks()
        await yieldTurn()
        t.session.stores.alertStore.set({ type: 'none', msg: answer })
        await result.done
    }
    return { t, db, run, ask, picked, downloads, saved, changed, registry }
}

describe('personaOps', () => {
    it('saveUserPersona 는 지금 칸의 값을 고른 페르소나에 쓴다(persona.ts:29-34)', () => {
        const db = seedDb()
        db.username = 'Alice 2'
        db.personaPrompt = 'new'
        db.userNote = 'n'
        db.userIcon = 'assets/i.png'
        saveUserPersona(db)
        expect(db.personas[0]).toEqual({ name: 'Alice 2', icon: 'assets/i.png', personaPrompt: 'new', note: 'n' })
    })
    it('changeUserPersona: save 면 먼저 저장하고 noSave 면 저장하지 않는다(persona.ts:36-47)', () => {
        const db = seedDb()
        db.username = 'Edited'
        changeUserPersona(db, 1)
        expect(db.personas[0].name).toBe('Edited')
        expect([db.username, db.userIcon, db.personaPrompt, db.userNote, db.selectedPersona]).toEqual(['Bob', 'assets/b.png', 'B prompt', 'b', 1])
        db.username = 'Edited Bob'
        changeUserPersona(db, 2, 'noSave')
        expect(db.personas[1].name).toBe('Bob')
        expect(db.username).toBe('Carol')
    })
})

describe('PersonaSettings 동작: 고르기와 값 쓰기', () => {
    it('select: 다른 페르소나로 바꾼다', async () => {
        const t = setup()
        await t.run(A.select, { index: 2 })
        expect(t.db.selectedPersona).toBe(2)
        expect(t.db.username).toBe('Carol')
        expect(t.changed).toContain('DBState')
    })
    it('select: 없는 순번과 틀린 인자는 막는다', async () => {
        const t = setup()
        await t.run(A.select, { index: 9 })
        expect(t.db.selectedPersona).toBe(0)
        expect((await t.run(A.select, { index: -1 })).status).toBe('rejected')
        expect((await t.run(A.select, null)).status).toBe('rejected')
    })
    it('setName, setNote, setPrompt 는 바로 쓰는 칸을 고친다', async () => {
        const t = setup()
        await t.run(A.setName, null, 'Zed')
        await t.run(A.setNote, null, 'zz')
        await t.run(A.setPrompt, null, 'zp')
        expect([t.db.username, t.db.userNote, t.db.personaPrompt]).toEqual(['Zed', 'zz', 'zp'])
        expect((await t.run(A.setName, null, 5)).status).toBe('rejected')
    })
    it('setLargePortrait 는 고른 페르소나의 값이다', async () => {
        const t = setup()
        await t.run(A.setLargePortrait, null, true)
        expect(t.db.personas[0].largePortrait).toBe(true)
        expect((await t.run(A.setLargePortrait, null, 'yes')).status).toBe('rejected')
    })
})

describe('PersonaSettings 동작: 더하기', () => {
    it('새로 만들기(0)는 빈 페르소나를 더하고 그것으로 바꾼다(98-104행)', async () => {
        const t = setup()
        await t.ask(A.add, null, '0')
        expect(t.db.personas.length).toBe(4)
        expect(t.db.personas[3]).toEqual({ name: 'New Persona', icon: '', personaPrompt: '', note: '' })
        expect(t.db.selectedPersona).toBe(3)
        expect(t.db.username).toBe('New Persona')
    })
    it('다른 값을 고르면 아무것도 하지 않는다', async () => {
        const t = setup()
        await t.ask(A.add, null, '5')
        expect(t.db.personas.length).toBe(3)
    })
})

describe('PersonaSettings 동작: 그림 바꾸기', () => {
    it('selectImage: 그림을 저장해 지금 페르소나에 넣고 id 를 새로 준다(persona.ts:11-27)', async () => {
        const t = setup({ picked: [{ name: 'a.png', data: PNG }] })
        await t.run(A.selectImage)
        expect(t.saved).toEqual([PNG])
        expect(t.db.userIcon).toBe('assets/saved-1.png')
        expect(t.db.personas[0]).toEqual({ name: 'Alice', icon: 'assets/saved-1.png', personaPrompt: 'A prompt', note: 'a', id: 'uuid-1' })
    })
    it('selectImage: 고르지 않으면 그대로이다', async () => {
        const t = setup()
        await t.run(A.selectImage)
        expect(t.db.userIcon).toBe('')
        expect(t.saved.length).toBe(0)
    })
})

describe('PersonaSettings 동작: 내보내기', () => {
    it('내보내고 내려받게 한 뒤 성공을 알린다(persona.ts:54-102)', async () => {
        const t = setup()
        await t.run(A.exportPersona)
        expect(t.downloads.length).toBe(1)
        expect(t.downloads[0].name).toBe('Alice_export.png')
        expect(t.t.session.stores.alertStore.get()).toMatchObject({ type: 'normal', msg: 'EXPORTED' })
    })
    it('이름이나 설명이 비면 오류만 알리고 내려받지 않는다', async () => {
        const t = setup()
        t.db.personaPrompt = ''
        await t.run(A.exportPersona)
        expect(t.downloads.length).toBe(0)
        expect(t.t.session.stores.alertStore.get()).toMatchObject({ type: 'error', msg: 'username or persona prompt is empty' })
    })
    it('그릴 수 없는 그림이면 오류만 알리고 끝낸다(성공 알림과 내려받기 없음)', async () => {
        const t = setup({ reencode: async () => { throw new Error('cannot decode') } })
        await t.run(A.exportPersona)
        expect(t.downloads.length).toBe(0)
        const alert = t.t.session.stores.alertStore.get()
        expect(alert.type).toBe('error')
        expect(alert.msg).toBe('cannot decode')
    })
    it('아이콘이 있는 페르소나는 그 그림을 읽는다', async () => {
        const t = setup({ assetStore: { 'assets/b.png': PNG } })
        await t.run(A.select, { index: 1 })
        await t.run(A.exportPersona)
        expect(t.downloads[0].name).toBe('Bob_export.png')
    })
    it('아이콘 파일이 없으면 오류만 알린다', async () => {
        const t = setup()
        await t.run(A.select, { index: 1 })
        await t.run(A.exportPersona)
        expect(t.downloads.length).toBe(0)
        expect(t.t.session.stores.alertStore.get().type).toBe('error')
    })
})

describe('PersonaSettings 동작: 가져오기', () => {
    async function exported() {
        const t = setup()
        const result = await exportUserPersonaPng(
            { username: 'Imp', personaPrompt: 'IP', userNote: 'in', userIcon: '' },
            { readImage: async () => null, reencodeImage: async (b) => b, getBlankIcon: async () => PNG, set: () => {}, sleep: async () => {} },
        )
        if (result.status !== 'exported') {
            throw new Error('내보내기 실패')
        }
        return result.data
    }
    it('PNG 에서 페르소나를 읽어 목록에 더하고 알린다(persona.ts:104-141)', async () => {
        const data = await exported()
        const t = setup({ picked: [{ name: 'p.png', data }] })
        await t.run(A.importPersona)
        expect(t.db.personas.length).toBe(4)
        expect(t.db.personas[3]).toEqual({ name: 'Imp', icon: 'assets/saved-1.png', personaPrompt: 'IP', note: 'in', id: 'uuid-1' })
        expect(t.t.session.stores.alertStore.get()).toMatchObject({ type: 'normal', msg: 'IMPORTED' })
    })
    it('페르소나 정보가 없는 PNG 는 noData 오류이다', async () => {
        const t = setup({ picked: [{ name: 'p.png', data: PNG }] })
        await t.run(A.importPersona)
        expect(t.db.personas.length).toBe(3)
        expect(t.t.session.stores.alertStore.get()).toMatchObject({ type: 'error', msg: 'NODATA' })
    })
    it('그릴 수 없는 그림이면 오류로 끝낸다', async () => {
        const data = await exported()
        const t = setup({ picked: [{ name: 'p.png', data }], reencode: async () => { throw new Error('cannot decode') } })
        await t.run(A.importPersona)
        expect(t.db.personas.length).toBe(3)
        expect(t.t.session.stores.alertStore.get()).toMatchObject({ type: 'error', msg: 'cannot decode' })
    })
    it('파일을 고르지 않으면 아무것도 하지 않는다', async () => {
        const t = setup()
        await t.run(A.importPersona)
        expect(t.db.personas.length).toBe(3)
    })
    it('추가 창에서 가져오기(1)를 고르면 같은 가져오기를 한다', async () => {
        const data = await exported()
        const t = setup({ picked: [{ name: 'p.png', data }] })
        await t.ask(A.add, null, '1')
        expect(t.db.personas.length).toBe(4)
    })
})

describe('PersonaSettings 동작: 지우기', () => {
    it('하나뿐이면 묻지도 않고 끝낸다(155-158행)', async () => {
        const t = setup()
        t.db.personas.splice(1)
        await t.run(A.remove)
        expect(t.db.personas.length).toBe(1)
        expect(t.t.session.stores.alertStore.get().type).toBe('none')
    })
    it('확인(yes)하면 저장한 뒤 지우고 첫째로 바꾼다(159-166행)', async () => {
        const t = setup()
        await t.run(A.select, { index: 1 })
        t.db.username = 'Bob edited'
        await t.ask(A.remove, null, 'yes')
        expect(t.db.personas.map((p) => p.name)).toEqual(['Alice', 'Carol'])
        expect(t.db.selectedPersona).toBe(0)
        expect(t.db.username).toBe('Alice')
    })
    it('아니라고 하면 그대로이다', async () => {
        const t = setup()
        await t.ask(A.remove, null, 'no')
        expect(t.db.personas.length).toBe(3)
    })
})

describe('PersonaSettings 동작: 끌어서 순서 바꾸기의 서버 쪽 일', () => {
    const over = (t: ReturnType<typeof setup>, index: number, clientX: number) =>
        t.run(A.reorderOver, { index }, { value: null, fields: { clientX }, measures: { self: { clientWidth: 0, clientHeight: 0, scrollWidth: 0, scrollHeight: 0, scrollTop: 0, scrollLeft: 0, offsetWidth: 0, offsetHeight: 0, offsetTop: 0, offsetLeft: 0, left: 100, top: 0, right: 180, bottom: 80, width: 80, height: 80 } } })
    const order = (t: ReturnType<typeof setup>) => personaSettingsLocalState(t.t.session.local).order.get()
    it('reorderStart 는 id 를 정하고 저장하고 순서를 들기 시작한다(21-26행)', async () => {
        const t = setup()
        await t.run(A.select, { index: 2 })
        t.db.username = 'Carol edited'
        await t.run(A.reorderStart, { index: 2 })
        expect(t.db.personas[2].id).toBe('uuid-1')
        expect(t.db.personas[2].name).toBe('Carol edited')
        expect(order(t)).toEqual([0, 1, 2])
        expect(personaSettingsLocalState(t.t.session.local).dragged.get()).toBe(2)
    })
    it('reorderOver: 지나가는 요소의 왼쪽 절반이면 앞에, 오른쪽 절반이면 뒤에 둔다. 같은 입력은 몇 번 와도 같다', async () => {
        const t = setup()
        await t.run(A.reorderStart, { index: 2 })
        await over(t, 0, 110)
        expect(order(t)).toEqual([2, 0, 1])
        await over(t, 0, 110)
        expect(order(t)).toEqual([2, 0, 1])
        await over(t, 1, 150)
        expect(order(t)).toEqual([0, 1, 2])
        await over(t, 0, 150)
        expect(order(t)).toEqual([0, 2, 1])
    })
    it('reorderOver: 끄는 요소 자신 위이거나 끄는 중이 아니면 아무것도 하지 않는다', async () => {
        const t = setup()
        await over(t, 0, 110)
        expect(order(t)).toBeNull()
        await t.run(A.reorderStart, { index: 1 })
        await over(t, 1, 110)
        expect(order(t)).toEqual([0, 1, 2])
    })
    it('reorderEnd 는 들고 있던 순서로 바꾸고 고른 것을 따라간다(27-50행)', async () => {
        const t = setup()
        await t.run(A.select, { index: 2 })
        t.db.username = 'Carol edited'
        await t.run(A.reorderStart, { index: 2 })
        await over(t, 0, 110)
        await t.run(A.reorderEnd)
        expect(t.db.personas.map((p) => p.name)).toEqual(['Carol edited', 'Alice', 'Bob'])
        expect(t.db.selectedPersona).toBe(0)
        expect(t.db.username).toBe('Carol edited')
        expect(order(t)).toBeNull()
        expect(personaSettingsLocalState(t.t.session.local).dragged.get()).toBeNull()
    })
    it('reorderEnd: 끌기가 시작된 적이 없으면 아무것도 하지 않는다', async () => {
        const t = setup()
        await t.run(A.reorderEnd)
        expect(t.db.personas.map((p) => p.name)).toEqual(['Alice', 'Bob', 'Carol'])
        expect(t.db.selectedPersona).toBe(0)
    })
    it('reorderStart: 없는 순번은 거절 효과로 끝난다', async () => {
        const t = setup()
        await t.run(A.reorderStart, { index: 7 })
        expect(order(t)).toBeNull()
        expect(t.db.personas[0].id).toBeUndefined()
    })
})
