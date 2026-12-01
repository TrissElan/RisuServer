import { describe, expect, it } from 'vitest'
import { SaveKVStore, saveKVSourceFromData, type SaveKVData } from './saveKV'

describe('SaveKVStore', () => {
    it('get/set/has/delete/keys/clear', () => {
        const kv = new SaveKVStore()
        expect(kv.get('n', 'k')).toBeNull()
        kv.set('n', 'k', { a: 1 })
        expect(kv.get('n', 'k')).toEqual({ a: 1 })
        expect(kv.has('n', 'k')).toBe(true)
        expect(kv.has('n', 'zz')).toBe(false)
        expect(kv.keys('n')).toEqual(['k'])
        expect(kv.keys('none')).toEqual([])
        kv.delete('n', 'k')
        expect(kv.has('n', 'k')).toBe(false)
        kv.set('n', 'a', 1)
        kv.set('n', 'b', 2)
        kv.clear('n')
        expect(kv.keys('n')).toEqual([])
    })

    it('undefined 와 함수는 null 로 저장한다', () => {
        const kv = new SaveKVStore()
        kv.set('n', 'u', undefined)
        kv.set('n', 'f', () => 1)
        expect(kv.get('n', 'u')).toBeNull()
        expect(kv.has('n', 'u')).toBe(true)
        expect(kv.encodeNamespace('n')).toBe('{"version":1,"entries":[{"k":"u","v":null},{"k":"f","v":null}]}')
    })

    it('JSON 으로 못 나타내는 값은 던진다', () => {
        const kv = new SaveKVStore()
        expect(() => kv.set('n', 'k', 1n)).toThrow()
        const cyc: any = {}
        cyc.self = cyc
        expect(() => kv.set('n', 'k', cyc)).toThrow()
        expect(kv.hasDirty()).toBe(false)
    })

    it('encodeNamespace: 비었거나 없으면 null, 삽입 순서를 지킨다(키 "0" 도 순서대로)', () => {
        const kv = new SaveKVStore()
        expect(kv.encodeNamespace('n')).toBeNull()
        kv.set('n', 'b', 1)
        kv.set('n', '0', 2)
        kv.set('n', 'a', 3)
        expect(kv.encodeNamespace('n')).toBe('{"version":1,"entries":[{"k":"b","v":1},{"k":"0","v":2},{"k":"a","v":3}]}')
        kv.clear('n')
        expect(kv.encodeNamespace('n')).toBeNull()
    })

    it('같은 키를 다시 set 하면 위치는 그대로, 값만 바뀐다', () => {
        const kv = new SaveKVStore()
        kv.set('n', 'a', 1)
        kv.set('n', 'b', 2)
        kv.set('n', 'a', 9)
        expect(kv.encodeNamespace('n')).toBe('{"version":1,"entries":[{"k":"a","v":9},{"k":"b","v":2}]}')
    })

    it('키와 값의 특수 문자를 이스케이프한다', () => {
        const kv = new SaveKVStore()
        kv.set('n', 'k"\n 😀', 'v"\\')
        expect(kv.encodeNamespace('n')).toBe(`{"version":1,"entries":[{"k":${JSON.stringify('k"\n 😀')},"v":"v\\"\\\\"}]}`)
    })

    it('dirty 추적: set, 실제로 있던 키의 delete, 값이 있는 clear 만 dirty', () => {
        const kv = new SaveKVStore()
        expect(kv.hasDirty()).toBe(false)
        kv.delete('n', 'none')
        kv.clear('n')
        expect(kv.hasDirty()).toBe(false)
        kv.set('n', 'k', 1)
        expect(kv.hasDirty()).toBe(true)
        expect(kv.takeDirty()).toEqual(['n'])
        expect(kv.hasDirty()).toBe(false)
        kv.delete('n', 'k')
        expect(kv.takeDirty()).toEqual(['n'])
        kv.clear('n') // 이미 비어 있음
        expect(kv.hasDirty()).toBe(false)
        kv.markDirty(['x', 'y'])
        expect(kv.takeDirty()).toEqual(['x', 'y'])
    })

    it('load: 처음 load 는 dirty 가 아니다. 읽을 수 없는 항목은 건너뛴다', () => {
        const kv = new SaveKVStore()
        const data = {
            n: { version: 1, entries: [{ k: 'a', v: 1 }, { k: 5, v: 2 }, { v: 3 }, null, { k: 'nov' }, { k: 'u', v: undefined }] },
            bad: null,
            bad2: { version: 1, entries: 'x' },
        } as unknown as SaveKVData
        kv.load(data)
        expect(kv.hasDirty()).toBe(false)
        expect(kv.keys('n')).toEqual(['a', 'u'])
        expect(kv.get('n', 'u')).toBeNull()
        expect(kv.namespaces()).toEqual(['n', 'bad', 'bad2'])
        expect(kv.encodeNamespace('bad')).toBeNull()
    })

    it('load: 실행 중 두 번째 load 는 옛 이름 공간과 새 이름 공간을 모두 dirty 로 한다', () => {
        const kv = new SaveKVStore()
        kv.load({ old: { version: 1, entries: [{ k: 'a', v: 1 }] } })
        kv.set('old', 'b', 2)
        kv.load({ fresh: { version: 1, entries: [{ k: 'x', v: 1 }] } })
        expect(kv.takeDirty().sort()).toEqual(['fresh', 'old'])
        expect(kv.namespaces()).toEqual(['fresh'])
        kv.load(null)
        expect(kv.takeDirty()).toEqual(['fresh'])
        expect(kv.namespaces()).toEqual([])
    })
})

describe('saveKVSourceFromData', () => {
    it('저장된 데이터에서 이름 공간과 내용을 만든다', () => {
        const src = saveKVSourceFromData({
            a: { version: 1, entries: [{ k: 'k', v: [1] }] },
            e: { version: 1, entries: [] },
        })
        expect(src.namespaces()).toEqual(['a', 'e'])
        expect(src.encodeNamespace('a')).toBe('{"version":1,"entries":[{"k":"k","v":[1]}]}')
        expect(src.encodeNamespace('e')).toBeNull()
        expect(src.encodeNamespace('zz')).toBeNull()
    })

    it('null/undefined 는 빈 소스', () => {
        expect(saveKVSourceFromData(null).namespaces()).toEqual([])
        expect(saveKVSourceFromData(undefined).namespaces()).toEqual([])
    })
})
