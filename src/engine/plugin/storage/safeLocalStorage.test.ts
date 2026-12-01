import { describe, expect, it } from 'vitest'
import { MemoryBlobStore } from './memoryBlobStore.testkit'
import {
    SAFE_LOCAL_PLUGIN_STORAGE_PREFIX,
    SAFE_LOCAL_STORAGE_PREFIX,
    SafeLocalPluginStorage,
    SafeLocalStorage,
} from './safeLocalStorage'

// 기대값은 원본 reference/src/ts/plugins/pluginSafeClass.ts:9-77 을 읽고 구했다.
describe('SafeLocalStorage', () => {
    it('없는 키는 null, 넣은 값은 글자로 돌려준다', async () => {
        const s = new SafeLocalStorage(new MemoryBlobStore())
        expect(await s.getItem('a')).toBeNull()
        await s.setItem('a', 'value')
        expect(await s.getItem('a')).toBe('value')
    })

    it('글자가 아닌 값도 localStorage 처럼 String(값)으로 저장한다', async () => {
        const s = new SafeLocalStorage(new MemoryBlobStore())
        await s.setItem('n', 12 as any)
        await s.setItem('o', { a: 1 } as any)
        await s.setItem('u', undefined as any)
        expect(await s.getItem('n')).toBe('12')
        expect(await s.getItem('o')).toBe('[object Object]')
        expect(await s.getItem('u')).toBe('undefined')
    })

    it('빈 글자도 저장된 값이다', async () => {
        const s = new SafeLocalStorage(new MemoryBlobStore())
        await s.setItem('e', '')
        expect(await s.getItem('e')).toBe('')
    })

    it('keys, key, length, removeItem, clear', async () => {
        const store = new MemoryBlobStore()
        const s = new SafeLocalStorage(store)
        await s.setItem('a', '1')
        await s.setItem('b', '2')
        expect(await s.keys()).toEqual(['a', 'b'])
        expect(await s.length()).toBe(2)
        expect(await s.key(0)).toBe('a')
        expect(await s.key(1)).toBe('b')
        expect(await s.key(2)).toBeNull()
        await s.removeItem('a')
        expect(await s.keys()).toEqual(['b'])
        await s.clear()
        expect(await s.keys()).toEqual([])
        expect(await s.length()).toBe(0)
        expect(store.map.size).toBe(0)
    })

    it('safe_plugin_ 로 시작하는 키만 목록에 나오고 다른 저장소의 키와 섞이지 않는다', async () => {
        const store = new MemoryBlobStore()
        const s = new SafeLocalStorage(store)
        const p = new SafeLocalPluginStorage(store)
        await s.setItem('shared', 'a')
        await p.setItem('shared', 'b')
        await store.set(SAFE_LOCAL_STORAGE_PREFIX + 'other_key', new Uint8Array([1]))
        expect(await s.keys()).toEqual(['shared'])
        expect(await p.keys()).toEqual(['shared'])
        expect(await s.getItem('shared')).toBe('a')
        expect(await p.getItem('shared')).toBe('b')
        expect(await s.key(5)).toBeNull()
    })

    it('저장 키는 원본과 같이 safe_plugin_ 접두어가 붙는다', async () => {
        const store = new MemoryBlobStore()
        await new SafeLocalStorage(store).setItem('x', 'y')
        await new SafeLocalPluginStorage(store).setItem('x', 1)
        expect([...store.map.keys()].sort()).toEqual([
            SAFE_LOCAL_PLUGIN_STORAGE_PREFIX + 'safe_plugin_x',
            SAFE_LOCAL_STORAGE_PREFIX + 'safe_plugin_x',
        ].sort())
    })
})

describe('SafeLocalPluginStorage', () => {
    it('REMOTE_REQUIRED 표시를 가진다(원본 51-52행)', () => {
        expect(new SafeLocalPluginStorage(new MemoryBlobStore()).__classType).toBe('REMOTE_REQUIRED')
    })

    it('JSON 으로 쓸 수 있는 값을 그대로 돌려주고, 없으면 null', async () => {
        const s = new SafeLocalPluginStorage(new MemoryBlobStore())
        expect(await s.getItem('a')).toBeNull()
        await s.setItem('a', { x: [1, 'two', null] })
        await s.setItem('n', 0)
        await s.setItem('t', false)
        await s.setItem('s', '')
        expect(await s.getItem('a')).toEqual({ x: [1, 'two', null] })
        expect(await s.getItem('n')).toBe(0)
        expect(await s.getItem('t')).toBe(false)
        expect(await s.getItem('s')).toBe('')
    })

    it('IndexedDB 구조화 복제처럼 Uint8Array, Date, Map, Set 이 그 모양 그대로 돌아온다(parity/pluginStorage.test.ts 가 원본과 대조한다)', async () => {
        const s = new SafeLocalPluginStorage(new MemoryBlobStore())
        await s.setItem('bytes', new Uint8Array([1, 2, 3]))
        await s.setItem('date', new Date(1_700_000_000_000))
        await s.setItem('map', new Map([['a', 1]]))
        await s.setItem('set', new Set([1, 2]))
        await s.setItem('nested', { data: new Uint8Array([9, 8]), name: 'x' })
        const bytes = await s.getItem<Uint8Array>('bytes')
        expect(Object.prototype.toString.call(bytes)).toBe('[object Uint8Array]')
        expect([...(bytes as Uint8Array)]).toEqual([1, 2, 3])
        expect(await s.getItem('date')).toEqual(new Date(1_700_000_000_000))
        expect(await s.getItem('map')).toEqual(new Map([['a', 1]]))
        expect(await s.getItem('set')).toEqual(new Set([1, 2]))
        expect((await s.getItem<{ data: Uint8Array; name: string }>('nested'))?.name).toBe('x')
    })

    it('복제할 수 없는 값(함수)은 DataCloneError 로 거부된다(IndexedDB 와 같다)', async () => {
        const s = new SafeLocalPluginStorage(new MemoryBlobStore())
        await expect(s.setItem('f', () => 1)).rejects.toThrow()
        expect(await s.keys()).toEqual([])
    })

    it('undefined 는 null 로 저장된다(localforage 와 같다)', async () => {
        const s = new SafeLocalPluginStorage(new MemoryBlobStore())
        await s.setItem('u', undefined)
        expect(await s.getItem('u')).toBeNull()
        expect(await s.keys()).toEqual(['u'])
    })

    it('removeItem 과 clear', async () => {
        const s = new SafeLocalPluginStorage(new MemoryBlobStore())
        await s.setItem('a', 1)
        await s.setItem('b', 2)
        await s.removeItem('a')
        expect(await s.keys()).toEqual(['b'])
        await s.clear()
        expect(await s.keys()).toEqual([])
    })
})
