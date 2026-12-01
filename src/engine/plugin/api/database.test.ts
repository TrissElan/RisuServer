import { describe, expect, it } from 'vitest'
import { createApiTestEnv, makePlugin } from './api.testkit'
import { allowedDbKeys, keepPluginStorageInternals } from './database'

describe('keepPluginStorageInternals (원본 plugins.svelte.ts:837-848)', () => {
    it('내부 키 두 개는 현재 값을 지키고, 들어온 값에 있어도 덮어쓴다', () => {
        const next = keepPluginStorageInternals({ _coldpluginIndex: 'cur', a: 1 }, { _coldpluginIndex: 'stale', _coldplugin: { x: 'y' }, b: 2 })
        expect(next).toEqual({ _coldpluginIndex: 'cur', b: 2 })
    })
    it('들어온 값이 객체가 아니면 빈 객체에서 시작한다', () => {
        expect(keepPluginStorageInternals(undefined, 'str')).toEqual({})
        expect(keepPluginStorageInternals({ _coldplugin: { k: 'id' } }, null)).toEqual({ _coldplugin: { k: 'id' } })
    })
})

describe('allowedDbKeys', () => {
    it('원본 24개 그대로이다(plugins.svelte.ts:469-494)', () => {
        expect(allowedDbKeys).toHaveLength(24)
        expect(allowedDbKeys[0]).toBe('characters')
        expect(allowedDbKeys[allowedDbKeys.length - 1]).toBe('characterOrder')
    })
})

describe('getDatabase', () => {
    it('권한이 없으면 null', async () => {
        const env = createApiTestEnv({ confirmAnswer: false })
        expect(await env.api.getDatabase()).toBeNull()
    })
    it('허용 키만 복사본으로 돌려준다', async () => {
        const env = createApiTestEnv({ db: { temperature: 80, apiKeyLike: 'secret', maxContext: 4000 } })
        const got = await env.api.getDatabase() as any
        expect(Object.keys(got).sort()).toEqual([...allowedDbKeys].sort())
        expect(got.temperature).toBe(80)
        expect(got.maxContext).toBe(4000)
        expect(got.apiKeyLike).toBeUndefined()
        got.plugins.push('x')
        expect(env.db.plugins).toHaveLength(1)
    })
    it('includeOnly 에 든 키만 돌려준다', async () => {
        const env = createApiTestEnv({ db: { temperature: 80, maxContext: 4000 } })
        const got = await env.api.getDatabase(['temperature', 'plugins', 'nonexistent'])
        expect(Object.keys(got as object).sort()).toEqual(['plugins', 'temperature'])
    })
    it('includeOnly 가 배열이 아니면 TypeError', async () => {
        const env = createApiTestEnv()
        await expect(env.api.getDatabase(5 as any)).rejects.toThrow(TypeError)
    })
})

describe('setDatabaseLite / setDatabase', () => {
    it('쓰기 권한이 없으면 아무것도 하지 않는다', async () => {
        const env = createApiTestEnv({ confirmAnswer: false })
        await env.api.setDatabaseLite({ temperature: 1 })
        await env.api.setDatabase({ temperature: 1 })
        expect((env.db as any).temperature).toBeUndefined()
        expect(env.calls).toEqual([])
    })
    it('setDatabaseLite: 허용 키는 DB 에, 그 밖은 pluginCustomStorage 에 넣고 DB 를 현재 값으로 삼는다', async () => {
        const env = createApiTestEnv()
        await env.api.setDatabaseLite({ temperature: 1, mine: 'x' })
        expect((env.db as any).temperature).toBe(1)
        expect((env.db as any).pluginCustomStorage).toEqual({ mine: 'x' })
        expect(env.calls.map((c) => c.name)).toEqual(['setDBState'])
    })
    it('setDatabaseLite: plugins 는 버린다', async () => {
        const env = createApiTestEnv()
        await env.api.setDatabaseLite({ plugins: [], temperature: 2 })
        expect(env.db.plugins).toHaveLength(1)
        expect((env.db as any).temperature).toBe(2)
    })
    it('setDatabaseLite: pluginCustomStorage 를 쓰면 내부 키를 지킨다', async () => {
        const env = createApiTestEnv({ db: { pluginCustomStorage: { _coldpluginIndex: 'cur' } } })
        await env.api.setDatabaseLite({ pluginCustomStorage: { _coldpluginIndex: 'stale', k: 1 } })
        expect((env.db as any).pluginCustomStorage).toEqual({ _coldpluginIndex: 'cur', k: 1 })
    })
    it('setDatabase: DB 를 저장한다', async () => {
        const env = createApiTestEnv()
        await env.api.setDatabase({ temperature: 3, other: 'o' })
        expect((env.db as any).temperature).toBe(3)
        expect((env.db as any).pluginCustomStorage.other).toBe('o')
        expect(env.calls.map((c) => c.name)).toEqual(['setDatabase'])
    })
    it('setDatabase: plugins 를 쓰려 하면 설치 확인을 거친 것만 합친다', async () => {
        const env = createApiTestEnv()
        const added = makePlugin('New')
        const replaced = makePlugin('P', { script: 'changed' })
        await env.api.setDatabase({ plugins: [added, replaced] })
        expect(env.calls[0]).toEqual({ name: 'installPlugin', args: [[added, replaced]] })
        expect(env.db.plugins.map((p) => p.name)).toEqual(['P', 'New'])
        expect(env.db.plugins[0].script).toBe('changed')
        expect(env.logs.some((l) => l.level === 'warn' && String(l.args[0]).startsWith('[WARN] Plugin attempted to access plugin directly.'))).toBe(true)
    })
})

describe('인자와 설치', () => {
    it('getArg / setArg: "플러그인::인자" 이름으로 읽고 쓴다', async () => {
        const env = createApiTestEnv({ plugin: makePlugin('P', { realArg: { k: 'v' } }) })
        expect(env.api.getArg('P::k')).toBe('v')
        expect(env.api.getArg('Other::k')).toBeUndefined()
        env.api.setArg('P::k', 7)
        expect(env.api.getArg('P::k')).toBe(7)
    })
    it('getArgument / setArgument: 자기 플러그인의 인자만 읽고 쓴다', async () => {
        const env = createApiTestEnv({ plugin: makePlugin('P', { realArg: { k: 'v' } }) })
        expect(await env.api.getArgument('k')).toBe('v')
        await env.api.setArgument('k', 'w')
        expect(env.plugin.realArg.k).toBe('w')
        expect(await env.api.getArgument('none')).toBeUndefined()
    })
    it('installPlugin / loadPlugins 는 바깥 함수로 넘긴다', async () => {
        const env = createApiTestEnv()
        const p = [makePlugin('Z')]
        expect(await env.api.installPlugin(p)).toBe(p)
        await env.api.loadPlugins()
        expect(env.calls.map((c) => c.name)).toEqual(['installPlugin', 'loadPlugins'])
    })
})

describe('readImage / saveAsset / checkCharOrder', () => {
    it('readImage: assets/ 앞머리를 떼었다 붙이고 / 와 \\ 가 있으면 던진다', async () => {
        const env = createApiTestEnv()
        await env.api.readImage('assets/abc.png')
        await env.api.readImage('abc.png')
        expect(env.calls.filter((c) => c.name === 'readImage').map((c) => c.args[0])).toEqual(['assets/abc.png', 'assets/abc.png'])
        expect(() => env.api.readImage('a/b.png')).toThrow("readImage path cannot contain '/' or '\\' for security reasons, except assets/ prefix.")
        expect(() => env.api.readImage('assets/a\\b.png')).toThrow("readImage path cannot contain '/' or '\\' for security reasons, except assets/ prefix.")
    })
    it('saveAsset: 바이트만 넘긴다', async () => {
        const env = createApiTestEnv()
        const data = new Uint8Array([9])
        expect(await env.api.saveAsset(data)).toBe('assets/saved.png')
        expect(env.calls[0]).toEqual({ name: 'saveAsset', args: [data] })
    })
    it('checkCharOrder: 정리되지 않은 캐릭터를 순서 목록에 넣는다', () => {
        const env = createApiTestEnv({ db: { characters: [{ chaId: 'a' }, { chaId: '§temp' }, { chaId: 'b', trashTime: 1 }, { chaId: 'c' }], characterOrder: [] } })
        env.api.checkCharOrder()
        expect((env.db as any).characterOrder).toEqual(['a', 'c'])
    })
})
