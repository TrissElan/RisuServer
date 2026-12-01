import { describe, expect, it, vi } from 'vitest'
import type { Logger } from '../../../ports/logger'
import {
    PLUGIN_STORAGE_INDEX_KEY,
    PLUGIN_STORAGE_LEGACY_MAP_KEY,
    PluginStorageStore,
    defaultPluginStorageOptions,
    isPluginStorageIndex,
    type PluginStorageBackend,
    type PluginStorageOptions,
} from './pluginStorageStore'

// 기대값은 원본 reference/src/ts/process/pluginStorageStore.ts 를 읽고 구했다(맨 위 설명과 각 메서드).

function makeLogger() {
    const calls: { level: string, args: unknown[] }[] = []
    const logger: Logger = {
        debug: (...args) => { calls.push({ level: 'debug', args }) },
        info: (...args) => { calls.push({ level: 'info', args }) },
        warn: (...args) => { calls.push({ level: 'warn', args }) },
        error: (...args) => { calls.push({ level: 'error', args }) },
    }
    return { logger, calls }
}

function setup(options: Partial<PluginStorageOptions> = {}, initialStorage?: Record<string, any>) {
    const items = new Map<string, unknown>()
    let seq = 0
    let now = 1_000_000
    const state = { failSet: false, failRemove: false, failNextLargeSet: false }
    const removed: string[][] = []
    const backend: PluginStorageBackend = {
        async get(id) { return items.has(id) ? structuredClone(items.get(id)) : null },
        async set(id, value) {
            if (state.failSet) return false
            // 인덱스가 아닌 큰 값 쓰기 실패를 따로 흉내 낸다
            if (state.failNextLargeSet && !isPluginStorageIndex(value)) {
                state.failNextLargeSet = false
                return false
            }
            items.set(id, structuredClone(value))
            return true
        },
        async remove(ids) {
            removed.push(ids)
            if (state.failRemove) throw new Error('remove failed')
            for (const id of ids) items.delete(id)
        },
        newId: () => `id${++seq}`,
        now: () => now,
    }
    const db: { pluginCustomStorage?: Record<string, any> } = {}
    if (initialStorage) db.pluginCustomStorage = initialStorage
    const timers: { callback: () => void, delay: number, cancelled: boolean, fired: boolean }[] = []
    const { logger, calls } = makeLogger()
    const migrated = vi.fn()
    const store = new PluginStorageStore(
        backend,
        () => db.pluginCustomStorage,
        () => (db.pluginCustomStorage ??= {}),
        {
            logger,
            setTimer: (callback, delay) => {
                const t = { callback, delay, cancelled: false, fired: false }
                timers.push(t)
                return () => { t.cancelled = true }
            },
        },
        { onLegacyMigrated: migrated, ...options },
    )
    const pending = () => timers.filter((t) => !t.cancelled && !t.fired)
    const fire = async () => {
        const t = pending()[0]
        t.fired = true
        t.callback()
        await store.flush()
    }
    return { store, items, db, backend, state, removed, timers, pending, fire, calls, migrated, setNow: (n: number) => { now = n }, getNow: () => now }
}

describe('PluginStorageStore 기본 동작', () => {
    it('아무것도 없으면 getItem 은 null, keys 는 빈 배열', async () => {
        const t = setup()
        expect(await t.store.getItem('a')).toBeNull()
        expect(await t.store.keys()).toEqual([])
        expect(t.pending()).toHaveLength(0)
    })

    it('setItem 한 값은 JSON 으로 둔 것이라 꺼낼 때마다 새 사본이 나온다', async () => {
        const t = setup()
        const value = { a: [1, 2], b: 'x' }
        await t.store.setItem('k', value)
        value.a.push(3)
        const got = await t.store.getItem('k')
        expect(got).toEqual({ a: [1, 2], b: 'x' })
        got.a.push(9)
        expect(await t.store.getItem('k')).toEqual({ a: [1, 2], b: 'x' })
    })

    it('undefined 는 null 로, 함수는 null 로 저장된다(JSON 저장)', async () => {
        const t = setup()
        await t.store.setItem('u', undefined)
        await t.store.setItem('f', () => 1)
        expect(await t.store.getItem('u')).toBeNull()
        expect(await t.store.getItem('f')).toBeNull()
    })

    it('BigInt 는 JSON 으로 만들 수 없어 던진다', async () => {
        const t = setup()
        await expect(t.store.setItem('k', 10n)).rejects.toThrow()
    })

    it('keys 는 넣은 순서이고 removeItem, clear 가 지운다', async () => {
        const t = setup()
        await t.store.setItem('a', 1)
        await t.store.setItem('b', 2)
        await t.store.setItem('c', 3)
        expect(await t.store.keys()).toEqual(['a', 'b', 'c'])
        await t.store.removeItem('b')
        expect(await t.store.keys()).toEqual(['a', 'c'])
        expect(await t.store.getItem('b')).toBeNull()
        await t.store.clear()
        expect(await t.store.keys()).toEqual([])
    })

    it('같은 키를 덮어써도 자리를 유지한다(Map.set 과 같다)', async () => {
        const t = setup()
        await t.store.setItem('a', 1)
        await t.store.setItem('b', 2)
        await t.store.setItem('a', 3)
        expect(await t.store.keys()).toEqual(['a', 'b'])
    })
})

describe('미룬 저장(flush)', () => {
    it('쓰기마다 1초 뒤 저장을 한 번만 예약한다', async () => {
        const t = setup()
        await t.store.setItem('a', 1)
        await t.store.setItem('b', 2)
        expect(t.pending()).toHaveLength(1)
        expect(t.pending()[0].delay).toBe(defaultPluginStorageOptions.flushDelay)
        expect(t.pending()[0].delay).toBe(1000)
    })

    it('작은 값 총량이 512KB 늘 때마다 1초씩 늦추고 15초를 넘지 않는다', async () => {
        const t = setup({ largeThreshold: 100 * 1024 * 1024, indexBudget: 100 * 1024 * 1024 })
        await t.store.setItem('big', 'x'.repeat(1.5 * 1024 * 1024))
        // 쓰기 직후 markDirty 시점의 smallBytes 는 값 길이(JSON 따옴표 포함) = 1572866 => floor(/524288)=3
        expect(t.pending()[0].delay).toBe(1000 + 3 * 1000)
        const t2 = setup({ largeThreshold: 100 * 1024 * 1024, indexBudget: 100 * 1024 * 1024 })
        await t2.store.setItem('huge', 'x'.repeat(20 * 1024 * 1024))
        expect(t2.pending()[0].delay).toBe(15000)
    })

    it('예약한 저장이 돌면 새 인덱스를 쓰고 DB 의 포인터를 옮긴다', async () => {
        const t = setup()
        await t.store.setItem('a', { n: 1 })
        await t.fire()
        const pointer = t.db.pluginCustomStorage![PLUGIN_STORAGE_INDEX_KEY]
        expect(pointer).toBe('id1')
        expect(t.items.get('id1')).toEqual({
            type: 'risu-plugin-storage-index',
            version: 1,
            entries: [{ k: 'a', s: '{"n":1}' }],
            trash: [],
        })
    })

    it('다음 저장은 이전 인덱스를 휴지통(index: true)에 넣고 새 인덱스에도 적는다', async () => {
        const t = setup()
        await t.store.setItem('a', 1)
        await t.store.flush()
        t.setNow(2_000_000)
        await t.store.setItem('b', 2)
        await t.store.flush()
        expect(t.db.pluginCustomStorage![PLUGIN_STORAGE_INDEX_KEY]).toBe('id2')
        const index = t.items.get('id2') as any
        expect(index.entries).toEqual([{ k: 'a', s: '1' }, { k: 'b', s: '2' }])
        expect(index.trash).toEqual([{ id: 'id1', at: 2_000_000, index: true }])
        // 예전 인덱스는 지워지지 않고 남아 있다
        expect(t.items.has('id1')).toBe(true)
    })

    it('저장 직전에 예약한 시간 종료를 취소한다', async () => {
        const t = setup()
        await t.store.setItem('a', 1)
        const timer = t.timers[0]
        await t.store.flush()
        expect(timer.cancelled).toBe(true)
        expect(t.pending()).toHaveLength(0)
    })

    it('인덱스 쓰기가 실패하면 던지고 15초 뒤로 다시 예약한다', async () => {
        const t = setup()
        await t.store.setItem('a', 1)
        t.state.failSet = true
        await expect(t.store.flush()).rejects.toThrow('Failed to write plugin storage index')
        expect(t.pending()).toHaveLength(1)
        expect(t.pending()[0].delay).toBe(15000)
        expect(t.db.pluginCustomStorage?.[PLUGIN_STORAGE_INDEX_KEY]).toBeUndefined()
        t.state.failSet = false
        await t.store.flush()
        expect(t.db.pluginCustomStorage![PLUGIN_STORAGE_INDEX_KEY]).toBeDefined()
    })

    it('예약한 저장이 실패하면 로거에 남긴다', async () => {
        const t = setup()
        await t.store.setItem('a', 1)
        t.state.failSet = true
        const timer = t.pending()[0]
        timer.fired = true
        timer.callback()
        await new Promise((r) => setTimeout(r, 0))
        expect(t.calls.some((c) => c.level === 'error' && c.args[0] === 'Failed to save plugin storage')).toBe(true)
    })

    it('불러오기 전에는 flush 가 아무것도 하지 않는다', async () => {
        const t = setup()
        await t.store.flush()
        expect(t.items.size).toBe(0)
    })

    it('다른 저장소 객체로 다시 읽으면 같은 값이 나온다', async () => {
        const t = setup()
        await t.store.setItem('a', { x: 1 })
        await t.store.setItem('b', 'two')
        await t.store.flush()
        const { store: second } = (() => {
            const calls = makeLogger()
            return {
                store: new PluginStorageStore(
                    t.backend,
                    () => t.db.pluginCustomStorage,
                    () => (t.db.pluginCustomStorage ??= {}),
                    { logger: calls.logger, setTimer: () => () => {} },
                ),
            }
        })()
        expect(await second.getItem('a')).toEqual({ x: 1 })
        expect(await second.getItem('b')).toBe('two')
        expect(await second.keys()).toEqual(['a', 'b'])
    })
})

describe('큰 값', () => {
    const small = { largeThreshold: 50, alwaysSmallSize: 10 }

    it('JSON 길이가 임계값을 넘으면 따로 저장하고 인덱스에는 id 만 적는다', async () => {
        const t = setup(small)
        const big = { text: 'x'.repeat(100) }
        await t.store.setItem('big', big)
        expect(t.items.get('id1')).toEqual(big)
        await t.store.flush()
        const pointer = t.db.pluginCustomStorage![PLUGIN_STORAGE_INDEX_KEY]
        expect((t.items.get(pointer) as any).entries).toEqual([{ k: 'big', l: 'id1' }])
        expect(await t.store.getItem('big')).toEqual(big)
    })

    it('임계값과 같으면 작은 값이다(> 로 비교)', async () => {
        const t = setup({ largeThreshold: 12, alwaysSmallSize: 4 })
        // JSON 길이 12: "abcdefghij" (따옴표 포함 12)
        await t.store.setItem('k', 'abcdefghij')
        expect(t.items.size).toBe(0)
        await t.store.setItem('k2', 'abcdefghijk')
        expect(t.items.size).toBe(1)
    })

    it('작은 값 총량이 예산을 넘기면 임계값 아래여도 따로 저장한다(alwaysSmallSize 보다 클 때만)', async () => {
        const t = setup({ largeThreshold: 1000, alwaysSmallSize: 10, indexBudget: 60 })
        await t.store.setItem('a', 'x'.repeat(30)) // 32, 예산 안
        expect(t.items.size).toBe(0)
        await t.store.setItem('b', 'y'.repeat(30)) // 32+32 > 60
        expect(t.items.size).toBe(1)
        await t.store.setItem('c', 'z'.repeat(4)) // alwaysSmallSize 이하는 항상 인덱스
        expect(t.items.size).toBe(1)
    })

    it('큰 값을 쓰는 동안에도 같은 키를 읽으면 메모리에서 읽는다', async () => {
        const t = setup(small)
        let release!: () => void
        const gate = new Promise<void>((r) => { release = r })
        const originalSet = t.backend.set
        t.backend.set = async (id, value) => { await gate; return originalSet(id, value) }
        const writing = t.store.setItem('big', { text: 'x'.repeat(100) })
        await new Promise((r) => setTimeout(r, 0))
        expect(await t.store.getItem('big')).toEqual({ text: 'x'.repeat(100) })
        expect(await t.store.keys()).toEqual(['big'])
        release()
        await writing
    })

    it('큰 값을 쓰는 중에 같은 키를 다시 쓰면 앞선 쓰기의 id 는 휴지통으로 간다', async () => {
        const t = setup(small)
        let release!: () => void
        const gate = new Promise<void>((r) => { release = r })
        const originalSet = t.backend.set
        let first = true
        t.backend.set = async (id, value) => {
            if (first) { first = false; await gate }
            return originalSet(id, value)
        }
        const firstWrite = t.store.setItem('big', { text: 'a'.repeat(100) })
        await new Promise((r) => setTimeout(r, 0))
        await t.store.setItem('big', { text: 'b'.repeat(100) })
        release()
        await firstWrite
        await t.store.flush()
        const pointer = t.db.pluginCustomStorage![PLUGIN_STORAGE_INDEX_KEY]
        const index = t.items.get(pointer) as any
        expect(index.entries).toEqual([{ k: 'big', l: 'id2' }])
        expect(index.trash.map((x: any) => x.id)).toContain('id1')
        expect(await t.store.getItem('big')).toEqual({ text: 'b'.repeat(100) })
    })

    it('큰 값 쓰기가 실패하면 던지고 쓴 id 는 휴지통으로 간다', async () => {
        const t = setup(small)
        t.state.failNextLargeSet = true
        await expect(t.store.setItem('big', 'x'.repeat(100))).rejects.toThrow('Failed to write plugin storage item "big"')
        expect(t.store.protectedIds()).toContain('id1')
        expect(await t.store.getItem('big')).toBeNull()
    })

    it('큰 값을 지우거나 덮어쓰면 이전 id 는 휴지통에 들어가고 지워지지 않는다', async () => {
        const t = setup(small)
        await t.store.setItem('big', 'x'.repeat(100))
        await t.store.flush()
        await t.store.removeItem('big')
        await t.store.flush()
        expect(t.items.has('id1')).toBe(true)
        const pointer = t.db.pluginCustomStorage![PLUGIN_STORAGE_INDEX_KEY]
        const index = t.items.get(pointer) as any
        expect(index.entries).toEqual([])
        expect(index.trash.map((x: any) => x.id)).toContain('id1')
        expect(t.store.protectedIds()).toContain('id1')
    })

    it('referencedIds 는 포인터와 큰 값 id 를 돌려준다', async () => {
        const t = setup(small)
        await t.store.setItem('big', 'x'.repeat(100))
        await t.store.setItem('s', 1)
        await t.store.flush()
        const ids = await t.store.referencedIds(t.db.pluginCustomStorage)
        expect(ids).toEqual(['id2', 'id1'])
        expect(await t.store.referencedIds(undefined)).toEqual([])
        expect(await t.store.referencedIds({})).toEqual([])
    })

    it('referencedIds 는 다른 포인터를 주면 그 인덱스를 읽고, 읽을 수 없으면 포인터만 돌려준다', async () => {
        const t = setup(small)
        await t.store.setItem('big', 'x'.repeat(100))
        await t.store.flush()
        const pointer = t.db.pluginCustomStorage![PLUGIN_STORAGE_INDEX_KEY]
        const other = new PluginStorageStore(t.backend, () => undefined, () => ({}), { logger: makeLogger().logger, setTimer: () => () => {} })
        expect(await other.referencedIds({ [PLUGIN_STORAGE_INDEX_KEY]: pointer })).toEqual([pointer, 'id1'])
        expect(await other.referencedIds({ [PLUGIN_STORAGE_INDEX_KEY]: 'missing' })).toEqual(['missing'])
    })
})

describe('불러오기와 휴지통 정리', () => {
    it('포인터가 가리키는 인덱스를 읽을 수 없으면 던진다(빈 인덱스로 덮어쓰지 않는다)', async () => {
        const t = setup({}, { [PLUGIN_STORAGE_INDEX_KEY]: 'gone' })
        await expect(t.store.getItem('a')).rejects.toThrow('Failed to load plugin storage index')
        await expect(t.store.setItem('a', 1)).rejects.toThrow('Failed to load plugin storage index')
    })

    it('휴지통의 오래된 항목은 불러올 때 지우고, 아직 기한 안인 것은 남긴다', async () => {
        const t = setup()
        const day = 24 * 60 * 60 * 1000
        const now = t.getNow()
        t.items.set('idx', {
            type: 'risu-plugin-storage-index',
            version: 1,
            entries: [{ k: 'live', l: 'liveBig' }],
            trash: [
                { id: 'oldLarge', at: now - day },
                { id: 'freshLarge', at: now - day + 1 },
                { id: 'oldIndex', at: now - 60 * 60 * 1000, index: true },
                { id: 'freshIndex', at: now - 60 * 60 * 1000 + 1, index: true },
                { id: 'liveBig', at: now - 10 * day },
                { id: 5, at: 1 },
            ],
        })
        t.items.set('liveBig', 'v')
        t.db.pluginCustomStorage = { [PLUGIN_STORAGE_INDEX_KEY]: 'idx' }
        await t.store.load()
        expect(t.removed).toEqual([['oldLarge', 'oldIndex']])
        expect(t.store.protectedIds().sort()).toEqual(['freshIndex', 'freshLarge', 'idx', 'liveBig'].sort())
    })

    it('휴지통 정리가 실패해도 불러오기는 끝난다', async () => {
        const t = setup()
        t.state.failRemove = true
        t.setNow(200_000_000)
        t.items.set('idx', {
            type: 'risu-plugin-storage-index', version: 1, entries: [],
            trash: [{ id: 'old', at: 0 }],
        })
        t.db.pluginCustomStorage = { [PLUGIN_STORAGE_INDEX_KEY]: 'idx' }
        await t.store.load()
        await new Promise((r) => setTimeout(r, 0))
        expect(t.calls.some((c) => c.level === 'error' && c.args[0] === 'Failed to delete unused plugin storage items')).toBe(true)
    })

    it('DB 의 포인터가 밖에서 바뀌면 경고하고 저장된 쪽으로 다시 읽는다', async () => {
        const t = setup()
        await t.store.setItem('a', 1)
        await t.store.flush()
        t.items.set('other', { type: 'risu-plugin-storage-index', version: 1, entries: [{ k: 'z', s: '"restored"' }], trash: [] })
        t.db.pluginCustomStorage![PLUGIN_STORAGE_INDEX_KEY] = 'other'
        expect(await t.store.getItem('z')).toBe('restored')
        expect(await t.store.getItem('a')).toBeNull()
        expect(t.calls.some((c) => c.level === 'warn')).toBe(true)
    })

    it('인덱스 항목 중 이름이 글자가 아니거나 값이 없는 것은 건너뛴다', async () => {
        const t = setup()
        t.items.set('idx', {
            type: 'risu-plugin-storage-index', version: 1,
            entries: [{ k: 5, s: '1' }, { k: 'a' }, { k: 'b', s: '2' }, null],
            trash: [],
        })
        t.db.pluginCustomStorage = { [PLUGIN_STORAGE_INDEX_KEY]: 'idx' }
        expect(await t.store.keys()).toEqual(['b'])
    })
})

describe('옛 저장 방식 옮기기', () => {
    it('DB 에 직접 들어 있던 값을 인덱스로 옮기고 DB 에서는 지운다', async () => {
        const t = setup({}, { a: 1, b: 'text', c: { d: [1] } })
        expect(t.store.needsMigration()).toBe(true)
        expect(await t.store.getItem('a')).toBe(1)
        expect(t.migrated).toHaveBeenCalledTimes(1)
        const storage = t.db.pluginCustomStorage!
        expect(Object.keys(storage)).toEqual([PLUGIN_STORAGE_INDEX_KEY])
        const index = t.items.get(storage[PLUGIN_STORAGE_INDEX_KEY]) as any
        expect(index.entries).toEqual([
            { k: 'a', s: '1' },
            { k: 'b', s: '"text"' },
            { k: 'c', s: '{"d":[1]}' },
        ])
        expect(await t.store.keys()).toEqual(['a', 'b', 'c'])
        expect(t.store.needsMigration()).toBe(false)
    })

    it('값이 undefined 인 키는 없는 것으로 본다', async () => {
        const t = setup({}, { a: undefined })
        expect(t.store.needsMigration()).toBe(false)
        expect(await t.store.keys()).toEqual([])
    })

    it('옮기는 동안 진행 글을 알리고 끝에 null 을 알린다', async () => {
        const messages: (string | null)[] = []
        const t = setup({}, { a: 1, b: 2 })
        await t.store.migrate((m) => messages.push(m))
        expect(messages).toEqual([
            'Migrating plugin storage... 1 items left',
            'Migrating plugin storage... 0 items left',
            null,
        ])
    })

    it('큰 inline 값은 따로 저장해서 옮기고, 쓰기에 실패하면 inline 으로 둔다', async () => {
        const big = 'x'.repeat(300 * 1024)
        const t = setup({}, { big })
        await t.store.load()
        expect(t.items.get('id1')).toBe(big)
        expect(t.db.pluginCustomStorage!.big).toBeUndefined()

        const f = setup({}, { big })
        f.state.failNextLargeSet = true
        await f.store.load()
        expect(f.db.pluginCustomStorage!.big).toBe(big)
        expect(f.calls.some((c) => c.level === 'error' && String(c.args[0]).includes('keeping it inline'))).toBe(true)
    })

    it('_coldplugin 키별 지도의 값을 읽어 작은 것은 인덱스에 넣고 그 id 는 휴지통에 넣는다', async () => {
        const t = setup({}, { [PLUGIN_STORAGE_LEGACY_MAP_KEY]: { k1: 'legacy1', k2: 'legacy2' } })
        t.items.set('legacy1', { v: 1 })
        t.items.set('legacy2', null)
        expect(t.store.needsMigration()).toBe(true)
        expect(await t.store.getItem('k1')).toEqual({ v: 1 })
        expect(await t.store.getItem('k2')).toBeNull()
        const storage = t.db.pluginCustomStorage!
        expect(storage[PLUGIN_STORAGE_LEGACY_MAP_KEY]).toBeUndefined()
        const index = t.items.get(storage[PLUGIN_STORAGE_INDEX_KEY]) as any
        expect(index.entries).toEqual([{ k: 'k1', s: '{"v":1}' }, { k: 'k2', s: 'null' }])
        expect(index.trash.map((x: any) => x.id).sort()).toEqual(['legacy1', 'legacy2'])
    })

    it('큰 _coldplugin 값은 옛 id 를 그대로 가리킨다', async () => {
        const t = setup({ largeThreshold: 20 }, { [PLUGIN_STORAGE_LEGACY_MAP_KEY]: { k: 'legacyBig' } })
        t.items.set('legacyBig', 'x'.repeat(50))
        await t.store.load()
        const index = t.items.get(t.db.pluginCustomStorage![PLUGIN_STORAGE_INDEX_KEY]) as any
        expect(index.entries).toEqual([{ k: 'k', l: 'legacyBig' }])
        expect(index.trash).toEqual([])
    })

    it('옛 지도의 값 읽기가 던지면 그 키는 옮기지 않고 지도에 남긴다(다음 불러오기에 다시 시도)', async () => {
        const t = setup({}, { [PLUGIN_STORAGE_LEGACY_MAP_KEY]: { bad: 'boom' } })
        t.backend.get = async () => { throw new Error('read failed') }
        await t.store.load()
        expect(t.calls.some((c) => c.level === 'error' && String(c.args[0]).includes('retrying on next load'))).toBe(true)
        expect(t.db.pluginCustomStorage![PLUGIN_STORAGE_LEGACY_MAP_KEY]).toEqual({ bad: 'boom' })
    })

    it('DB 직접 값이 있는 키는 옛 지도의 값을 읽지 않고 버린다', async () => {
        const t = setup({}, { x: 'inline', [PLUGIN_STORAGE_LEGACY_MAP_KEY]: { x: 'legacyX' } })
        const get = vi.fn(async () => 'old')
        t.backend.get = get
        expect(await t.store.getItem('x')).toBe('inline')
        expect(get).not.toHaveBeenCalledWith('legacyX')
        expect(t.db.pluginCustomStorage![PLUGIN_STORAGE_LEGACY_MAP_KEY]).toBeUndefined()
    })

    it('옮기기 전에 DB 에 직접 쓰인 값도 getItem 이 읽는다(불러온 뒤 쓰인 값)', async () => {
        const t = setup()
        await t.store.load()
        t.db.pluginCustomStorage = { late: 'v' }
        // 포인터가 같으므로(둘 다 null) 다시 읽지 않고 inline 을 그대로 본다
        expect(await t.store.getItem('late')).toBe('v')
        expect(await t.store.keys()).toEqual(['late'])
    })

    it('setItem 으로 덮어쓴 키는 옛 inline 값이 가려지고 다음 저장 때 DB 에서 지워진다', async () => {
        const t = setup()
        await t.store.load()
        t.db.pluginCustomStorage = { k: 'old' }
        await t.store.setItem('k', 'new')
        expect(await t.store.getItem('k')).toBe('new')
        await t.store.flush()
        expect(t.db.pluginCustomStorage!.k).toBeUndefined()
    })
})
