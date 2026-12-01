import { describe, expect, it } from 'vitest'
import type { Database } from '../../../../../domain/database'
import type { RisuModule } from '../../../../../domain/module'
import { exportModuleCharxToBuffer } from '../../../../../formats/module/moduleCharx'
import type { ModuleCharxExportDeps } from '../../../../../formats/module/moduleCharx'
import { encodeRisum } from '../../../../../formats/module/moduleFile'
import { languageFor } from '../../../../../shared/lang'
import { createCheckedActionRegistry, createFakeDb, createTestSession, flushMicrotasks, yieldTurn } from '../../../../session/session.testkit'
import { createRunner, registerParentActions } from '../../../core/parentActions.testkit'
import { MODULE_CHAT_MENU_ACTION as C, MODULE_MENU_ACTION as M, MODULE_SETTINGS_ACTION as A, moduleMenuLocalState, moduleSettingsLocalState, registerModulePageActions } from './index'

// 기대값은 원본 reference/src/lib/Setting/Pages/Module/ 의 핸들러와 reference/src/ts/process/modules.ts 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewSettingModule.test.ts.
const en = languageFor('en')
const text = (s: string) => new TextEncoder().encode(s)
const decode = (u: Uint8Array) => new TextDecoder().decode(u)
const mod = (id: string, name: string, extra: Partial<RisuModule> = {}): RisuModule => ({ id, name, description: `${name} desc`, ...extra })

function setup(opts: { db?: Record<string, unknown>, selectedCharID?: number } = {}) {
    const db = createFakeDb({ modules: [], enabledModules: [], characters: [], characterOrder: [], globalscript: [], ...opts.db } as Partial<Database>) as any
    const t = createTestSession({ db })
    t.session.stores.selectedCharID.set(opts.selectedCharID ?? -1)
    // touchesDatabase 깃발이 맞는지(거짓인 동작이 DB 를 고치면 시험이 실패한다)도 함께 본다.
    const registry = createCheckedActionRegistry({ logger: t.logger, db })
    const picked: { name: string, data: Uint8Array }[] = []
    const pickCalls: { accept: string[], multiple?: 'multiple' | 'single' }[] = []
    const downloads: { name: string, data: Uint8Array }[] = []
    const saved: { data: Uint8Array, customId?: string, fileName?: string }[] = []
    const assetStore = new Map<string, Uint8Array>()
    const progress: unknown[] = []
    let n = 0
    const saveAsset = async (data: Uint8Array, customId?: string, fileName?: string) => {
        saved.push({ data, customId, fileName })
        const path = `assets/saved-${saved.length}.${fileName ?? 'png'}`
        assetStore.set(path, data)
        return path
    }
    const exportDeps = (): ModuleCharxExportDeps => ({
        readImage: async (p) => assetStore.get(p),
        loadAsset: async (p) => assetStore.get(p),
        saveAsset,
        reencodeImage: async (i) => i,
        compressImage: async (d) => d,
        reencodeJpeg: async (i) => i,
        getNoneImage: async () => Uint8Array.of(1, 2, 3),
        set: (d) => { progress.push(d) },
        newId: () => `eid-${++n}`,
        sleep: async () => {},
        now: () => 1700000000000,
        timeZone: () => 'UTC',
    })
    let confirmLow = true
    const importCalls: string[] = []
    registerModulePageActions(registry, {
        logger: t.logger,
        getDatabase: () => db,
        getLanguage: () => en,
        ids: { uuid: () => `uuid-${++n}` },
        getEnv: () => ({
            pickFiles: async (accept: string[], multiple?: 'multiple' | 'single') => { pickCalls.push({ accept, multiple }); return picked.splice(0) },
            downloadFile: async (f) => { downloads.push(f) },
        }),
        saveAsset,
        cardImport: () => ({
            assets: { saveAsset },
            progress: { set: () => {} },
            prompts: { inputCardPassword: async () => '', confirmLowLevelAccess: async () => confirmLow },
            ids: { newId: () => `iid-${++n}` },
            sleeper: { sleep: async () => {} },
        }),
        cardExport: exportDeps,
        importMcpModule: async () => { importCalls.push('mcp'); db.modules.push(mod('mcp-new', 'MCP')) },
    })
    const parent = registerParentActions(registry, ['close'])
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
    const alertOf = () => t.session.stores.alertStore.get()
    return { t, db, run, ask, picked, pickCalls, downloads, saved, assetStore, progress, parent, importCalls, alertOf, exportDeps, setConfirmLow(v: boolean) { confirmLow = v }, registry }
}

describe('ModuleSettings 동작: 목록', () => {
    it('setSearch 는 검색어를 지역 상태에 둔다', async () => {
        const s = setup()
        await s.run(A.setSearch, null, 'abc')
        expect(moduleSettingsLocalState(s.t.session.local).moduleSearch.get()).toBe('abc')
        expect((await s.run(A.setSearch, null, 3)).status).toBe('rejected')
    })
    it('toggleEnabled: 켜고 끄고, 캐릭터로 바꾸기 모드를 끈다. 없는 id 는 무시한다', async () => {
        const s = setup({ db: { modules: [mod('a', 'A'), mod('b', 'B')] } })
        moduleSettingsLocalState(s.t.session.local).charConversionMode.set(true)
        await s.run(A.toggleEnabled, { id: 'a' })
        expect(s.db.enabledModules).toEqual(['a'])
        expect(moduleSettingsLocalState(s.t.session.local).charConversionMode.get()).toBe(false)
        await s.run(A.toggleEnabled, { id: 'b' })
        await s.run(A.toggleEnabled, { id: 'a' })
        expect(s.db.enabledModules).toEqual(['b'])
        await s.run(A.toggleEnabled, { id: 'zzz' })
        expect(s.db.enabledModules).toEqual(['b'])
        expect((await s.run(A.toggleEnabled, { id: 1 })).status).toBe('rejected')
    })
    it('toggleCharConversion 은 모드를 뒤집는다', async () => {
        const s = setup()
        await s.run(A.toggleCharConversion)
        expect(moduleSettingsLocalState(s.t.session.local).charConversionMode.get()).toBe(true)
        await s.run(A.toggleCharConversion)
        expect(moduleSettingsLocalState(s.t.session.local).charConversionMode.get()).toBe(false)
    })
    it('convert: 모듈 내용으로 캐릭터를 만들어 뒤에 넣고 알린다. MCP 모듈은 만들지 못해 서버 기록에 남는다', async () => {
        const s = setup({ db: { modules: [mod('a', 'A', { lorebook: [{ key: 'k', comment: 'c', content: 'x', mode: 'normal', insertorder: 1, alwaysActive: false, secondkey: '', selective: false }] }), mod('m', 'M', { mcp: { url: 'x' } })] } })
        await s.run(A.convert, { id: 'a' })
        expect(s.db.characters.length).toBe(1)
        expect(s.db.characters[0]).toMatchObject({ name: 'A', creatorNotes: 'A desc' })
        expect(s.db.characters[0].globalLore.length).toBe(1)
        expect(s.db.characterOrder.length).toBeGreaterThan(0)
        expect(s.alertOf()).toMatchObject({ type: 'normal', msg: en.successfullyConverted })
        await s.run(A.convert, { id: 'm' })
        expect(s.db.characters.length).toBe(1)
        expect(s.t.logger.errors.length).toBe(1)
    })
    it('remove: 확인하면 지우고 켜기 목록에서도 뺀다. 거절하면 그대로. 확인창 글은 removeConfirm + 이름', async () => {
        const s = setup({ db: { modules: [mod('a', 'A'), mod('b', 'B')], enabledModules: ['a', 'b'] } })
        await s.ask(A.remove, { id: 'a' }, 'no')
        expect(s.db.modules.length).toBe(2)
        const result = s.registry.start(s.t.session, A.remove, { id: 'a' }, null)
        await flushMicrotasks()
        await yieldTurn()
        expect(s.alertOf()).toMatchObject({ type: 'ask', msg: en.removeConfirm + 'A' })
        s.t.session.stores.alertStore.set({ type: 'none', msg: 'yes' })
        if (result.status === 'started') {
            await result.done
        }
        expect(s.db.modules.map((m: RisuModule) => m.id)).toEqual(['b'])
        expect(s.db.enabledModules).toEqual(['b'])
    })
    it('remove: 확인창이 열려 있는 동안 다른 곳에서 지워졌으면 아무것도 더 지우지 않는다', async () => {
        const s = setup({ db: { modules: [mod('a', 'A'), mod('b', 'B')] } })
        const result = s.registry.start(s.t.session, A.remove, { id: 'a' }, null)
        await flushMicrotasks()
        await yieldTurn()
        s.db.modules.splice(0, 1)
        s.t.session.stores.alertStore.set({ type: 'none', msg: 'yes' })
        if (result.status === 'started') {
            await result.done
        }
        expect(s.db.modules.map((m: RisuModule) => m.id)).toEqual(['b'])
    })
    it('importMcp 는 MCP 가져오기를 부르고 DB 바뀜을 알린다', async () => {
        const s = setup()
        await s.run(A.importMcp)
        expect(s.importCalls).toEqual(['mcp'])
        expect(s.db.modules.length).toBe(1)
    })
})

describe('ModuleSettings 동작: 화면 바꾸기', () => {
    it('add: 빈 모듈을 목록 뒤에 넣고 만들기 화면(1)으로. 아이콘 숨기기 칸의 처음 값(false)이 쓰인다', async () => {
        const s = setup({ db: { modules: [mod('a', 'A')] } })
        await s.run(A.add)
        expect(s.db.modules.length).toBe(2)
        expect(s.db.modules[1]).toEqual({ name: '', description: '', id: 'uuid-1', hideIcon: false })
        const state = moduleSettingsLocalState(s.t.session.local)
        expect([state.mode.get(), state.tempModuleId.get()]).toEqual([1, 'uuid-1'])
    })
    it('edit: 고치기 화면(2)으로. 없는 id 는 무시한다', async () => {
        const s = setup({ db: { modules: [mod('a', 'A'), mod('b', 'B')] } })
        await s.run(A.edit, { id: 'b' })
        const state = moduleSettingsLocalState(s.t.session.local)
        expect([state.mode.get(), state.tempModuleId.get(), state.editModuleIndex.get()]).toEqual([2, 'b', 1])
        expect(s.db.modules[1].hideIcon).toBe(false)
        expect(s.db.modules[0].hideIcon).toBeUndefined()
        await s.run(A.edit, { id: 'zzz' })
        expect(state.tempModuleId.get()).toBe('b')
    })
    it('closeCreate, finishEdit 은 목록(0)으로 되돌린다', async () => {
        const s = setup({ db: { modules: [mod('a', 'A')] } })
        const state = moduleSettingsLocalState(s.t.session.local)
        state.mode.set(1)
        await s.run(A.closeCreate)
        expect(state.mode.get()).toBe(0)
        state.mode.set(2)
        await s.run(A.finishEdit)
        expect(state.mode.get()).toBe(0)
    })
})

describe('ModuleSettings 동작: 내려받기', () => {
    it('CharX 를 고르면 .module.charx 파일을 내려받고 성공 알림을 띄운다', async () => {
        const s = setup({ db: { modules: [mod('a', 'My Module')] } })
        await s.ask(A.exportModule, { id: 'a' }, '0')
        expect(s.downloads.map((d) => d.name)).toEqual(['My Module.module.charx'])
        expect(s.downloads[0].data.length).toBeGreaterThan(0)
        expect(s.alertOf()).toMatchObject({ type: 'normal', msg: en.successExport })
    })
    it('RisuM(Legacy)를 고르면 .risum 파일이고 에셋을 하나씩 읽을 때마다 진행 글을 띄운다', async () => {
        const s = setup({ db: { modules: [mod('a', 'Legacy', { assets: [['a.png', 'assets/a.png', 'png'], ['b.png', 'assets/b.png', 'png']] })] } })
        s.assetStore.set('assets/a.png', Uint8Array.of(1))
        const waits: string[] = []
        s.t.session.stores.alertStore.onChange?.((v: { type: string, msg: string }) => { if (v.type === 'wait') { waits.push(v.msg) } })
        await s.ask(A.exportModule, { id: 'a' }, '1')
        expect(s.downloads.map((d) => d.name)).toEqual(['Legacy.risum'])
        expect(waits).toEqual(['Loading... (Adding Assets 0 / 2)', 'Loading... (Adding Assets 1 / 2)'])
        const expected = await encodeRisum(s.db.modules[0], { readImage: async (p) => s.assetStore.get(p), compressImage: async (d) => d })
        expect(Array.from(s.downloads[0].data)).toEqual(Array.from(expected))
        expect(s.alertOf()).toMatchObject({ type: 'normal', msg: en.successExport })
    })
    it('CharX 내보내기가 실패하면 오류만 알리고 내려받지도, 성공 알림을 띄우지도 않는다(원본 결함을 고친 것)', async () => {
        const s = setup({ db: { modules: [mod('m', 'MCP', { mcp: { url: 'x' } })] } })
        await s.ask(A.exportModule, { id: 'm' }, '0')
        expect(s.downloads).toEqual([])
        expect(s.alertOf().type).toBe('error')
        expect(s.alertOf().msg).toContain('MCP modules are not supported')
    })
    it('고른 값이 숫자가 아니면 Legacy 로 간다(원본 parseInt 의 NaN 이 0 이 아니다)', async () => {
        const s = setup({ db: { modules: [mod('a', 'Odd')] } })
        await s.ask(A.exportModule, { id: 'a' }, 'x')
        expect(s.downloads.map((d) => d.name)).toEqual(['Odd.risum'])
    })
})

describe('ModuleSettings 동작: 가져오기', () => {
    it('파일을 고르지 않으면 아무 일도 없다', async () => {
        const s = setup()
        await s.run(A.importModule)
        expect(s.db.modules).toEqual([])
        expect(s.alertOf().type).toBe('none')
    })
    it('JSON 모듈: 새 id 를 주고 mcp 를 지운다. 낮은 수준 접근이 켜져 있으면 확인창을 거치고 거절하면 가져오지 않는다', async () => {
        const s = setup()
        s.picked.push({ name: 'm.json', data: text(JSON.stringify({ type: 'risuModule', id: 'old', name: 'N', description: 'd', mcp: { url: 'x' } })) })
        await s.run(A.importModule)
        expect(s.db.modules).toEqual([{ type: 'risuModule', id: 'iid-1', name: 'N', description: 'd' }])
        s.picked.push({ name: 'm.json', data: text(JSON.stringify({ type: 'risuModule', id: 'old', name: 'L', description: 'd', lowLevelAccess: true })) })
        await s.ask(A.importModule, null, 'no')
        expect(s.db.modules.length).toBe(1)
        s.picked.push({ name: 'm.json', data: text(JSON.stringify({ type: 'risuModule', id: 'old', name: 'L', description: 'd', lowLevelAccess: true })) })
        await s.ask(A.importModule, null, 'yes')
        expect(s.db.modules.map((m: RisuModule) => m.name)).toEqual(['N', 'L'])
    })
    it('JSON 로어북, 정규식, 외부 로어북(entries)을 모듈로 바꾼다', async () => {
        const s = setup()
        const lore = { key: 'a', comment: 'c', content: 'x', mode: 'normal', insertorder: 1, alwaysActive: false, secondkey: '', selective: false }
        s.picked.push({ name: 'l.json', data: text(JSON.stringify({ type: 'risu', ver: 1, data: [lore] })) })
        await s.run(A.importModule)
        s.picked.push({ name: 'r.json', data: text(JSON.stringify({ type: 'regex', data: [{ comment: '', in: 'a', out: 'b', type: 'editinput' }], name: 'RX' })) })
        await s.run(A.importModule)
        s.picked.push({ name: 'e.json', data: text(JSON.stringify({ name: 'EX', entries: { 0: { keys: ['k'], content: 'c', comment: 'cm', enabled: true, insertion_order: 1, case_sensitive: false, name: 'n', priority: 1, id: 0, constant: false, selective: false, secondary_keys: [] } } })) })
        await s.run(A.importModule)
        expect(s.db.modules.map((m: RisuModule) => [m.name, m.description])).toEqual([
            ['Imported Lorebook', 'Converted from risu lorebook'], ['RX', 'Converted from risu regex'], ['EX', 'Converted from external lorebook'],
        ])
        expect(s.db.modules[0].lorebook).toEqual([lore])
        expect(s.db.modules[2].lorebook.length).toBe(1)
    })
    it('알아볼 수 없는 JSON: 이름이나 id 가 없는 risuModule 은 오류 알림, 그 밖은 일반 알림(원본 글 그대로)', async () => {
        const s = setup()
        s.picked.push({ name: 'x.json', data: text(JSON.stringify({ type: 'risuModule', id: 'a' })) })
        await s.run(A.importModule)
        expect(s.alertOf()).toMatchObject({ type: 'error', msg: en.errors.noData })
        s.t.session.stores.alertStore.set({ type: 'none', msg: '' })
        s.picked.push({ name: 'x.json', data: text('not json') })
        await s.run(A.importModule)
        expect(s.alertOf()).toMatchObject({ type: 'normal', msg: en.errors.noData })
        expect(s.db.modules).toEqual([])
    })
    it('.risum: 에셋을 저장하고 새 id 로 목록에 넣는다', async () => {
        const s = setup()
        const source = mod('orig', 'Packed', { assets: [['pic.png', 'assets/pic.png', 'png']] })
        const data = await encodeRisum(source, { readImage: async () => Uint8Array.of(7, 8), compressImage: async (d) => d })
        s.picked.push({ name: 'p.risum', data })
        await s.run(A.importModule)
        expect(s.db.modules.length).toBe(1)
        expect(s.db.modules[0]).toMatchObject({ name: 'Packed', id: 'iid-1' })
        expect(s.db.modules[0].assets[0][0]).toBe('pic.png')
        expect(s.saved.length).toBe(1)
    })
    it('.risum 가 아닌 바이트는 noData 오류를 알린다', async () => {
        const s = setup()
        s.picked.push({ name: 'p.risum', data: Uint8Array.of(1, 2, 3) })
        await s.run(A.importModule)
        expect(s.alertOf()).toMatchObject({ type: 'error', msg: en.errors.noData })
    })
    it('.charx: 내보낸 파일을 다시 가져오면 모듈이 되고 성공 알림을 띄운다. 깨진 파일은 noData 뒤 성공 알림(원본 순서)', async () => {
        const s = setup()
        const exported = await exportModuleCharxToBuffer(mod('a', 'Round', { lorebook: [] }), s.exportDeps())
        s.picked.push({ name: exported.fileName, data: exported.data })
        await s.run(A.importModule)
        expect(s.db.modules.map((m: RisuModule) => m.name)).toEqual(['Round'])
        expect(s.alertOf()).toMatchObject({ type: 'normal', msg: en.successImport })
        s.picked.push({ name: 'bad.charx', data: Uint8Array.of(1, 2, 3) })
        await s.run(A.importModule)
        expect(s.db.modules.length).toBe(1)
        expect(s.alertOf().type).toBe('error')
    })
})

describe('ModuleMenu 동작', () => {
    const base = () => setup({ db: { modules: [mod('a', 'Alpha'), mod('b', 'Beta')] } })
    it('글 칸과 체크 칸을 그 모듈에만 쓴다. 없는 id 는 무시하고 틀린 입력은 거절한다', async () => {
        const s = base()
        await s.run(M.setName, { id: 'b' }, 'Beta2')
        await s.run(M.setDescription, { id: 'b' }, 'D')
        await s.run(M.setNamespace, { id: 'b' }, 'ns')
        await s.run(M.setCustomModuleToggle, { id: 'b' }, 'toggle')
        await s.run(M.setBackgroundEmbedding, { id: 'b' }, '<p>')
        await s.run(M.setHideIcon, { id: 'b' }, true)
        await s.run(M.setLowLevelAccess, { id: 'b' }, true)
        expect(s.db.modules[1]).toMatchObject({ name: 'Beta2', description: 'D', namespace: 'ns', customModuleToggle: 'toggle', backgroundEmbedding: '<p>', hideIcon: true, lowLevelAccess: true })
        expect(s.db.modules[0]).toEqual(mod('a', 'Alpha'))
        await s.run(M.setName, { id: 'zzz' }, 'x')
        expect((await s.run(M.setName, { id: 'b' }, 5)).status).toBe('rejected')
        expect((await s.run(M.setHideIcon, { id: 'b' }, 'yes')).status).toBe('rejected')
    })
    it('selectTab: 쪽을 바꾸고 처음 열 때 목록을 만든다. 트리거는 기본 둘, 낮은 수준 접근은 false', async () => {
        const s = base()
        const sub = () => moduleMenuLocalState(s.t.session.local).submenu.get()
        await s.run(M.selectTab, { id: 'a', tab: 1 })
        expect([sub(), s.db.modules[0].lorebook]).toEqual([1, []])
        await s.run(M.selectTab, { id: 'a', tab: 2 })
        expect(s.db.modules[0].regex).toEqual([])
        await s.run(M.selectTab, { id: 'a', tab: 5 })
        expect(s.db.modules[0].assets).toEqual([])
        await s.run(M.selectTab, { id: 'a', tab: 3 })
        expect(sub()).toBe(3)
        expect(s.db.modules[0].lowLevelAccess).toBe(false)
        expect(s.db.modules[0].trigger).toEqual([
            { comment: '', type: 'manual', conditions: [], effect: [{ type: 'v2Header', code: '', indent: 0 }] },
            { comment: 'New Event', type: 'manual', conditions: [], effect: [] },
        ])
        await s.run(M.selectTab, { id: 'a', tab: 0 })
        expect([sub(), s.db.modules[0].hideIcon]).toEqual([0, false])
        // 이미 있는 목록은 건드리지 않는다
        s.db.modules[0].lorebook.push({ key: 'k' })
        await s.run(M.selectTab, { id: 'a', tab: 1 })
        expect(s.db.modules[0].lorebook.length).toBe(1)
        expect((await s.run(M.selectTab, { id: 'a', tab: 4 })).status).toBe('rejected')
    })
    it('로어북: 더하기, 폴더 더하기(키에 uuid), 목록이 없으면 아무 일도 없다', async () => {
        const s = base()
        await s.run(M.addLorebook, { id: 'a' })
        expect(s.db.modules[0].lorebook).toBeUndefined()
        await s.run(M.selectTab, { id: 'a', tab: 1 })
        await s.run(M.addLorebook, { id: 'a' })
        await s.run(M.addLorebookFolder, { id: 'a' })
        expect(s.db.modules[0].lorebook).toEqual([
            { key: '', comment: 'New Lore', content: '', mode: 'normal', insertorder: 100, alwaysActive: false, secondkey: '', selective: false },
            { key: '\uf000folder:uuid-1', comment: 'New Folder', content: '', mode: 'folder', insertorder: 100, alwaysActive: false, secondkey: '', selective: false },
        ])
    })
    it('로어북 내려받기·가져오기', async () => {
        const s = setup({ db: { modules: [mod('a', 'A', { lorebook: [{ key: 'k', comment: 'c', content: 'x', mode: 'normal', insertorder: 1, alwaysActive: false, secondkey: '', selective: false }] })] } })
        await s.run(M.exportLoreBook, { id: 'a' })
        expect(s.downloads[0].name).toBe('lorebook_export.json')
        expect(JSON.parse(decode(s.downloads[0].data))).toEqual({ type: 'risu', ver: 1, data: s.db.modules[0].lorebook })
        expect(s.alertOf()).toMatchObject({ type: 'normal', msg: en.successExport })
        const more = { key: 'n', comment: 'n', content: '', mode: 'normal', insertorder: 2, alwaysActive: false, secondkey: '', selective: false }
        s.picked.push({ name: 'a.json', data: text(JSON.stringify({ type: 'risu', ver: 1, data: [more] })) }, { name: 'b.json', data: text(JSON.stringify({ type: 'risu', ver: 1, data: [{ ...more, key: 'm' }] })) })
        await s.run(M.importLoreBook, { id: 'a' })
        expect(s.db.modules[0].lorebook.map((l: { key: string }) => l.key)).toEqual(['k', 'n', 'm'])
        // 두 번째 파일이 깨졌으면 거기서 멈추고 오류를 알린다. 첫 파일은 이미 들어갔다
        s.picked.push({ name: 'a.json', data: text(JSON.stringify({ type: 'risu', ver: 1, data: [{ ...more, key: 'z' }] })) }, { name: 'b.json', data: text('not json') })
        await s.run(M.importLoreBook, { id: 'a' })
        expect(s.db.modules[0].lorebook.length).toBe(4)
        expect(s.alertOf().type).toBe('error')
        // 파일을 고르지 않았으면 아무 일도 없다
        await s.run(M.importLoreBook, { id: 'a' })
        expect(s.db.modules[0].lorebook.length).toBe(4)
        expect(s.pickCalls).toEqual([
            { accept: ['json', 'lorebook'], multiple: 'multiple' },
            { accept: ['json', 'lorebook'], multiple: 'multiple' },
            { accept: ['json', 'lorebook'], multiple: 'multiple' },
        ])
    })
    it('로어북이 없는 모듈에 가져오기: 파일을 고른 뒤 push 의 TypeError 를 알린다(원본 ModuleMenu.svelte:99-121). data 가 비어 있으면 알리지 않는다', async () => {
        const s = setup({ db: { modules: [mod('a', 'A')] } })
        const more = { key: 'n', comment: 'n', content: '', mode: 'normal', insertorder: 2, alwaysActive: false, secondkey: '', selective: false }
        let picks = 0
        const origPick = s.picked.splice.bind(s.picked)
        s.picked.splice = ((...a: unknown[]) => { picks++; return (origPick as (...x: unknown[]) => unknown)(...a) }) as typeof s.picked.splice
        s.picked.push({ name: 'a.json', data: text(JSON.stringify({ type: 'risu', ver: 1, data: [more] })) })
        await s.run(M.importLoreBook, { id: 'a' })
        expect(picks).toBe(1)
        expect(s.alertOf()).toMatchObject({ type: 'error', msg: "TypeError: Cannot read properties of undefined (reading 'push')" })
        s.t.session.stores.alertStore.set({ type: 'none', msg: '' })
        s.picked.push({ name: 'b.json', data: text(JSON.stringify({ type: 'risu', ver: 1, data: [] })) })
        await s.run(M.importLoreBook, { id: 'a' })
        expect(s.alertOf().type).toBe('none')
    })
    it('정규식: 더하기, 내려받기, 가져오기(목록 뒤에 덧붙이고 틀린 파일은 오류)', async () => {
        const s = setup({ db: { modules: [mod('a', 'A', { regex: [{ comment: 'r', in: 'a', out: 'b', type: 'editinput' }] })] } })
        await s.run(M.addRegex, { id: 'a' })
        expect(s.db.modules[0].regex[1]).toEqual({ comment: '', in: '', out: '', type: 'editinput' })
        await s.run(M.exportRegex, { id: 'a' })
        expect(s.downloads[0].name).toBe('regexscript_export.json')
        expect(JSON.parse(decode(s.downloads[0].data))).toEqual({ type: 'regex', data: s.db.modules[0].regex })
        s.picked.push({ name: 'r.json', data: text(JSON.stringify({ type: 'regex', data: [{ comment: 'imp', in: 'i', out: 'o', type: 'editinput' }] })) })
        await s.run(M.importRegex, { id: 'a' })
        expect(s.db.modules[0].regex.map((r: { comment: string }) => r.comment)).toEqual(['r', '', 'imp'])
        s.picked.push({ name: 'r.json', data: text(JSON.stringify({ type: 'x' })) })
        await s.run(M.importRegex, { id: 'a' })
        expect(s.alertOf()).toMatchObject({ type: 'error', msg: 'File invaid or corrupted' })
        await s.run(M.importRegex, { id: 'a' })
        expect(s.db.modules[0].regex.length).toBe(3)
        expect(s.pickCalls.every((call) => call.accept.length === 1 && call.accept[0] === 'json' && call.multiple === undefined)).toBe(true)
    })
    it('에셋: 더하기(확장자는 소문자), 이름 고치기, 지우기. 범위 밖 번호는 무시한다', async () => {
        const s = setup({ db: { modules: [mod('a', 'A', { assets: [['one.png', 'assets/one.png', 'png']] })] } })
        s.picked.push({ name: 'New.PNG', data: Uint8Array.of(4, 5) }, { name: 'sound.mp3', data: Uint8Array.of(6) })
        await s.run(M.addAsset, { id: 'a' })
        expect(s.pickCalls[0].multiple).toBe('multiple')
        expect(s.pickCalls[0].accept).toContain('png')
        expect(s.db.modules[0].assets).toEqual([['one.png', 'assets/one.png', 'png'], ['New.PNG', 'assets/saved-1.png', 'png'], ['sound.mp3', 'assets/saved-2.mp3', 'mp3']])
        expect(s.saved.map((v) => [v.customId, v.fileName])).toEqual([['', 'png'], ['', 'mp3']])
        await s.run(M.setAssetName, { id: 'a', index: 0 }, 'renamed.png')
        await s.run(M.setAssetName, { id: 'a', index: 9 }, 'x')
        expect(s.db.modules[0].assets[0][0]).toBe('renamed.png')
        await s.run(M.removeAsset, { id: 'a', index: 1 })
        await s.run(M.removeAsset, { id: 'a', index: 9 })
        expect(s.db.modules[0].assets.map((a: string[]) => a[0])).toEqual(['renamed.png', 'sound.mp3'])
        // 파일을 고르지 않아도 목록은 만들어 둔다
        const s2 = base()
        await s2.run(M.addAsset, { id: 'a' })
        expect(s2.db.modules[0].assets).toEqual([])
        expect((await s2.run(M.removeAsset, { id: 'a', index: -1 })).status).toBe('rejected')
    })
})

describe('ModuleChatMenu 동작', () => {
    const chars = () => [{ name: 'c', chatPage: 0, chats: [{ name: 'chat', modules: [] as string[] }], modules: undefined as string[] | undefined }]
    const base = () => setup({ db: { modules: [mod('a', 'A'), mod('b', 'B')], characters: chars() }, selectedCharID: 0 })
    it('toggleChat: 지금 채팅의 modules 에 넣고 빼고 화면을 다시 불러오게 한다', async () => {
        const s = base()
        const before = s.t.session.stores.ReloadGUIPointer.get()
        await s.run(C.toggleChat, { id: 'a' })
        await s.run(C.toggleChat, { id: 'b' })
        expect(s.db.characters[0].chats[0].modules).toEqual(['a', 'b'])
        await s.run(C.toggleChat, { id: 'a' })
        expect(s.db.characters[0].chats[0].modules).toEqual(['b'])
        expect(s.t.session.stores.ReloadGUIPointer.get() - before).toBe(3)
        await s.run(C.toggleChat, { id: 'zzz' })
        expect(s.db.characters[0].chats[0].modules).toEqual(['b'])
    })
    it('toggleCharacter: 캐릭터의 modules 를 필요하면 만들어 넣고 뺀다', async () => {
        const s = base()
        await s.run(C.toggleCharacter, { id: 'a' })
        expect(s.db.characters[0].modules).toEqual(['a'])
        await s.run(C.toggleCharacter, { id: 'a' })
        expect(s.db.characters[0].modules).toEqual([])
    })
    it('고른 캐릭터가 없으면 아무 일도 없다', async () => {
        const s = setup({ db: { modules: [mod('a', 'A')], characters: chars() }, selectedCharID: -1 })
        await s.run(C.toggleChat, { id: 'a' })
        await s.run(C.toggleCharacter, { id: 'a' })
        expect(s.db.characters[0].chats[0].modules).toEqual([])
        expect(s.db.characters[0].modules).toBeUndefined()
    })
    it('setSearch, close, pick: 부모의 close 동작에 글을 입력으로 준다', async () => {
        const s = base()
        const close = { name: 'test/Parent.svelte#close' }
        await s.run(C.close, { close })
        await s.run(C.pick, { id: 'b', close })
        await s.run(C.pick, { id: 'zzz', close })
        await s.run(C.close, { close: null })
        expect(s.parent.events).toEqual([{ name: 'close', input: '' }, { name: 'close', input: 'b' }])
    })
    it('openSettings: 설정 창을 모듈 쪽(14)으로 열고 close 에 빈 글을 준다', async () => {
        const s = base()
        await s.run(C.openSettings, { close: { name: 'test/Parent.svelte#close' } })
        expect([s.t.session.stores.SettingsMenuIndex.get(), s.t.session.stores.settingsOpen.get()]).toEqual([14, true])
        expect(s.parent.events).toEqual([{ name: 'close', input: '' }])
        await s.run(C.setSearch, null, 'q')
        expect((await s.run(C.setSearch, null, 1)).status).toBe('rejected')
    })
})
