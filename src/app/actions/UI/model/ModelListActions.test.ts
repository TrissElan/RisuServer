import { describe, expect, it } from 'vitest'
import { MODEL_LIST_ACTION, modelListHordeState, modelListLocalState } from './ModelListActions'
import { setupModelActions } from './model.testkit'

function deferred<T>() {
    let resolve!: (v: T) => void
    const promise = new Promise<T>((r) => { resolve = r })
    return { promise, resolve }
}

const horde = [{ performance: 1.5, queued: 0, jobs: 0, eta: 1, type: 'text' as const, name: 'm1', count: 1 }]

describe('ModelList 동작', () => {
    it('open: 창만 열고 Horde 목록은 받지 않는다(원본은 Horde 칸을 펼칠 때 받는다)', async () => {
        let calls = 0
        const s = setupModelActions({ remote: { horde: { getHordeModels: async () => { calls++; return horde } } } })
        const result = s.registry.start(s.session, MODEL_LIST_ACTION.open, { instance: 'a' }, null)
        expect(result).toMatchObject({ status: 'started', touchesDatabase: false })
        if (result.status === 'started') await result.done
        expect(modelListLocalState(s.session.local, 'a').openOptions.get()).toBe(true)
        expect(modelListHordeState(s.session.local, 'a').get()).toEqual({ status: 'idle', models: [] })
        expect(calls).toBe(0)
    })

    it('loadHorde: Horde 목록을 받는다(받는 중 → 받음)', async () => {
        const d = deferred<typeof horde>()
        const s = setupModelActions({ remote: { horde: { getHordeModels: () => d.promise } } })
        await s.run(MODEL_LIST_ACTION.open, { instance: 'a' })
        const result = s.registry.start(s.session, MODEL_LIST_ACTION.loadHorde, { instance: 'a' }, null)
        expect(result).toMatchObject({ status: 'started', touchesDatabase: false })
        expect(modelListHordeState(s.session.local, 'a').get()).toEqual({ status: 'loading', models: [] })
        d.resolve(horde)
        if (result.status === 'started') await result.done
        expect(modelListHordeState(s.session.local, 'a').get()).toEqual({ status: 'done', models: horde })
    })

    it('loadHorde: 받는 사이에 창이 닫히면 받은 목록을 상태에 넣지 않는다', async () => {
        const d = deferred<typeof horde>()
        const s = setupModelActions({ remote: { horde: { getHordeModels: () => d.promise } } })
        await s.run(MODEL_LIST_ACTION.open, { instance: 'a' })
        const result = s.registry.start(s.session, MODEL_LIST_ACTION.loadHorde, { instance: 'a' }, null)
        await s.run(MODEL_LIST_ACTION.close, { instance: 'a' })
        d.resolve(horde)
        if (result.status === 'started') await result.done
        expect(modelListHordeState(s.session.local, 'a').get().status).toBe('loading')
    })

    it('loadHorde: 인자가 틀리면 거절한다', () => {
        const s = setupModelActions()
        expect(s.registry.start(s.session, MODEL_LIST_ACTION.loadHorde, null, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(s.registry.start(s.session, MODEL_LIST_ACTION.loadHorde, { instance: 'a' }, 'x')).toEqual({ status: 'rejected', reason: 'invalid_input' })
    })

    it('close: 창을 닫는다. 다른 instance 는 그대로이다', async () => {
        const s = setupModelActions()
        await s.run(MODEL_LIST_ACTION.open, { instance: 'a' })
        await s.run(MODEL_LIST_ACTION.open, { instance: 'b' })
        await s.run(MODEL_LIST_ACTION.close, { instance: 'a' })
        expect(modelListLocalState(s.session.local, 'a').openOptions.get()).toBe(false)
        expect(modelListLocalState(s.session.local, 'b').openOptions.get()).toBe(true)
    })

    it('pick: bind 로 값을 넣고, 창을 닫고, onChange 를 이 차례로 부른다(둘 다 고른 id 를 입력으로 받는다)', async () => {
        const s = setupModelActions()
        await s.run(MODEL_LIST_ACTION.open, { instance: 'a' })
        const seen: boolean[] = []
        s.registry.register({ name: 'test/Parent.svelte#seeOpen', run: () => { seen.push(modelListLocalState(s.session.local, 'a').openOptions.get()) } })
        const result = await s.run(MODEL_LIST_ACTION.pick, { instance: 'a', id: 'gpt-x', bind: s.ref('bind'), onChange: s.ref('onChange') })
        expect(result).toMatchObject({ status: 'started', touchesDatabase: true })
        expect(s.events).toEqual([{ name: 'bind', input: 'gpt-x' }, { name: 'onChange', input: 'gpt-x' }])
        expect(modelListLocalState(s.session.local, 'a').openOptions.get()).toBe(false)
        // 순서: bind 가 불릴 때는 아직 열려 있고, onChange 가 불릴 때는 닫혀 있다
        await s.run(MODEL_LIST_ACTION.open, { instance: 'a' })
        await s.run(MODEL_LIST_ACTION.pick, { instance: 'a', id: 'y', bind: s.ref('seeOpen'), onChange: s.ref('seeOpen') })
        expect(seen).toEqual([true, false])
    })

    it('pick: bind 도 onChange 도 없으면 창만 닫는다(빈 글 id 도 된다)', async () => {
        const s = setupModelActions()
        await s.run(MODEL_LIST_ACTION.open, { instance: 'a' })
        await s.run(MODEL_LIST_ACTION.pick, { instance: 'a', id: '' })
        expect(s.events).toEqual([])
        expect(modelListLocalState(s.session.local, 'a').openOptions.get()).toBe(false)
        await s.run(MODEL_LIST_ACTION.pick, { instance: 'a', id: '', bind: s.ref('bind') })
        expect(s.events).toEqual([{ name: 'bind', input: '' }])
    })

    it('innerClick: onclick 을 입력 없이 부른다', async () => {
        const s = setupModelActions()
        await s.run(MODEL_LIST_ACTION.innerClick, { onclick: s.ref('onclick') })
        expect(s.events).toEqual([{ name: 'onclick', input: null }])
        await s.run(MODEL_LIST_ACTION.innerClick, { onclick: null })
        expect(s.events).toHaveLength(1)
    })

    it('setShowUnrec: 체크 여부를 적는다', async () => {
        const s = setupModelActions()
        await s.run(MODEL_LIST_ACTION.setShowUnrec, { instance: 'a' }, true)
        expect(modelListLocalState(s.session.local, 'a').showUnrec.get()).toBe(true)
        expect(modelListLocalState(s.session.local, 'b').showUnrec.get()).toBe(false)
        await s.run(MODEL_LIST_ACTION.setShowUnrec, { instance: 'a' }, false)
        expect(modelListLocalState(s.session.local, 'a').showUnrec.get()).toBe(false)
    })

    it('모양이 틀린 인자와 입력은 거절한다', async () => {
        const s = setupModelActions()
        expect(s.registry.start(s.session, MODEL_LIST_ACTION.open, null, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(s.registry.start(s.session, MODEL_LIST_ACTION.open, { instance: 1 }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(s.registry.start(s.session, MODEL_LIST_ACTION.open, { instance: 'a' }, 'x')).toEqual({ status: 'rejected', reason: 'invalid_input' })
        expect(s.registry.start(s.session, MODEL_LIST_ACTION.pick, { instance: 'a', id: 3 }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(s.registry.start(s.session, MODEL_LIST_ACTION.pick, { instance: 'a', id: 'x', bind: { name: 3 } }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(s.registry.start(s.session, MODEL_LIST_ACTION.setShowUnrec, { instance: 'a' }, 'true')).toEqual({ status: 'rejected', reason: 'invalid_input' })
        expect(s.registry.start(s.session, MODEL_LIST_ACTION.innerClick, { onclick: 'x' }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
    })

    it('부모 동작이 없는 이름이면 서버 기록에 남기고 끝낸다', async () => {
        const s = setupModelActions()
        await s.run(MODEL_LIST_ACTION.pick, { instance: 'a', id: 'x', bind: { name: 'test/Nope.svelte#none' } })
        expect(s.logger.errors.length).toBeGreaterThan(0)
    })
})
