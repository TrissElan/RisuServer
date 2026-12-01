import { describe, expect, it } from 'vitest'
import { createApiTestEnv } from './api.testkit'

describe('플러그인 저장소(pluginStorage 별칭의 뒷면)', () => {
    it('setItem, getItem, keys, key, length, removeItem, clear', async () => {
        const env = createApiTestEnv()
        const api = env.api
        await api._setPluginStorage('a', 1)
        await api._setPluginStorage('b', { x: 2 })
        expect(await api._getPluginStorage('a')).toBe(1)
        expect(await api._keysPluginStorage()).toEqual(['a', 'b'])
        expect(await api._keyPluginStorage(1)).toBe('b')
        expect(await api._keyPluginStorage(5)).toBeNull()
        expect(await api._lengthPluginStorage()).toBe(2)
        await api._removePluginStorage('a')
        expect(await api._lengthPluginStorage()).toBe(1)
        await api._clearPluginStorage()
        expect(await api._keysPluginStorage()).toEqual([])
    })
})

describe('안전 지역 저장소(safeLocalStorage 별칭의 뒷면)', () => {
    it('set, get, keys, key, length, remove, clear', async () => {
        const env = createApiTestEnv()
        const api = env.api
        await api._setSafeLocalStorage('k1', 'v1')
        await api._setSafeLocalStorage('k2', 'v2')
        expect(await api._getSafeLocalStorage('k1')).toBe('v1')
        expect(await api._getSafeLocalStorage('none')).toBeNull()
        expect(await api._keysSafeLocalStorage()).toEqual(['k1', 'k2'])
        expect(await api._keySafeLocalStorage(0)).toBe('k1')
        expect(await api._keySafeLocalStorage(3)).toBeNull()
        expect(await api._lengthSafeLocalStorage()).toBe(2)
        await api._removeSafeLocalStorage('k1')
        expect(await api._lengthSafeLocalStorage()).toBe(1)
        await api._clearSafeLocalStorage()
        expect(await api._keysSafeLocalStorage()).toEqual([])
    })
    it('값은 글자로 바뀌어 저장된다(localStorage 와 같다)', async () => {
        const env = createApiTestEnv()
        await env.api._setSafeLocalStorage('n', 5 as any)
        expect(await env.api._getSafeLocalStorage('n')).toBe('5')
    })
})

describe('getLocalPluginStorage', () => {
    it('JSON 값을 넣고 읽는 원격 참조를 돌려준다. 안전 지역 저장소와 섞이지 않는다', async () => {
        const env = createApiTestEnv()
        const store = env.api.getLocalPluginStorage() as any
        expect(store.__classType).toBe('REMOTE_REQUIRED')
        await store.setItem('obj', { a: [1, 2] })
        expect(await store.getItem('obj')).toEqual({ a: [1, 2] })
        expect(await store.keys()).toEqual(['obj'])
        expect(await env.api._keysSafeLocalStorage()).toEqual([])
        await store.removeItem('obj')
        expect(await store.getItem('obj')).toBeNull()
        await store.setItem('x', 1)
        await store.clear()
        expect(await store.keys()).toEqual([])
    })
})
