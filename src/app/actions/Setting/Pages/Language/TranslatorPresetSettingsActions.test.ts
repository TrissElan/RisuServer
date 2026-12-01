import { describe, expect, it } from 'vitest'
import type { Database } from '../../../../../domain/database'
import { decodeTranslatorPresetFile } from '../../../../../formats/translatorPreset/translatorPresetFile'
import { languageFor } from '../../../../../shared/lang'
import { createCheckedActionRegistry, createFakeDb, createTestSession, flushMicrotasks, yieldTurn } from '../../../../session/session.testkit'
import { registerLanguagePageActions } from './index'
import { TRANSLATOR_PRESET_SETTINGS_ACTION as A } from './TranslatorPresetSettingsActions'

const PRESETS = () => [{ name: 'Default', prompt: 'p0', maxResponse: 500 }, { name: 'Second', prompt: 'p1', maxResponse: 100 }]

function setup() {
    const t = createTestSession({ db: createFakeDb({ translatorPresets: PRESETS(), translatorPresetId: 0, translatorPrompt: 'p0', translatorMaxResponse: 500 } as Partial<Database>) })
    const registry = createCheckedActionRegistry(t)
    const downloads: { name: string, data: Uint8Array }[] = []
    const picked: { name: string, data: Uint8Array }[] = []
    registerLanguagePageActions(registry, {
        logger: t.logger,
        getDatabase: () => t.db,
        getLanguage: () => languageFor('en'),
        clock: t.clock,
        getEnv: () => ({ downloadFile: async (f) => { downloads.push(f) }, pickFiles: async () => picked.splice(0, 1) }),
    })
    // 묻는 창이 뜰 때마다 차례로 답을 넣는다
    const start = async (name: string, answers: string[] = [], input: unknown = null) => {
        const seen: { type: string, msg: string }[] = []
        const off = t.session.stores.alertStore.onChange((value) => {
            if (value.type !== 'ask' && value.type !== 'input') {
                return
            }
            seen.push({ type: value.type, msg: value.msg })
            const next = answers.shift()
            queueMicrotask(() => { void yieldTurn().then(() => t.session.stores.alertStore.set({ type: 'none', msg: next ?? '' })) })
        })
        const result = registry.start(t.session, name, null, input)
        if (result.status !== 'started') {
            throw new Error('거절됨')
        }
        await result.done
        await flushMicrotasks()
        off()
        return seen
    }
    return { t, db: t.db as any, start, downloads, picked, registry }
}

describe('TranslatorPresetSettings 동작', () => {
    it('프리셋을 고르면 옛 칸이 따라온다', async () => {
        const s = setup()
        await s.start(A.selectPreset, [], '1')
        expect(s.db.translatorPresetId).toBe(1)
        expect(s.db.translatorPrompt).toBe('p1')
        expect(s.db.translatorMaxResponse).toBe(100)
    })
    it('더하면 새 프리셋을 고른다', async () => {
        const s = setup()
        await s.start(A.add)
        expect(s.db.translatorPresets.map((p: any) => p.name)).toEqual(['Default', 'Second', 'New Preset'])
        expect(s.db.translatorPresetId).toBe(2)
    })
    it('이름 바꾸기: 묻는 글과 기본값, 빈 답은 무시', async () => {
        const s = setup()
        const seen = await s.start(A.rename, ['Renamed'])
        expect(seen).toEqual([{ type: 'input', msg: 'Enter new name for Default' }])
        expect(s.db.translatorPresets[0].name).toBe('Renamed')
        await s.start(A.rename, ['   '])
        expect(s.db.translatorPresets[0].name).toBe('Renamed')
    })
    it('지우기: 확인을 거치고, 하나뿐이면 오류', async () => {
        const s = setup()
        const seen = await s.start(A.remove, ['no'])
        expect(seen).toEqual([{ type: 'ask', msg: `${languageFor('en').removeConfirm}Default` }])
        expect(s.db.translatorPresets.length).toBe(2)
        await s.start(A.remove, ['yes'])
        expect(s.db.translatorPresets.map((p: any) => p.name)).toEqual(['Second'])
        expect(s.db.translatorPresetId).toBe(0)
        expect(s.db.translatorPrompt).toBe('p1')
        await s.start(A.remove)
        expect(s.t.session.stores.alertStore.get()).toMatchObject({ type: 'error', msg: 'There must be at least one preset.' })
    })
    it('내려받은 파일을 가져오면 같은 프리셋이 더해진다', async () => {
        const s = setup()
        await s.start(A.exportPreset)
        expect(s.downloads.length).toBe(1)
        expect(s.downloads[0].name).toBe('translator_preset_Default.risutl')
        expect(await decodeTranslatorPresetFile(s.downloads[0].data)).toEqual({ name: 'Default', prompt: 'p0', maxResponse: 500 })
        expect(s.t.session.stores.alertStore.get()).toMatchObject({ type: 'normal', msg: languageFor('en').successExport })
        s.picked.push(s.downloads[0])
        await s.start(A.importPreset)
        expect(s.db.translatorPresets.length).toBe(3)
        expect(s.db.translatorPresetId).toBe(2)
        expect(s.t.session.stores.alertStore.get()).toMatchObject({ type: 'normal', msg: languageFor('en').successImport })
    })
    it('깨진 파일은 오류로 알리고 목록을 바꾸지 않는다', async () => {
        const s = setup()
        s.picked.push({ name: 'x', data: new Uint8Array([1, 2, 3]) })
        await s.start(A.importPreset)
        expect(s.t.session.stores.alertStore.get()).toMatchObject({ type: 'error', msg: 'Error: Invalid translator preset file.' })
        expect(s.db.translatorPresets.length).toBe(2)
    })
    it('응답 크기와 프롬프트는 지금 프리셋과 옛 칸에 쓴다', async () => {
        const s = setup()
        await s.start(A.setMaxResponse, [], 300)
        await s.start(A.setPrompt, [], 'new')
        expect(s.db.translatorPresets[0]).toEqual({ name: 'Default', prompt: 'new', maxResponse: 300 })
        expect(s.db.translatorMaxResponse).toBe(300)
        expect(s.db.translatorPrompt).toBe('new')
        // 칸이 비면 null 이 들어가고 동기화가 값을 되돌린다(원본과 같다)
        await s.start(A.setMaxResponse, [], null)
        expect(s.db.translatorPresets[0].maxResponse).toBe(1000)
    })
    it('틀린 입력은 거절한다', async () => {
        const s = setup()
        expect(s.registry.start(s.t.session, A.setMaxResponse, null, 'x').status).toBe('rejected')
        expect(s.registry.start(s.t.session, A.setPrompt, null, 3).status).toBe('rejected')
    })
})
