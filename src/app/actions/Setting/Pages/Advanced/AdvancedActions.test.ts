import { describe, expect, it } from 'vitest'
import type { Database } from '../../../../../domain/database'
import { languageFor } from '../../../../../shared/lang'
import { createCheckedActionRegistry, createFakeDb, createTestSession } from '../../../../session/session.testkit'
import { createRunner } from '../../../core/parentActions.testkit'
import { BAN_CHARACTER_SET_SETTINGS_ACTION } from './BanCharacterSetSettingsActions'
import { CUSTOM_MODELS_SETTINGS_ACTION, customModelsLocalState } from './CustomModelsSettingsActions'
import { CUSTOM_SIDEBAR_CONFIG_BUTTON_ACTION } from './CustomSidebarConfigButtonActions'
import { getRequestLog } from './requestLog'
import { SETTINGS_EXPORT_BUTTONS_ACTION } from './SettingsExportButtonsActions'
import { registerAdvancedPageActions } from './index'

const MODELS = () => [
    { id: 'xcustom:::aaa', internalId: 'gpt-x', url: 'https://a.test', tokenizer: 1, format: 0, key: 'k1', name: 'A', params: '', flags: [0, 8] },
    { id: 'xcustom:::bbb', internalId: '', url: '', tokenizer: 0, format: 2, key: '', name: 'B', params: '', flags: [] },
]

function setup(dbExtra: Record<string, unknown> = {}) {
    const t = createTestSession({ db: createFakeDb({ banCharacterset: [], customModels: MODELS(), statics: { messages: 2, imports: 1 }, ...dbExtra } as Partial<Database>) })
    const registry = createCheckedActionRegistry(t)
    const downloads: { name: string, text: string }[] = []
    const copied: string[] = []
    let idCounter = 0
    registerAdvancedPageActions(registry, {
        getDatabase: () => t.db,
        getLanguage: () => languageFor('en'),
        ids: { uuid: () => `id-${++idCounter}` },
        getEnv: () => ({
            downloadFile: async (f) => { downloads.push({ name: f.name, text: new TextDecoder().decode(f.data) }) },
            copyText: async (text: string) => { copied.push(text) },
        }),
        getFetchLogs: () => [{ date: '1:00:00 PM', url: 'https://x.test', body: '{}', header: '{}', response: 'ok', success: true }],
        protocolOf: () => 'https:',
    })
    const runner = createRunner(registry, t.session)
    const run = (name: string, args: unknown = null, input: unknown = null) => runner(name, args, input)
    return { t, db: t.db as any, run, downloads, copied }
}

describe('BanCharacterSetSettings 동작', () => {
    it('목록에 있으면 빼고 없으면 더한다. 목록에 없는 이름은 거절한다', async () => {
        const s = setup({ banCharacterset: ['Hani'] })
        await s.run(BAN_CHARACTER_SET_SETTINGS_ACTION.toggle, { set: 'Latn' })
        expect(s.db.banCharacterset).toEqual(['Hani', 'Latn'])
        await s.run(BAN_CHARACTER_SET_SETTINGS_ACTION.toggle, { set: 'Hani' })
        expect(s.db.banCharacterset).toEqual(['Latn'])
        expect((await s.run(BAN_CHARACTER_SET_SETTINGS_ACTION.toggle, { set: 'Zzzz' })).status).toBe('rejected')
    })
})

describe('CustomModelsSettings 동작', () => {
    const A = CUSTOM_MODELS_SETTINGS_ACTION
    const at = (index: number, id: string, extra: Record<string, unknown> = {}) => ({ index, id, ...extra })
    it('위·아래로 옮긴다(끝에서는 아무 일도 없다)', async () => {
        const s = setup()
        await s.run(A.moveUp, at(0, 'xcustom:::aaa'))
        expect(s.db.customModels.map((m: any) => m.name)).toEqual(['A', 'B'])
        await s.run(A.moveDown, at(0, 'xcustom:::aaa'))
        expect(s.db.customModels.map((m: any) => m.name)).toEqual(['B', 'A'])
        await s.run(A.moveDown, at(1, 'xcustom:::aaa'))
        expect(s.db.customModels.map((m: any) => m.name)).toEqual(['B', 'A'])
        await s.run(A.moveUp, at(1, 'xcustom:::aaa'))
        expect(s.db.customModels.map((m: any) => m.name)).toEqual(['A', 'B'])
    })
    it('화면의 번호와 id 가 어긋나면 무시한다', async () => {
        const s = setup()
        await s.run(A.moveDown, at(0, 'xcustom:::bbb'))
        await s.run(A.remove, at(5, 'xcustom:::zzz'))
        await s.run(A.setText, at(1, 'xcustom:::aaa', { field: 'name' }), 'X')
        expect(s.db.customModels.map((m: any) => m.name)).toEqual(['A', 'B'])
    })
    it('지우면 목록과 열린 목록에서 뺀다', async () => {
        const s = setup()
        await s.run(A.toggleOpen, { id: 'xcustom:::aaa' })
        expect(customModelsLocalState(s.t.session.local).openedModels.get().has('xcustom:::aaa')).toBe(true)
        await s.run(A.remove, at(0, 'xcustom:::aaa'))
        expect(s.db.customModels.map((m: any) => m.id)).toEqual(['xcustom:::bbb'])
        expect(customModelsLocalState(s.t.session.local).openedModels.get().size).toBe(0)
        await s.run(A.toggleOpen, { id: 'xcustom:::bbb' })
        await s.run(A.toggleOpen, { id: 'xcustom:::bbb' })
        expect(customModelsLocalState(s.t.session.local).openedModels.get().size).toBe(0)
    })
    it('글 칸, 토크나이저, 형식, 플래그', async () => {
        const s = setup()
        await s.run(A.setText, at(0, 'xcustom:::aaa', { field: 'params' }), 'a=1')
        await s.run(A.setTokenizer, at(0, 'xcustom:::aaa'), '16')
        await s.run(A.setFormat, at(0, 'xcustom:::aaa'), '18')
        await s.run(A.toggleFlag, at(0, 'xcustom:::aaa', { flag: 0 }))
        await s.run(A.toggleFlag, at(0, 'xcustom:::aaa', { flag: 24 }))
        expect(s.db.customModels[0]).toMatchObject({ params: 'a=1', tokenizer: 16, format: 18, flags: [8, 24] })
    })
    it('받을 수 없는 칸, 선택지, 플래그는 거절한다', async () => {
        const s = setup()
        expect((await s.run(A.setText, at(0, 'xcustom:::aaa', { field: 'id' }), 'x')).status).toBe('rejected')
        expect((await s.run(A.setText, at(0, 'xcustom:::aaa', { field: '__proto__' }), 'x')).status).toBe('rejected')
        expect((await s.run(A.setTokenizer, at(0, 'xcustom:::aaa'), '12')).status).toBe('rejected')
        expect((await s.run(A.setFormat, at(0, 'xcustom:::aaa'), '10')).status).toBe('rejected')
        expect((await s.run(A.toggleFlag, at(0, 'xcustom:::aaa', { flag: 11 }))).status).toBe('rejected')
    })
    it('추가: 빈 모델과 새 id', async () => {
        const s = setup()
        await s.run(A.add)
        expect(s.db.customModels[2]).toEqual({ internalId: '', url: '', tokenizer: 0, format: 0, id: 'xcustom:::id-1', key: '', name: '', params: '', flags: [] })
    })
})

describe('CustomSidebarConfigButton 동작', () => {
    it('열린 창 상태를 켠다', async () => {
        const s = setup()
        await s.run(CUSTOM_SIDEBAR_CONFIG_BUTTON_ACTION.open)
        expect(s.t.session.stores.customSideBarConfigDialogStore.open).toBe(true)
    })
})

describe('SettingsExportButtons 동작', () => {
    const A = SETTINGS_EXPORT_BUTTONS_ACTION
    it('요청 기록 글(원본 getRequestLog 의 모양)', async () => {
        const s = setup()
        await s.run(A.showLog)
        const shown = s.t.session.stores.alertStore.get()
        expect(shown.type).toBe('markdown')
        expect(shown.msg).toBe('## 1:00:00 PM\n\n* Request URL\n\n\n```json\nhttps://x.test\n```\n\n\n* Request Body\n\n\n```json\n{}\n```\n\n\n* Request Header\n\n\n```json\n{}\n```\n\n\n* Response Body\n\n\n```json\nok\n```\n\n\n* Response Success\n\n\n```json\ntrue\n```\n\n\n')
        expect(getRequestLog([])).toBe('')
    })
    it('통계 표', async () => {
        const s = setup()
        await s.run(A.showStatistics)
        expect(s.t.session.stores.alertStore.get().msg).toBe(`| Type | Value |\n| --- | --- |\n| messages | 2 |\n| imports | 1 |\n\n\n<small>${languageFor('en').staticsDisclaimer}</small>`)
    })
    it('설정 내보내기: 비밀·캐릭터 칸을 빼고 meta 를 붙여 내려받고 같은 글을 클립보드에 쓴다', async () => {
        const s = setup({ openAIKey: 'sk-secret', proxyKey: 'p', hypaModel: 'custom', characters: [{ name: 'x' }], aiModel: 'gpt4o', temperature: 70 })
        await s.run(A.exportSettings)
        expect(s.downloads.length).toBe(1)
        expect(s.downloads[0].name).toBe('risuai-settings-report.json')
        const json = JSON.parse(s.downloads[0].text)
        expect(json.aiModel).toBe('gpt4o')
        for (const removed of ['openAIKey', 'proxyKey', 'hypaModel', 'characters', 'customModels']) {
            expect(json).not.toHaveProperty(removed)
        }
        expect(json.meta).toEqual({ isTauri: false, isNodeServer: true, protocol: 'https:' })
        expect(s.downloads[0].text).toBe(JSON.stringify(json, null, 2))
        expect(s.copied).toEqual([s.downloads[0].text])
        expect(s.t.session.stores.alertStore.get()).toMatchObject({ type: 'normal', msg: languageFor('en').settingsExported })
        // 원본 DB 는 고치지 않는다
        expect(s.db.openAIKey).toBe('sk-secret')
    })
})
