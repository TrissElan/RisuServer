import { describe, expect, it, vi } from 'vitest'
import type { RisuPlugin } from '../../../domain/plugin'
import type { Logger } from '../../../ports/logger'
import type { UserDialog } from '../../../ports/userDialog'
import { languageFor } from '../../../shared/lang'
import { BLANK_PLUGIN_SOURCE, createPluginImporter, decodePluginFile } from './importPlugin'

// 기대값은 원본 reference/src/ts/plugins/plugins.svelte.ts:38-49, 129-415 를 읽고 구했다.
function setup(opts: { confirm?: boolean, plugins?: RisuPlugin[] } = {}) {
    const db = { plugins: opts.plugins ?? ([] as RisuPlugin[]) }
    const errors: string[] = []
    const confirms: string[] = []
    const logs: { level: string, args: unknown[] }[] = []
    const dialog = {
        alertError: (m: string) => { errors.push(String(m)) },
        alertConfirm: async (m: string) => { confirms.push(m); return opts.confirm ?? true },
    } as unknown as UserDialog
    const logger: Logger = {
        debug: (...args) => { logs.push({ level: 'debug', args }) },
        info: (...args) => { logs.push({ level: 'info', args }) },
        warn: (...args) => { logs.push({ level: 'warn', args }) },
        error: (...args) => { logs.push({ level: 'error', args }) },
    }
    let hot: string[] = []
    const saved: unknown[] = []
    const loadPlugins = vi.fn(async () => {})
    const importer = createPluginImporter({
        getDatabase: () => db,
        setDatabaseLite: (d) => { saved.push(d) },
        dialog,
        getLanguage: () => languageFor('en'),
        logger,
        hotReloading: { get: () => hot, set: (v) => { hot = v } },
        loadPlugins,
    })
    return { db, errors, confirms, logs, importer, saved, loadPlugins, getHot: () => hot }
}

const V3 = '//@name Alpha\n//@api 3.0\n//@display-name Alpha Display\n//@arg a int\n//@version 1.0.0\n\nRisuai.log(1)'

describe('importPlugin', () => {
    it('새 플러그인을 목록 끝에 넣고 저장한 뒤 플러그인을 다시 불러온다', async () => {
        const t = setup()
        await t.importer.importPlugin(V3)
        expect(t.errors).toEqual([])
        expect(t.db.plugins).toEqual([{
            name: 'Alpha',
            script: V3,
            realArg: { a: 0 },
            arguments: { a: 'int' },
            displayName: 'Alpha Display',
            version: '3.0',
            customLink: [],
            argMeta: {},
            versionOfPlugin: '1.0.0',
            updateURL: '',
            allowedIPC: [],
            enabled: true,
        }])
        expect(t.saved).toEqual([t.db])
        expect(t.loadPlugins).toHaveBeenCalledTimes(1)
        expect(t.logs.some((l) => l.level === 'info' && l.args[0] === 'Imported plugin: Alpha (API v3.0)')).toBe(true)
    })

    it('머리말 오류는 원본 글로 알리고 아무것도 저장하지 않는다', async () => {
        const t = setup()
        await t.importer.importPlugin('//@name A\n//@arg x float\n//@api 3.0')
        expect(t.errors).toEqual(['plugin argument type is "float", which is an unknown type.'])
        expect(t.db.plugins).toEqual([])
        expect(t.saved).toEqual([])
        expect(t.loadPlugins).not.toHaveBeenCalled()
    })

    it('API 2.0(//@api 없음), 2.1 은 원본 글로 알리고 설치하지 않는다', async () => {
        const t = setup()
        await t.importer.importPlugin('//@name Old\ncode')
        await t.importer.importPlugin('//@name Old\n//@api 2.1\ncode')
        expect(t.errors).toEqual([
            'Your code does not include //@api or specifies API version 2.0, which is outdated. Please update your plugin to use at least API version 3.0.',
            'Your plugin specifies API version 2.1, which is outdated and no longer supported. Please update your plugin to use at least API version 3.0.',
        ])
        expect(t.db.plugins).toEqual([])
    })

    it('핫리로드 중에는 알림 대신 이름과 함께 로그로 남긴다', async () => {
        const t = setup()
        await t.importer.importPlugin('//@name Hot\ncode', { isHotReload: true })
        expect(t.errors).toEqual([])
        expect(t.logs.some((l) => l.level === 'error' && l.args[0] === 'Hot-reload plugin "Hot" error: Your code does not include //@api or specifies API version 2.0, which is outdated. Please update your plugin to use at least API version 3.0.')).toBe(true)
    })

    it('핫리로드로 넣으면 목록에 이름을 한 번만 올린다', async () => {
        const t = setup()
        await t.importer.importPlugin(V3, { isHotReload: true })
        await t.importer.importPlugin(V3, { isHotReload: true })
        expect(t.getHot()).toEqual(['Alpha'])
        expect(t.db.plugins).toHaveLength(1)
    })

    it('같은 이름이 있으면 확인하고, 거절하면 아무것도 바꾸지 않는다', async () => {
        const old = { name: 'Alpha', script: 'old' } as RisuPlugin
        const t = setup({ plugins: [old], confirm: false })
        await t.importer.importPlugin(V3)
        expect(t.confirms).toEqual([languageFor('en').duplicatePluginFoundUpdateIt])
        expect(t.db.plugins).toEqual([old])
        expect(t.saved).toEqual([])
    })

    it('같은 이름이 있고 허락하면 같은 자리를 바꾼다', async () => {
        const other = { name: 'Other', script: 'o' } as RisuPlugin
        const old = { name: 'Alpha', script: 'old' } as RisuPlugin
        const t = setup({ plugins: [other, old], confirm: true })
        await t.importer.importPlugin(V3)
        expect(t.db.plugins.map((p) => p.name)).toEqual(['Other', 'Alpha'])
        expect(t.db.plugins[1].script).toBe(V3)
    })

    it('isUpdate 이면 확인하지 않고 바꾸며, 없는 이름이면 넣지 않는다(핫리로드가 아닐 때)', async () => {
        const old = { name: 'Alpha', script: 'old' } as RisuPlugin
        const t = setup({ plugins: [old] })
        await t.importer.importPlugin(V3, { isUpdate: true })
        expect(t.confirms).toEqual([])
        expect(t.db.plugins[0].script).toBe(V3)
        const t2 = setup()
        await t2.importer.importPlugin(V3, { isUpdate: true })
        expect(t2.db.plugins).toEqual([])
        // 넣지 않았어도 저장과 다시 불러오기는 한다(원본 흐름)
        expect(t2.saved).toHaveLength(1)
    })

    it('갱신 중 이름이 바뀌면 원본 글로 알리고 멈춘다', async () => {
        const t = setup()
        await t.importer.importPlugin(V3, { isUpdate: true, originalPluginName: 'Beta' })
        expect(t.errors).toEqual(['When updating plugin "Beta", the plugin name cannot be changed to "Alpha". Please keep the original name to update.'])
        expect(t.saved).toEqual([])
    })

    it('타입스크립트는 먼저 자바스크립트로 바꾼 코드를 저장한다', async () => {
        const t = setup()
        const ts = '//@name Typed\n//@api 3.0\nconst n: number = 1;\n'
        await t.importer.importPlugin(ts, { isTypescript: true })
        expect(t.errors).toEqual([])
        expect(t.db.plugins[0].script).not.toContain(': number')
        expect(t.db.plugins[0].script).toContain('const n = 1;')
    })

    it('타입스크립트 변환이 실패하면 알리고 변환하지 않은 코드로 이어 간다', async () => {
        const t = setup()
        const ts = '//@name Broken\n//@api 3.0\nconst = ;\n'
        await t.importer.importPlugin(ts, { isTypescript: true })
        expect(t.errors).toHaveLength(1)
        expect(t.errors[0].startsWith('Failed to transpile TypeScript code: ')).toBe(true)
        expect(t.db.plugins[0].script).toBe(ts)
    })

    it('예상 밖 오류는 로그로 남기고 "No data" 계열 글로 알린다', async () => {
        const t = setup()
        const importer = createPluginImporter({
            getDatabase: () => { throw new Error('db gone') },
            setDatabaseLite: () => {},
            dialog: { alertError: (m: string) => { t.errors.push(m) } } as unknown as UserDialog,
            getLanguage: () => languageFor('en'),
            logger: { debug() {}, info() {}, warn() {}, error() {} },
            hotReloading: { get: () => [], set: () => {} },
            loadPlugins: async () => {},
        })
        await importer.importPlugin(V3)
        expect(t.errors).toEqual([languageFor('en').errors.noData])
    })

    it('플러그인을 다시 불러오다 실패해도 던지지 않고 로그로 남긴다', async () => {
        const t = setup()
        t.loadPlugins.mockRejectedValueOnce(new Error('load failed'))
        await t.importer.importPlugin(V3)
        await new Promise((r) => setTimeout(r, 0))
        expect(t.logs.some((l) => l.level === 'error' && (l.args[0] as Error).message === 'load failed')).toBe(true)
    })

    it('지원하지 않는 API 판 경고는 로그에 남긴다', async () => {
        const t = setup()
        await t.importer.importPlugin('//@name A\n//@api 9 3.0\n')
        expect(t.logs.some((l) => l.level === 'warn' && l.args[0] === 'Plugin API version "9" is not supported.')).toBe(true)
        expect(t.db.plugins).toHaveLength(1)
    })
})

describe('createBlankPlugin', () => {
    it('새 플러그인 원본 글은 원본 plugins.svelte.ts:40-47 과 같다', () => {
        expect(BLANK_PLUGIN_SOURCE).toBe(
            '//@name New Plugin\n//@display-name New Plugin Display Name\n//@api 3.0\n//@arg example_arg string\n\nRisuai.log("Hello from New Plugin!");')
    })

    it('새 플러그인을 가져온다', async () => {
        const t = setup()
        await t.importer.createBlankPlugin()
        expect(t.errors).toEqual([])
        expect(t.db.plugins).toHaveLength(1)
        expect(t.db.plugins[0]).toMatchObject({
            name: 'New Plugin',
            displayName: 'New Plugin Display Name',
            version: '3.0',
            realArg: { example_arg: '' },
            arguments: { example_arg: 'string' },
        })
        expect(t.db.plugins[0].script).toBe(BLANK_PLUGIN_SOURCE)
    })
})

describe('importPluginFile / decodePluginFile', () => {
    const enc = (s: string) => new TextEncoder().encode(s)

    it('UTF-8 BOM 은 줄 맨 앞에서 지운다', () => {
        const bom = '\uFEFF'
        expect(decodePluginFile({ name: 'a.js', data: enc(bom + '//@name A\n' + bom + 'x') }).code).toBe('//@name A\nx')
    })

    it('.ts 로 끝나는 이름만 타입스크립트다', () => {
        expect(decodePluginFile({ name: 'a.ts', data: enc('') }).isTypescript).toBe(true)
        expect(decodePluginFile({ name: 'a.js', data: enc('') }).isTypescript).toBe(false)
        expect(decodePluginFile({ name: 'a.tsx', data: enc('') }).isTypescript).toBe(false)
    })

    it('.ts 파일을 가져오면 타입을 지운다', async () => {
        const t = setup()
        await t.importer.importPluginFile({ name: 'p.ts', data: enc('\uFEFF//@name F\n//@api 3.0\nlet v: string = "a";\n') })
        expect(t.db.plugins[0].name).toBe('F')
        expect(t.db.plugins[0].script).toContain('let v = "a";')
    })

    it('잘못된 UTF-8 은 npm buffer 의 방식으로 바뀐다(원본 Buffer 와 같은 경로)', () => {
        const r = decodePluginFile({ name: 'a.js', data: new Uint8Array([0x2f, 0x2f, 0xff, 0x41]) })
        expect(r.code).toBe('//\uFFFDA')
    })
})
