import { describe, expect, it } from 'vitest'
import { MODEL_GRID_ACTION, modelGridLocalState } from './ModelGridActions'
import { setupModelActions } from './model.testkit'

describe('ModelGrid 동작', () => {
    it('처음 값: 검색어 없음, 가격순, 오름차순(원본 18-20행)', () => {
        const s = setupModelActions()
        const state = modelGridLocalState(s.session.local, 'a')
        expect([state.searchQuery.get(), state.sortField.get(), state.sortDir.get()]).toEqual(['', 'price', 'asc'])
    })

    it('setSortField, setSortDir: 그 instance 의 값만 바꾼다', async () => {
        const s = setupModelActions()
        await s.run(MODEL_GRID_ACTION.setSortField, { instance: 'a', key: 'provider' })
        await s.run(MODEL_GRID_ACTION.setSortDir, { instance: 'a', key: 'desc' })
        expect(modelGridLocalState(s.session.local, 'a').sortField.get()).toBe('provider')
        expect(modelGridLocalState(s.session.local, 'a').sortDir.get()).toBe('desc')
        expect(modelGridLocalState(s.session.local, 'b').sortField.get()).toBe('price')
        const result = s.registry.start(s.session, MODEL_GRID_ACTION.setSortField, { instance: 'a', key: 'name' }, null)
        expect(result).toMatchObject({ status: 'started', touchesDatabase: false })
    })

    it('setSortField, setSortDir: 모르는 값은 거절한다', () => {
        const s = setupModelActions()
        expect(s.registry.start(s.session, MODEL_GRID_ACTION.setSortField, { instance: 'a', key: 'asc' }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(s.registry.start(s.session, MODEL_GRID_ACTION.setSortDir, { instance: 'a', key: 'price' }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(s.registry.start(s.session, MODEL_GRID_ACTION.setSortDir, { instance: 'a' }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
    })

    it('setSearch: 입력한 글 그대로 적는다(앞뒤 공백도)', async () => {
        const s = setupModelActions()
        await s.run(MODEL_GRID_ACTION.setSearch, { instance: 'a' }, '  Gpt 4  ')
        expect(modelGridLocalState(s.session.local, 'a').searchQuery.get()).toBe('  Gpt 4  ')
        expect(s.registry.start(s.session, MODEL_GRID_ACTION.setSearch, { instance: 'a' }, 3)).toEqual({ status: 'rejected', reason: 'invalid_input' })
    })

    it('pickPinned: bind 에 id 를 준다(onselect 는 없다)', async () => {
        const s = setupModelActions()
        const result = await s.run(MODEL_GRID_ACTION.pickPinned, { bind: s.ref('bind'), id: 'risu/free' })
        expect(result).toMatchObject({ status: 'started', touchesDatabase: true })
        expect(s.events).toEqual([{ name: 'bind', input: 'risu/free' }])
    })

    it('pickItem: bind 에 id 를 주고 이어서 onselect 에 { id, displayName } 을 준다', async () => {
        const s = setupModelActions()
        await s.run(MODEL_GRID_ACTION.pickItem, { bind: s.ref('bind'), onselect: s.ref('onselect'), id: 'a/b', displayName: 'B <x>' })
        expect(s.events).toEqual([{ name: 'bind', input: 'a/b' }, { name: 'onselect', input: { id: 'a/b', displayName: 'B <x>' } }])
    })

    it('pickItem: onselect 가 없으면 bind 만 부른다', async () => {
        const s = setupModelActions()
        await s.run(MODEL_GRID_ACTION.pickItem, { bind: s.ref('bind'), id: 'a/b', displayName: 'B' })
        expect(s.events).toEqual([{ name: 'bind', input: 'a/b' }])
        expect(s.registry.start(s.session, MODEL_GRID_ACTION.pickItem, { id: 'a' }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
    })
})
