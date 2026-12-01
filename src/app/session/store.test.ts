import { describe, expect, it } from 'vitest'
import { createReactive, createStore, fieldStore } from './store'

describe('createStore', () => {
    it('set 하면 값이 바뀌고 알림이 간다', () => {
        const seen: string[] = []
        const s = createStore(0, (name) => seen.push(name), 'x')
        s.set(3)
        expect(s.get()).toBe(3)
        expect(seen).toEqual(['x'])
    })

    it('원시값이 같으면 알리지 않는다(svelte writable 과 같다)', () => {
        const seen: string[] = []
        const s = createStore('a', (name) => seen.push(name), 'x')
        s.set('a')
        expect(seen).toEqual([])
    })

    it('객체는 같은 객체를 다시 넣어도 알린다(svelte safe_not_equal)', () => {
        const seen: string[] = []
        const o = { a: 1 }
        const s = createStore(o, (name) => seen.push(name), 'x')
        s.set(o)
        expect(seen).toEqual(['x'])
    })

    it('NaN 을 NaN 으로 바꾸면 알리지 않는다', () => {
        const seen: string[] = []
        const s = createStore(NaN, (name) => seen.push(name), 'x')
        s.set(NaN)
        expect(seen).toEqual([])
    })

    it('onChange 는 바뀔 때만 새 값을 받고, 끊으면 더 받지 않는다', () => {
        const s = createStore(1, () => {})
        const got: number[] = []
        const off = s.onChange((v) => got.push(v))
        s.set(2)
        off()
        s.set(3)
        expect(got).toEqual([2])
    })

    it('touch 는 제자리에서 고친 값을 알린다', () => {
        const seen: string[] = []
        const s = createStore({ n: 1 }, (name) => seen.push(name), 'x')
        s.get().n = 2
        s.touch()
        expect(seen).toEqual(['x'])
    })
})

describe('createReactive', () => {
    it('필드를 바로 고치면 알린다', () => {
        const seen: string[] = []
        const p = createReactive({ mouseX: 0, mouseY: 0 }, (name) => seen.push(name), 'popupStore')
        p.mouseX = 5
        expect(p.mouseX).toBe(5)
        expect(seen).toEqual(['popupStore'])
    })

    it('같은 값을 넣으면 알리지 않는다', () => {
        const seen: string[] = []
        const p = createReactive({ open: false }, (name) => seen.push(name))
        p.open = false
        expect(seen).toEqual([])
    })

    it('배열의 push·splice 와 안쪽 객체 고치기도 알린다', () => {
        const seen: string[] = []
        const list = createReactive<{ id: string, n: number }[]>([], (name) => seen.push(name), 'menu')
        list.push({ id: 'a', n: 1 })
        expect(seen.length).toBeGreaterThan(0)
        seen.length = 0
        list[0].n = 2
        expect(seen).toEqual(['menu'])
        seen.length = 0
        const idx = list.findIndex((m) => m.id === 'a')
        list.splice(idx, 1)
        expect(list.length).toBe(0)
        expect(seen.length).toBeGreaterThan(0)
    })

    it('필드를 지워도 알린다', () => {
        const seen: string[] = []
        const o = createReactive<{ a?: number }>({ a: 1 }, (name) => seen.push(name))
        delete o.a
        expect(o.a).toBeUndefined()
        expect(seen.length).toBe(1)
    })

    it('같은 안쪽 객체는 같은 프록시로 돌려준다', () => {
        const o = createReactive({ inner: { v: 1 } }, () => {})
        expect(o.inner).toBe(o.inner)
    })

    it('프록시를 다른 곳에 넣어도 원본 객체가 저장된다', () => {
        const o = createReactive<{ a: { v: number } | null, b: { v: number } | null }>({ a: { v: 1 }, b: null }, () => {})
        o.b = o.a
        expect(o.b).toBe(o.a)
    })

    it('JSON 으로 바꿀 수 있다', () => {
        const o = createReactive({ list: [1, 2], x: 'y' }, () => {})
        expect(JSON.stringify(o)).toBe('{"list":[1,2],"x":"y"}')
    })
})

describe('fieldStore', () => {
    it('객체의 필드를 Store 로 보여 준다', () => {
        const seen: string[] = []
        const o = createReactive({ text: '' }, (name) => seen.push(name))
        const s = fieldStore(o, 'text')
        s.set('loading')
        expect(o.text).toBe('loading')
        expect(s.get()).toBe('loading')
        expect(seen.length).toBe(1)
    })
})
