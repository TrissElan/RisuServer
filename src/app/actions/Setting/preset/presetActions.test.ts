import { describe, expect, it } from 'vitest'
import type { Database } from '../../../../domain/database'
import { createPresetTemplate } from '../../../../domain/preset'
import { prebuiltPresets } from '../../../../domain/presetTemplates'
import { exportPresetRisup } from '../../../../formats/preset/presetFile'
import { safeStructuredClone } from '../../../../shared/clone'
import { createCheckedActionRegistry, createFakeDb, createTestSession, flushMicrotasks, yieldTurn } from '../../../session/session.testkit'
import type { DownloadFile, PickedFile } from '../../../shared/fileTransfer'
import { createRunner, registerParentActions } from '../../core/parentActions.testkit'
import { BOTPRESET_ACTION as B, botpresetLocalState, movePreset } from './BotpresetActions'
import { LISTED_PERSONA_ACTION as P } from './ListedPersonaActions'
import { LOREPRESET_ACTION as L, lorepresetLocalState } from './LorepresetActions'
import { registerPresetListActions } from './index'

// 기대값은 원본 reference/src/lib/Setting/botpreset.svelte, lorepreset.svelte, listedPersona.svelte 의 핸들러와
// reference/src/ts/storage/database.svelte.ts 의 changeToPreset, copyPreset, downloadPreset, importPreset 을 읽어 구했다(동작 파일 머리의 대응표).
function presetOf(name: string) {
    const p = safeStructuredClone(prebuiltPresets.OAI2)
    p.name = name
    return p
}

function setup(opts: { presets?: string[], id?: number, picked?: PickedFile[], downloadThrows?: boolean } = {}) {
    const db = createFakeDb({
        botPresets: (opts.presets ?? ['A', 'B', 'C']).map(presetOf),
        botPresetsId: opts.id ?? 0,
        loreBook: [{ name: 'L1', data: [] }, { name: 'L2', data: [] }],
        loreBookPage: 0,
        personas: [
            { name: 'P0', icon: '', personaPrompt: 'p0', note: 'n0' },
            { name: 'P1', icon: '', personaPrompt: 'p1', note: 'n1' },
        ],
        selectedPersona: 0,
        username: 'P0', userIcon: '', personaPrompt: 'p0', userNote: 'n0',
        showPromptComparison: true,
    } as unknown as Partial<Database>)
    const t = createTestSession({ db })
    // touchesDatabase 깃발이 맞는지(거짓인 동작이 DB 를 고치면 시험이 실패한다)도 함께 본다.
    const registry = createCheckedActionRegistry({ logger: t.logger, db })
    const picked = [...(opts.picked ?? [])]
    const downloads: DownloadFile[] = []
    registerPresetListActions(registry, {
        logger: t.logger,
        getDatabase: () => db,
        getLanguage: () => ({ removeConfirm: 'Remove: ', successExport: 'EXPORTED', errors: { onlyOneChat: 'ONLY ONE' } }) as never,
        clock: t.clock,
        presetTemplate: createPresetTemplate(),
        pickFiles: async () => picked.splice(0),
        download: (_s, file) => {
            if (opts.downloadThrows) {
                throw new Error('download failed')
            }
            downloads.push(file)
        },
    })
    const { events, ref } = registerParentActions(registry, ['close'])
    const changed: string[] = []
    t.session.subscribe((c) => changed.push(...c.names))
    const runner = createRunner(registry, t.session)
    const run = (name: string, args: unknown = null, input: unknown = null) => runner(name, args, input)
    const ask = async (name: string, args: unknown, answer: string) => {
        const result = registry.start(t.session, name, args, null)
        if (result.status !== 'started') {
            throw new Error('거절됨 ' + result.reason)
        }
        await flushMicrotasks()
        await yieldTurn()
        t.session.stores.alertStore.set({ type: 'none', msg: answer })
        await result.done
    }
    return { t, db, run, ask, events, ref, changed, downloads, picked, registry }
}

const names = (db: Database) => db.botPresets.map((p) => p.name)

describe('Botpreset 동작: 고르기와 이름', () => {
    it('select 는 프리셋을 바꾸고 close 를 부른다(138-143행)', async () => {
        const t = setup()
        await t.run(B.select, { index: 1, close: t.ref('close') })
        expect(t.db.botPresetsId).toBe(1)
        expect(t.events).toEqual([{ name: 'close', input: null }])
    })
    it('select: 지금 설정을 지금 프리셋에 저장한 뒤 바꾼다(changeToPreset)', async () => {
        const t = setup()
        t.db.temperature = 11
        await t.run(B.select, { index: 2, close: null })
        expect(t.db.botPresets[0].temperature).toBe(11)
        expect(t.db.temperature).toBe(t.db.botPresets[2].temperature)
    })
    it('select: 고치기 모드이거나 없는 순번이면 아무것도 하지 않는다', async () => {
        const t = setup()
        await t.run(B.toggleEdit)
        await t.run(B.select, { index: 1, close: t.ref('close') })
        expect(t.db.botPresetsId).toBe(0)
        expect(t.events).toEqual([])
        await t.run(B.toggleEdit)
        await t.run(B.select, { index: 9, close: t.ref('close') })
        expect(t.db.botPresetsId).toBe(0)
    })
    it('setName 은 이름을 바꾼다(192행)', async () => {
        const t = setup()
        await t.run(B.setName, { index: 1 }, 'Renamed')
        expect(names(t.db)).toEqual(['A', 'Renamed', 'C'])
        expect((await t.run(B.setName, { index: 1 }, 3)).status).toBe('rejected')
        await t.run(B.setName, { index: 7 }, 'x')
        expect(names(t.db).length).toBe(3)
    })
    it('toggleEdit 은 화면 상태만 바꾼다', async () => {
        const t = setup()
        const result = await t.run(B.toggleEdit)
        expect(result.status === 'started' && result.touchesDatabase).toBe(false)
        expect(botpresetLocalState(t.t.session.local).editMode.get()).toBe(true)
    })
})

describe('Botpreset 동작: 더하기, 복사, 지우기', () => {
    it('add 는 OAI2 틀을 복사해 New Preset 으로 더한다(295-303행)', async () => {
        const t = setup()
        await t.run(B.add)
        expect(names(t.db)).toEqual(['A', 'B', 'C', 'New Preset'])
        expect(t.db.botPresets[3]).toEqual({ ...safeStructuredClone(prebuiltPresets.OAI2), name: 'New Preset' })
    })
    it('copy 는 " Copy" 를 붙여 뒤에 더한다(copyPreset)', async () => {
        const t = setup()
        await t.run(B.copy, { index: 1 })
        expect(names(t.db)).toEqual(['A', 'B', 'C', 'B Copy'])
    })
    it('remove: 하나뿐이면 오류 알림이다(244-250행)', async () => {
        const t = setup({ presets: ['Only'] })
        await t.run(B.remove, { index: 0 })
        expect(names(t.db)).toEqual(['Only'])
        expect(t.t.session.stores.alertStore.get()).toMatchObject({ type: 'error', msg: 'ONLY ONE' })
    })
    it('remove: 확인하면 지우고 첫째로 바꾼다(251-258행)', async () => {
        const t = setup({ id: 1 })
        await t.ask(B.remove, { index: 2 }, 'yes')
        expect(names(t.db)).toEqual(['A', 'B'])
        expect(t.db.botPresetsId).toBe(0)
        expect(t.db.temperature).toBe(t.db.botPresets[0].temperature)
    })
    it('remove: 아니라고 하면 그대로이다', async () => {
        const t = setup()
        await t.ask(B.remove, { index: 2 }, 'no')
        expect(names(t.db)).toEqual(['A', 'B', 'C'])
    })
})

describe('Botpreset 동작: 가져오기와 내보내기', () => {
    it('내보내기(type 이 빈 글)는 .risup 를 내려받게 하고 성공을 알린다(226-236행)', async () => {
        const t = setup()
        await t.ask(B.exportPreset, { index: 1 }, '{"type":"","type2":""}')
        expect(t.downloads.length).toBe(1)
        expect(t.downloads[0].name).toBe('B_preset.risup')
        expect(t.t.session.stores.alertStore.get()).toMatchObject({ type: 'normal', msg: 'EXPORTED' })
    })
    it('내보내기 파일의 gzip 머리 시각은 Clock 의 시각이다(AGENTS.md 연결할 때 지킬 것)', async () => {
        const t = setup()
        t.t.clock.value = 1_234_000
        await t.ask(B.exportPreset, { index: 0 }, '{"type":"","type2":""}')
        const expected = await exportPresetRisup(t.db.botPresets[0], 1_234_000)
        expect(Array.from(t.downloads[0].data)).toEqual(Array.from(expected.buf))
    })
    it('내보내기가 실패하면 오류만 알리고 성공 알림을 띄우지 않는다', async () => {
        const t = setup({ downloadThrows: true })
        await t.ask(B.exportPreset, { index: 0 }, '{"type":"","type2":""}')
        expect(t.downloads.length).toBe(0)
        expect(t.t.session.stores.alertStore.get()).toMatchObject({ type: 'error', msg: 'download failed' })
    })
    it('허브(realm)를 고르면 ShowRealmFrameStore 에 preset:<번호> 를 넣는다', async () => {
        const t = setup()
        await t.ask(B.exportPreset, { index: 2 }, '{"type":"realm","type2":""}')
        expect(t.t.session.stores.ShowRealmFrameStore.get()).toBe('preset:2')
        expect(t.downloads.length).toBe(0)
    })
    it('그 밖의 선택(cancel)은 아무것도 하지 않는다', async () => {
        const t = setup()
        await t.ask(B.exportPreset, { index: 2 }, '{"type":"cancel","type2":""}')
        expect(t.downloads.length).toBe(0)
        expect(t.t.session.stores.ShowRealmFrameStore.get()).toBe('')
    })
    it('내보내기 전에 지금 설정을 프리셋에 저장한다(downloadPreset 의 saveCurrentPreset)', async () => {
        const t = setup()
        t.db.temperature = 42
        await t.ask(B.exportPreset, { index: 0 }, '{"type":"","type2":""}')
        expect(t.db.botPresets[0].temperature).toBe(42)
    })
    it('importPreset 은 고른 .risup 를 목록 뒤에 붙인다(305-307행)', async () => {
        const exported = await exportPresetRisup(presetOf('Imported One'), 0)
        const t = setup({ picked: [{ name: 'x_preset.risup', data: exported.buf }] })
        await t.run(B.importPreset)
        expect(names(t.db)).toEqual(['A', 'B', 'C', 'Imported One'])
    })
    it('importPreset: JSON 도 읽고, 고르지 않으면 아무것도 하지 않는다', async () => {
        const json = new TextEncoder().encode(JSON.stringify({ ...presetOf('From Json') }))
        const t = setup({ picked: [{ name: 'x.json', data: json }] })
        await t.run(B.importPreset)
        expect(names(t.db)).toEqual(['A', 'B', 'C', 'From Json'])
        await t.run(B.importPreset)
        expect(names(t.db).length).toBe(4)
    })
})

describe('Botpreset 동작: 비교와 끌기', () => {
    it('toggleDiff 는 두 프리셋을 차례로 고르면 비교 창을 연다(함수 72-91행)', async () => {
        const t = setup()
        const s = botpresetLocalState(t.t.session.local)
        await t.run(B.toggleDiff, { index: 0 })
        expect([s.selectedDiffPreset.get(), s.firstPresetId.get(), s.secondPresetId.get(), s.showDiffModal.get()]).toEqual([0, 0, null, false])
        await t.run(B.toggleDiff, { index: 2 })
        expect([s.selectedDiffPreset.get(), s.firstPresetId.get(), s.secondPresetId.get(), s.showDiffModal.get()]).toEqual([null, 0, 2, true])
        await t.run(B.closeDiff)
        expect([s.selectedDiffPreset.get(), s.firstPresetId.get(), s.secondPresetId.get(), s.showDiffModal.get()]).toEqual([null, null, null, false])
    })
    it('toggleDiff: 고른 것을 다시 누르면 모두 푼다', async () => {
        const t = setup()
        const s = botpresetLocalState(t.t.session.local)
        await t.run(B.toggleDiff, { index: 1 })
        await t.run(B.toggleDiff, { index: 1 })
        expect([s.selectedDiffPreset.get(), s.firstPresetId.get(), s.secondPresetId.get()]).toEqual([null, null, null])
    })
    it('movePreset: 고른 프리셋 번호가 따라간다(함수 28-52행)', async () => {
        const db = { botPresets: ['A', 'B', 'C', 'D'].map(presetOf), botPresetsId: 1 } as unknown as Database
        expect(movePreset(db, 1, 3)).toBe(true)
        expect(names(db)).toEqual(['A', 'C', 'B', 'D'])
        expect(db.botPresetsId).toBe(2)
        expect(movePreset(db, 0, 3)).toBe(true)
        expect(names(db)).toEqual(['C', 'B', 'A', 'D'])
        expect(db.botPresetsId).toBe(1)
        expect(movePreset(db, 3, 0)).toBe(true)
        expect(names(db)).toEqual(['D', 'C', 'B', 'A'])
        expect(db.botPresetsId).toBe(2)
        expect(movePreset(db, 2, 2)).toBe(false)
        expect(movePreset(db, 9, 0)).toBe(false)
        expect(movePreset(db, 0, 5)).toBe(false)
    })
    const dragFields = (types: string[], dragData: string | null = null) => ({ value: null, fields: { dataTransferTypes: types, dragData } })
    const PRESET_DRAG = ['text/plain', 'application/x-risu-preset-drag']
    const rectOf = (top: number, height: number) => ({ clientWidth: 0, clientHeight: height, scrollWidth: 0, scrollHeight: height, scrollTop: 0, scrollLeft: 0, offsetWidth: 0, offsetHeight: height, offsetTop: top, offsetLeft: 0, left: 0, top, right: 0, bottom: top + height, width: 0, height })
    it('끌기: dragStart 는 isDragging 을, dragEnd 는 isDragging 과 dragOverIndex 를 되돌린다(148-169행)', async () => {
        const t = setup()
        const s = botpresetLocalState(t.t.session.local)
        await t.run(B.dragStart)
        expect(s.isDragging.get()).toBe(true)
        s.dragOverIndex.set(2)
        await t.run(B.dragEnd)
        expect([s.isDragging.get(), s.dragOverIndex.get()]).toEqual([false, -1])
    })
    it('끌기: 고치기 모드에서는 dragStart 가 아무것도 하지 않는다(148-151행)', async () => {
        const t = setup()
        await t.run(B.toggleEdit)
        await t.run(B.dragStart)
        expect(botpresetLocalState(t.t.session.local).isDragging.get()).toBe(false)
    })
    it('끌기: 줄 위에서는 위쪽 절반이면 이 순번, 아래쪽 절반이면 다음 순번이다(170-186행)', async () => {
        const t = setup()
        const s = botpresetLocalState(t.t.session.local)
        const over = (clientY: number, types = PRESET_DRAG) => t.run(B.dragOverItem, { index: 1 }, { value: null, fields: { dataTransferTypes: types, clientY }, measures: { self: rectOf(100, 40) } })
        await over(119)
        expect(s.dragOverIndex.get()).toBe(1)
        await over(120)
        expect(s.dragOverIndex.get()).toBe(2)
        s.dragOverIndex.set(-1)
        await over(101, ['Files'])
        expect(s.dragOverIndex.get()).toBe(-1)
    })
    it('끌기: 구분선 위에서는 그 순번이 되고, 벗어나면 -1 이다(120-131행)', async () => {
        const t = setup()
        const s = botpresetLocalState(t.t.session.local)
        await t.run(B.dragOverDivider, { index: 3 }, dragFields(PRESET_DRAG))
        expect(s.dragOverIndex.get()).toBe(3)
        await t.run(B.dragLeave)
        expect(s.dragOverIndex.get()).toBe(-1)
        await t.run(B.dragOverDivider, { index: 3 }, dragFields(['Files']))
        expect(s.dragOverIndex.get()).toBe(-1)
    })
    it('끌기: 구분선에 놓으면 프리셋이 옮겨지고 dragOverIndex 가 -1 이 된다(132-135행, 61-69행)', async () => {
        const t = setup()
        const s = botpresetLocalState(t.t.session.local)
        s.dragOverIndex.set(3)
        await t.run(B.dropDivider, { index: 3 }, dragFields(PRESET_DRAG, '0'))
        expect(names(t.db)).toEqual(['B', 'C', 'A'])
        expect(t.db.botPresetsId).toBe(2)
        expect(s.dragOverIndex.get()).toBe(-1)
    })
    it('끌기: 줄에 놓으면 그때의 dragOverIndex 로 옮긴다, 데이터가 비면 0번을 옮긴다(187-190행, 67행)', async () => {
        const t = setup({ id: 2 })
        const s = botpresetLocalState(t.t.session.local)
        s.dragOverIndex.set(2)
        await t.run(B.dropItem, null, dragFields(PRESET_DRAG, '2'))
        expect(names(t.db)).toEqual(['A', 'B', 'C'])
        s.dragOverIndex.set(3)
        await t.run(B.dropItem, null, dragFields(PRESET_DRAG, ''))
        expect(names(t.db)).toEqual(['B', 'C', 'A'])
        expect(s.dragOverIndex.get()).toBe(-1)
    })
    it('끌기: 프리셋 끌기가 아니면 놓아도 옮기지 않는다(62-64행)', async () => {
        const t = setup()
        await t.run(B.dropDivider, { index: 3 }, dragFields(['Files'], '0'))
        expect(names(t.db)).toEqual(['A', 'B', 'C'])
    })
})

describe('Lorepreset 동작', () => {
    it('select 는 쪽을 바꾼다, 고치기 모드에서는 바꾸지 않는다(24-28행)', async () => {
        const t = setup()
        await t.run(L.select, { index: 1 })
        expect(t.db.loreBookPage).toBe(1)
        await t.run(L.toggleEdit)
        expect(lorepresetLocalState(t.t.session.local).editMode.get()).toBe(true)
        await t.run(L.select, { index: 0 })
        expect(t.db.loreBookPage).toBe(1)
    })
    it('add 는 New LoreBook 을 더한다(58-68행)', async () => {
        const t = setup()
        await t.run(L.add)
        expect(t.db.loreBook[2]).toEqual({ name: 'New LoreBook', data: [] })
    })
    it('setName 은 이름을 바꾼다(30행)', async () => {
        const t = setup()
        await t.run(L.setName, { index: 0 }, 'Renamed')
        expect(t.db.loreBook[0].name).toBe('Renamed')
    })
    it('remove: 확인하면 지우고 쪽을 0 으로 한다(35-48행)', async () => {
        const t = setup()
        await t.run(L.select, { index: 1 })
        await t.ask(L.remove, { index: 1 }, 'yes')
        expect(t.db.loreBook.map((l) => l.name)).toEqual(['L1'])
        expect(t.db.loreBookPage).toBe(0)
    })
    it('remove: 하나뿐이면 묻지 않고 끝낸다, 아니라고 하면 그대로이다', async () => {
        const t = setup()
        await t.ask(L.remove, { index: 0 }, 'no')
        expect(t.db.loreBook.length).toBe(2)
        t.db.loreBook.splice(1)
        await t.run(L.remove, { index: 0 })
        expect(t.db.loreBook.length).toBe(1)
        expect(t.t.session.stores.alertStore.get().type).toBe('none')
    })
})

describe('ListedPersona 동작', () => {
    it('select 는 페르소나를 바꾸고 close 를 부른다(28-31행)', async () => {
        const t = setup()
        t.db.username = 'edited'
        await t.run(P.select, { index: 1, close: t.ref('close') })
        expect(t.db.personas[0].name).toBe('edited')
        expect([t.db.selectedPersona, t.db.username, t.db.personaPrompt, t.db.userNote]).toEqual([1, 'P1', 'p1', 'n1'])
        expect(t.events).toEqual([{ name: 'close', input: null }])
    })
    it('없는 순번은 무시한다', async () => {
        const t = setup()
        await t.run(P.select, { index: 5, close: t.ref('close') })
        expect(t.db.selectedPersona).toBe(0)
        expect(t.events).toEqual([])
    })
})
