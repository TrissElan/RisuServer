import { describe, expect, it } from 'vitest'
import { createStoreView, createStoreViews, getCurrentCharacter, getCurrentChat, isStoreView, setCurrentCharacter, setCurrentChat, settleStoreViews, storeAssign, storeCopy } from './dbWrite'
import { makeChat, makeCharacter, makeTestTriggerContext } from './trigger.testkit'

describe('dbWrite', () => {
    it('storeCopy 는 내용이 같은 다른 객체를 준다', () => {
        const a = { x: { y: 1 } }
        const b = storeCopy(a)
        expect(b).toEqual(a)
        expect(b).not.toBe(a)
        expect(b.x).not.toBe(a.x)
        expect(storeCopy('text')).toBe('text')
    })
    it('setCurrentCharacter 는 이미 그 자리에 있는 같은 객체면 그대로 두고, 아니면 복사해 넣는다', () => {
        const { ctx } = makeTestTriggerContext()
        const same = ctx.db.characters[0]
        setCurrentCharacter(ctx, same)
        expect(ctx.db.characters[0]).toBe(same)
        const other = makeCharacter({ name: 'other' })
        setCurrentCharacter(ctx, other)
        expect(ctx.db.characters[0]).not.toBe(other)
        expect(ctx.db.characters[0].name).toBe('other')
    })
    it('characters 가 없으면 빈 배열로 만든다', () => {
        const { ctx } = makeTestTriggerContext()
        ;(ctx.db as { characters?: unknown }).characters = undefined
        expect(getCurrentCharacter(ctx)).toBeUndefined()
        expect(ctx.db.characters).toEqual([])
    })
    it('getCurrentChat 은 선택한 캐릭터의 chatPage 채팅', () => {
        const { ctx } = makeTestTriggerContext()
        const chat = makeChat({ name: 'second' })
        ctx.db.characters[0].chats.push(chat)
        ctx.db.characters[0].chatPage = 1
        expect(getCurrentChat(ctx)).toBe(chat)
    })
    it('setCurrentChat 은 DB 의 그 채팅이면 그대로, 아니면 복사해 넣는다', () => {
        const { ctx } = makeTestTriggerContext()
        const own = ctx.db.characters[0].chats[0]
        setCurrentChat(ctx, own)
        expect(ctx.db.characters[0].chats[0]).toBe(own)
        const foreign = makeChat({ name: 'foreign' })
        setCurrentChat(ctx, foreign)
        expect(ctx.db.characters[0].chats[0]).not.toBe(foreign)
        expect(ctx.db.characters[0].chats[0].name).toBe('foreign')
    })
})

// 기대값은 node_modules/svelte/src/internal/client/proxy.js 의 get(170-204), set(271-330), deleteProperty(155-173), ownKeys 를 읽어 정했다.
describe('보기 객체 (Svelte proxy 의 겉동작)', () => {
    it('읽기 전에 원래 객체를 바꾸면 보인다', () => {
        const raw: Record<string, unknown> = { a: 1 }
        const view = createStoreView(raw, new WeakSet())
        raw.a = 2
        expect(view.a).toBe(2)
    })
    it('읽은 뒤에 원래 객체를 바꾸면 보이지 않는다', () => {
        const raw: Record<string, unknown> = { a: 1 }
        const view = createStoreView(raw, new WeakSet())
        expect(view.a).toBe(1)
        raw.a = 2
        expect(view.a).toBe(1)
    })
    it('보기에 쓴 값은 원래 객체에 가지 않는다', () => {
        const raw: Record<string, unknown> = { a: 1 }
        const view = createStoreView(raw, new WeakSet())
        view.a = 5
        view.b = 6
        expect(view.a).toBe(5)
        expect(view.b).toBe(6)
        expect(raw).toEqual({ a: 1 })
    })
    it('없는 속성을 읽으면 그 뒤 원래 객체에 생겨도 보이지 않는다', () => {
        const raw: Record<string, unknown> = {}
        const view = createStoreView(raw, new WeakSet())
        expect(view.x).toBeUndefined()
        raw.x = 1
        expect(view.x).toBeUndefined()
        expect('x' in view).toBe(false)
    })
    it('읽지 않은 속성은 나중에 원래 객체에 생겨도 보인다', () => {
        const raw: Record<string, unknown> = {}
        const view = createStoreView(raw, new WeakSet())
        raw.x = 1
        expect(view.x).toBe(1)
        expect(Object.keys(view)).toEqual(['x'])
    })
    it('지운 속성은 없는 것으로 보이고 원래 객체는 그대로다', () => {
        const raw: Record<string, unknown> = { a: 1, b: 2 }
        const view = createStoreView(raw, new WeakSet())
        delete view.a
        expect(view.a).toBeUndefined()
        expect('a' in view).toBe(false)
        expect(Object.keys(view)).toEqual(['b'])
        expect(raw).toEqual({ a: 1, b: 2 })
    })
    it('안쪽 객체도 보기 객체로 감싸 읽는다', () => {
        const views = new WeakSet<object>()
        const raw = { inner: { v: 1 } }
        const view = createStoreView(raw, views)
        const inner = view.inner
        // proxy 객체를 expect 에 직접 넘기면 vitest 가 속성을 읽어 담아 두므로, 참거짓만 넘긴다.
        expect(inner === raw.inner).toBe(false)
        expect(isStoreView(inner)).toBe(true)
        expect(views.has(inner)).toBe(true)
        // 같은 속성을 다시 읽으면 담아 둔 같은 보기 객체
        expect(view.inner === inner).toBe(true)
        raw.inner.v = 2
        expect(inner.v).toBe(2)
    })
    it('이미 보기 객체인 것과 평범한 객체·배열이 아닌 것은 감싸지 않는다', () => {
        const views = new WeakSet<object>()
        const view = createStoreView({ a: 1 }, views)
        expect(createStoreView(view, views)).toBe(view)
        const date = new Date(0)
        expect(createStoreView(date, views)).toBe(date)
        expect(createStoreView('x', views)).toBe('x')
        expect(createStoreView(null, views)).toBeNull()
    })
    it('배열: length 와 push, 새 칸 쓰기는 원래 배열에 가지 않는다', () => {
        const raw = [1, 2]
        const view = createStoreView(raw, new WeakSet())
        expect(Array.isArray(view)).toBe(true)
        expect(view.length).toBe(2)
        view.push(3)
        expect(view.length).toBe(3)
        expect([...view]).toEqual([1, 2, 3])
        expect(raw).toEqual([1, 2])
        view[5] = 9
        expect(view.length).toBe(6)
    })
    it('배열: length 를 줄이면 줄어든 칸이 지워진다', () => {
        const raw = [1, 2, 3]
        const view = createStoreView(raw, new WeakSet())
        view.length = 1
        expect(view.length).toBe(1)
        expect(view[1]).toBeUndefined()
        expect(raw).toEqual([1, 2, 3])
    })
    it('JSON 으로 내보내면 보이는 내용이다', () => {
        const raw = { a: 1, list: [{ x: 1 }], gone: 1 }
        const view = createStoreView(raw, new WeakSet())
        view.a = 2
        view.list[0].x = 3
        delete (view as Record<string, unknown>).gone
        expect(JSON.parse(JSON.stringify(view))).toEqual({ a: 2, list: [{ x: 3 }] })
    })
})

describe('storeAssign, settleStoreViews', () => {
    it('원래 DB 의 객체에 넣은 보기 객체는 settle 에서 같은 내용의 평범한 복사본이 된다', () => {
        const store = createStoreViews()
        const container: Record<string, unknown> = {}
        const value = { a: 1, list: [{ n: 1 }] }
        storeAssign(store, container, 'k', value)
        expect(isStoreView(container.k)).toBe(true)
        // 읽기 전에 값을 바꾸면 보인다
        value.a = 2
        ;(container.k as typeof value).list[0].n = 7
        settleStoreViews(store)
        expect(isStoreView(container.k)).toBe(false)
        expect(container.k).toEqual({ a: 2, list: [{ n: 7 }] })
        expect(container.k).not.toBe(value)
    })
    it('보기 객체 안에 넣을 때는 보기 객체의 쓰기가 감싼다', () => {
        const store = createStoreViews()
        const holder = createStoreView<Record<string, unknown>>({}, store.views)
        const value = { a: 1 }
        storeAssign(store, holder, 'k', value)
        expect(isStoreView(holder.k)).toBe(true)
        expect(store.slots.length).toBe(0)
    })
    it('store 가 없으면 복사해 넣는다', () => {
        const container: Record<string, unknown> = {}
        const value = { a: 1 }
        storeAssign(undefined, container, 'k', value)
        expect(container.k).toEqual(value)
        expect(container.k).not.toBe(value)
        expect(isStoreView(container.k)).toBe(false)
    })
    it('setCurrentCharacter 에 store 를 주면 보기 객체를 넣는다', () => {
        const { ctx } = makeTestTriggerContext()
        const store = createStoreViews()
        const other = makeCharacter({ name: 'other' })
        setCurrentCharacter(ctx, other, store)
        expect(isStoreView(ctx.db.characters[0])).toBe(true)
        expect(ctx.db.characters[0].name).toBe('other')
        settleStoreViews(store)
        expect(isStoreView(ctx.db.characters[0])).toBe(false)
        expect(ctx.db.characters[0].name).toBe('other')
    })
})
