import { describe, expect, it } from 'vitest'
import type { Database } from '../../../../../domain/database'
import type { RisuPlugin } from '../../../../../domain/plugin'
import { languageFor } from '../../../../../shared/lang'
import { createCheckedActionRegistry, createFakeDb, createTestSession, flushMicrotasks, yieldTurn } from '../../../../session/session.testkit'
import { createRunner } from '../../../core/parentActions.testkit'
import { PLUGIN_SETTINGS_ACTION as A, pluginSettingsLocalState, radioOptions, registerPluginSettingsActions } from './index'

// 기대값은 원본 reference/src/lib/Setting/Pages/PluginSettings.svelte 의 핸들러를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewSettingModulePlugin.test.ts.
const en = languageFor('en')
const text = (s: string) => new TextEncoder().encode(s)

const plugin = (name: string, extra: Partial<RisuPlugin> = {}): RisuPlugin => ({
    name, script: '', arguments: {}, realArg: {}, version: '3.0', customLink: [], argMeta: {}, enabled: true, ...extra,
})

const RICH = plugin('rich', {
    arguments: { mode: ['fast', 'slow'], title: 'string', pick: 'string', level: 'int', flag: 'int', size: 'int', hidden_x: 'string' },
    realArg: { mode: 'slow', title: 'T', pick: 'b', level: 3, flag: '1', size: 2, hidden_x: 's' },
    argMeta: { pick: { radio: 'A|a,B|b' }, flag: { checkbox: '1' }, size: { radio: 'S|1,M|2,L|3' } },
})

function setup(plugins: RisuPlugin[] = [RICH, plugin('other')], extra: Partial<Database> = {}) {
    const db = createFakeDb({ plugins: structuredClone(plugins), currentPluginProvider: '', ...extra } as Partial<Database>) as any
    const t = createTestSession({ db })
    const registry = createCheckedActionRegistry({ logger: t.logger, db })
    const picked: { name: string, data: Uint8Array }[] = []
    const calls: string[] = []
    const updateInfo: Record<string, { version: string, updateURL: string } | undefined> = {}
    let checkGate: Promise<void> = Promise.resolve()
    let failing = false
    const actions = registerPluginSettingsActions(registry, {
        logger: t.logger,
        getDatabase: () => db,
        getLanguage: () => en,
        getEnv: () => ({ pickFiles: async () => picked.splice(0) }),
        plugins: {
            importPluginFile: async (file) => { calls.push(`import:${file.name}`); db.plugins.push(plugin(file.name)) },
            checkPluginUpdate: async (p) => { await checkGate; if (failing) { throw new Error('network down') } calls.push(`check:${p.name}`); return updateInfo[p.name] },
            updatePlugin: async (p) => { calls.push(`update:${p.name}`); return true },
            loadPlugins: async () => { calls.push('load') },
            hotReloadPluginFiles: async (signal) => { calls.push(`hot:${signal?.aborted ?? 'none'}`) },
        },
        hotReloadSignal: () => new AbortController().signal,
    })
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
    return { t, db, run, ask, picked, calls, updateInfo, actions, registry, alertOf: () => t.session.stores.alertStore.get(), hold(p: Promise<void>) { checkGate = p }, failChecks() { failing = true } }
}

describe('radioOptions', () => {
    it('쉼표로 나누고 | 앞이 이름, 뒤가 값이다(| 가 없으면 둘 다 그 글)', () => {
        expect(radioOptions('A|a,B|b')).toEqual([{ label: 'A', value: 'a' }, { label: 'B', value: 'b' }])
        expect(radioOptions('x,y|z')).toEqual([{ label: 'x', value: 'x' }, { label: 'y', value: 'z' }])
    })
})

describe('PluginSettings 동작: 줄', () => {
    it('toggleParams: 번호를 넣고 뺀다', async () => {
        const s = setup()
        const shown = () => pluginSettingsLocalState(s.t.session.local).showParams.indexes
        await s.run(A.toggleParams, { index: 1 })
        await s.run(A.toggleParams, { index: 0 })
        expect(shown()).toEqual([1, 0])
        await s.run(A.toggleParams, { index: 1 })
        expect(shown()).toEqual([0])
        expect((await s.run(A.toggleParams, { index: -1 })).status).toBe('rejected')
    })
    it('showV2Warning: 마크다운 알림', async () => {
        const s = setup()
        await s.run(A.showV2Warning)
        expect(s.alertOf()).toMatchObject({ type: 'markdown', msg: en.pluginV2Warning })
    })
    it('togglePower: enabled 를 뒤집고 loadPlugins 를 부른다. 이름이 어긋나면 무시한다', async () => {
        const s = setup()
        await s.run(A.togglePower, { index: 1, name: 'other' })
        expect(s.db.plugins[1].enabled).toBe(false)
        expect(s.calls).toEqual(['load'])
        await s.run(A.togglePower, { index: 1, name: 'rich' })
        await s.run(A.togglePower, { index: 9, name: 'nope' })
        expect(s.calls).toEqual(['load'])
        await s.run(A.togglePower, { index: 1, name: 'other' })
        expect(s.db.plugins[1].enabled).toBe(true)
    })
    it('remove: 확인하면 지우고 쓰던 공급자였으면 비운다. 거절하면 그대로', async () => {
        const s = setup([plugin('a', { displayName: 'Shown A' }), plugin('b')], { currentPluginProvider: 'a' } as never)
        await s.ask(A.remove, { index: 0, name: 'a' }, 'no')
        expect(s.db.plugins.length).toBe(2)
        expect(s.calls).toEqual([])
        await s.ask(A.remove, { index: 0, name: 'a' }, 'yes')
        expect(s.db.plugins.map((p: RisuPlugin) => p.name)).toEqual(['b'])
        expect(s.db.currentPluginProvider).toBe('')
        expect(s.calls).toEqual(['load'])
    })
    it('remove: 확인창 글은 removeConfirm + 표시 이름. 쓰던 공급자가 아니면 공급자는 그대로', async () => {
        const s = setup([plugin('a', { displayName: 'Shown A' }), plugin('b')], { currentPluginProvider: 'b' } as never)
        const result = s.registry.start(s.t.session, A.remove, { index: 0, name: 'a' }, null)
        await flushMicrotasks()
        await yieldTurn()
        expect(s.alertOf()).toMatchObject({ type: 'ask', msg: en.removeConfirm + 'Shown A' })
        s.t.session.stores.alertStore.set({ type: 'none', msg: 'yes' })
        if (result.status === 'started') {
            await result.done
        }
        expect(s.db.currentPluginProvider).toBe('b')
        expect(s.db.plugins.map((p: RisuPlugin) => p.name)).toEqual(['b'])
    })
    it('remove: 확인창이 열린 사이에 줄이 밀렸으면 이름이 같은 것을 지운다', async () => {
        const s = setup([plugin('a'), plugin('b')])
        const result = s.registry.start(s.t.session, A.remove, { index: 0, name: 'a' }, null)
        await flushMicrotasks()
        await yieldTurn()
        s.db.plugins.unshift(plugin('z'))
        s.t.session.stores.alertStore.set({ type: 'none', msg: 'yes' })
        if (result.status === 'started') {
            await result.done
        }
        expect(s.db.plugins.map((p: RisuPlugin) => p.name)).toEqual(['z', 'b'])
    })
    it('update: 확인하면 updatePlugin 을 부른다', async () => {
        const s = setup()
        await s.ask(A.update, { index: 0, name: 'rich' }, 'no')
        expect(s.calls.filter((c) => c.startsWith('update'))).toEqual([])
        await s.ask(A.update, { index: 0, name: 'rich' }, 'yes')
        expect(s.calls).toContain('update:rich')
    })
})

describe('PluginSettings 동작: 인자', () => {
    const base = { index: 0, name: 'rich' }
    it('선택: 선언한 선택지만 받는다', async () => {
        const s = setup()
        await s.run(A.setArgSelect, { ...base, arg: 'mode' }, 'fast')
        expect(s.db.plugins[0].realArg.mode).toBe('fast')
        await s.run(A.setArgSelect, { ...base, arg: 'mode' }, 'turbo')
        await s.run(A.setArgSelect, { ...base, arg: 'title' }, 'fast')
        expect(s.db.plugins[0].realArg.mode).toBe('fast')
        expect(s.db.plugins[0].realArg.title).toBe('T')
    })
    it('글: string 인자만, hidden_ 로 시작하거나 선언하지 않은 인자는 거부한다', async () => {
        const s = setup()
        await s.run(A.setArgText, { ...base, arg: 'title' }, '새 제목')
        await s.run(A.setArgText, { ...base, arg: 'level' }, 'x')
        await s.run(A.setArgText, { ...base, arg: 'hidden_x' }, 'x')
        await s.run(A.setArgText, { ...base, arg: 'nothing' }, 'x')
        await s.run(A.setArgText, { ...base, arg: '__proto__' }, 'x')
        await s.run(A.setArgText, { ...base, arg: 'constructor' }, 'x')
        expect(s.db.plugins[0].realArg).toEqual({ ...RICH.realArg, title: '새 제목' })
        expect((await s.run(A.setArgText, { ...base, arg: 'title' }, 5)).status).toBe('rejected')
        expect((await s.run(A.setArgText, { index: 0, arg: 'title' }, 'x')).status).toBe('rejected')
    })
    it('글 라디오: 켜질 때만, 선언한 선택지의 값(| 뒤)을 쓴다', async () => {
        const s = setup()
        await s.run(A.setArgTextRadio, { ...base, arg: 'pick', option: 'a' }, true)
        expect(s.db.plugins[0].realArg.pick).toBe('a')
        await s.run(A.setArgTextRadio, { ...base, arg: 'pick', option: 'b' }, false)
        await s.run(A.setArgTextRadio, { ...base, arg: 'pick', option: 'zzz' }, true)
        expect(s.db.plugins[0].realArg.pick).toBe('a')
    })
    it('체크: checkbox 가 선언된 int 인자에 \'1\' 이나 \'0\' 글을 쓴다', async () => {
        const s = setup()
        await s.run(A.setArgCheckbox, { ...base, arg: 'flag' }, false)
        expect(s.db.plugins[0].realArg.flag).toBe('0')
        await s.run(A.setArgCheckbox, { ...base, arg: 'flag' }, true)
        expect(s.db.plugins[0].realArg.flag).toBe('1')
        await s.run(A.setArgCheckbox, { ...base, arg: 'level' }, false)
        expect(s.db.plugins[0].realArg.level).toBe(3)
    })
    it('숫자 라디오는 숫자로, 숫자 칸은 숫자 또는 비움(null)을 쓴다', async () => {
        const s = setup()
        await s.run(A.setArgIntRadio, { ...base, arg: 'size', option: '3' }, true)
        expect(s.db.plugins[0].realArg.size).toBe(3)
        await s.run(A.setArgNumber, { ...base, arg: 'level' }, 9)
        expect(s.db.plugins[0].realArg.level).toBe(9)
        await s.run(A.setArgNumber, { ...base, arg: 'level' }, null)
        expect(s.db.plugins[0].realArg.level).toBeNull()
        await s.run(A.setArgNumber, { ...base, arg: 'title' }, 5)
        expect(s.db.plugins[0].realArg.title).toBe('T')
        expect((await s.run(A.setArgNumber, { ...base, arg: 'level' }, 'x')).status).toBe('rejected')
        expect((await s.run(A.setArgNumber, { ...base, arg: 'level' }, Number.NaN)).status).toBe('rejected')
    })
})

describe('PluginSettings 동작: 가져오기와 도구', () => {
    it('importPlugin: 고른 파일을 플러그인 관리에 넘기고, 고르지 않으면 아무 일도 없다', async () => {
        const s = setup([])
        await s.run(A.importPlugin)
        expect(s.calls).toEqual([])
        s.picked.push({ name: 'x.js', data: text('//@name x') })
        await s.run(A.importPlugin)
        expect(s.calls).toEqual(['import:x.js'])
        expect(s.db.plugins.length).toBe(1)
    })
    it('pluginTools: 0 은 핫 리로드(끝나지 않는 반복을 신호로 멈춘다), 1(템플릿)과 취소는 아무 일도 없다', async () => {
        const s = setup()
        await s.ask(A.pluginTools, null, '1')
        await s.ask(A.pluginTools, null, '2')
        expect(s.calls).toEqual([])
        await s.ask(A.pluginTools, null, '0')
        expect(s.calls).toEqual(['hot:false'])
    })
})

describe('PluginSettings 효과: 업데이트 확인', () => {
    const open = (s: ReturnType<typeof setup>) => {
        s.t.session.stores.settingsOpen.set(true)
        s.t.session.stores.SettingsMenuIndex.set(4)
    }
    const settle = async () => {
        for (let i = 0; i < 6; i++) {
            await yieldTurn()
        }
    }
    const withUrls = () => [plugin('a', { updateURL: 'https://x/a.js' }), plugin('b', { updateURL: 'https://x/b.js' }), plugin('c')]
    it('설정 창이 열려 플러그인 쪽(4)이 골라지면 updateURL 이 있는 플러그인만 확인하고 결과를 지역 상태에 둔다', async () => {
        const s = setup(withUrls())
        s.updateInfo.a = { version: '2.0.0', updateURL: 'https://x/a.js' }
        s.actions.attachEffects(s.t.session)
        open(s)
        await settle()
        expect(s.calls).toEqual(['check:a', 'check:b'])
        expect(pluginSettingsLocalState(s.t.session.local).updates.byName).toEqual({ a: { version: '2.0.0', updateURL: 'https://x/a.js' }, b: null })
    })
    it('다른 쪽이 골라지거나 창이 닫혀 있으면 확인하지 않는다. 멈추면 더는 하지 않는다', async () => {
        const s = setup(withUrls())
        const off = s.actions.attachEffects(s.t.session)
        s.t.session.stores.SettingsMenuIndex.set(1)
        s.t.session.stores.settingsOpen.set(true)
        await settle()
        expect(s.calls).toEqual([])
        off()
        s.t.session.stores.SettingsMenuIndex.set(4)
        await settle()
        expect(s.calls).toEqual([])
    })
    it('확인이 끝나기 전에 같은 세션에서 다시 시작하지 않는다', async () => {
        const s = setup(withUrls())
        let release: () => void = () => {}
        s.hold(new Promise<void>((resolve) => { release = resolve }))
        s.actions.attachEffects(s.t.session)
        open(s)
        s.t.session.stores.SettingsMenuIndex.set(1)
        s.t.session.stores.SettingsMenuIndex.set(4)
        await settle()
        release()
        await settle()
        expect(s.calls).toEqual(['check:a', 'check:b'])
    })
    it('확인이 틀어져도(던져도) 서버 기록에 남기고 끝낸다', async () => {
        const s = setup(withUrls())
        s.failChecks()
        s.actions.attachEffects(s.t.session)
        open(s)
        await settle()
        expect(s.t.logger.errors.length).toBe(1)
        expect(pluginSettingsLocalState(s.t.session.local).updates.byName).toEqual({})
    })
    it('가져오기 뒤에 다시 확인한다', async () => {
        const s = setup(withUrls())
        s.picked.push({ name: 'new.js', data: text('') })
        await s.run(A.importPlugin)
        expect(s.calls).toEqual(['import:new.js', 'check:a', 'check:b'])
    })
})
