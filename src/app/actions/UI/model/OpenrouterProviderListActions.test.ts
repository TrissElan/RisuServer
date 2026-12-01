import { describe, expect, it } from 'vitest'
import { OPENROUTER_PROVIDER_LIST_ACTION, openrouterProviderListLocalState } from './OpenrouterProviderListActions'
import { setupModelActions } from './model.testkit'

describe('OpenrouterProviderList 동작', () => {
    it('open, close: 창을 열고 닫는다. 칸에 친 글(custom)은 닫아도 남는다', async () => {
        const s = setupModelActions()
        const state = openrouterProviderListLocalState(s.session.local, 'a')
        const result = await s.run(OPENROUTER_PROVIDER_LIST_ACTION.open, { instance: 'a' })
        expect(result).toMatchObject({ status: 'started', touchesDatabase: false })
        expect(state.openOptions.get()).toBe(true)
        await s.run(OPENROUTER_PROVIDER_LIST_ACTION.setCustom, { instance: 'a' }, 'my-prov')
        await s.run(OPENROUTER_PROVIDER_LIST_ACTION.close, { instance: 'a' })
        expect(state.openOptions.get()).toBe(false)
        expect(state.custom.get()).toBe('my-prov')
        expect(openrouterProviderListLocalState(s.session.local, 'b').openOptions.get()).toBe(false)
    })

    it('pick: bind 로 값을 넣고, 창을 닫고, onChange 를 이 차례로 부른다', async () => {
        const s = setupModelActions()
        await s.run(OPENROUTER_PROVIDER_LIST_ACTION.open, { instance: 'a' })
        const seen: boolean[] = []
        s.registry.register({ name: 'test/Parent.svelte#seeOpen', run: () => { seen.push(openrouterProviderListLocalState(s.session.local, 'a').openOptions.get()) } })
        const result = await s.run(OPENROUTER_PROVIDER_LIST_ACTION.pick, { instance: 'a', slug: 'openai', bind: s.ref('bind'), onChange: s.ref('onChange') })
        expect(result).toMatchObject({ status: 'started', touchesDatabase: true })
        expect(s.events).toEqual([{ name: 'bind', input: 'openai' }, { name: 'onChange', input: 'openai' }])
        expect(openrouterProviderListLocalState(s.session.local, 'a').openOptions.get()).toBe(false)
        await s.run(OPENROUTER_PROVIDER_LIST_ACTION.open, { instance: 'a' })
        await s.run(OPENROUTER_PROVIDER_LIST_ACTION.pick, { instance: 'a', slug: 'x', bind: s.ref('seeOpen'), onChange: s.ref('seeOpen') })
        expect(seen).toEqual([true, false])
    })

    it('changeCustom: 칸의 글을 custom 에 적고 그 글로 고른다(빈 글도)', async () => {
        const s = setupModelActions()
        await s.run(OPENROUTER_PROVIDER_LIST_ACTION.open, { instance: 'a' })
        await s.run(OPENROUTER_PROVIDER_LIST_ACTION.changeCustom, { instance: 'a', bind: s.ref('bind'), onChange: s.ref('onChange') }, 'mine')
        expect(s.events).toEqual([{ name: 'bind', input: 'mine' }, { name: 'onChange', input: 'mine' }])
        const state = openrouterProviderListLocalState(s.session.local, 'a')
        expect(state.custom.get()).toBe('mine')
        expect(state.openOptions.get()).toBe(false)
        await s.run(OPENROUTER_PROVIDER_LIST_ACTION.changeCustom, { instance: 'a', bind: s.ref('bind') }, '')
        expect(s.events[s.events.length - 1]).toEqual({ name: 'bind', input: '' })
    })

    it('innerClick: onclick 을 입력 없이 부른다', async () => {
        const s = setupModelActions()
        await s.run(OPENROUTER_PROVIDER_LIST_ACTION.innerClick, { onclick: s.ref('onclick') })
        expect(s.events).toEqual([{ name: 'onclick', input: null }])
    })

    it('모양이 틀린 인자와 입력은 거절한다', () => {
        const s = setupModelActions()
        expect(s.registry.start(s.session, OPENROUTER_PROVIDER_LIST_ACTION.pick, { instance: 'a' }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(s.registry.start(s.session, OPENROUTER_PROVIDER_LIST_ACTION.pick, null, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(s.registry.start(s.session, OPENROUTER_PROVIDER_LIST_ACTION.setCustom, { instance: 'a' }, 5)).toEqual({ status: 'rejected', reason: 'invalid_input' })
        expect(s.registry.start(s.session, OPENROUTER_PROVIDER_LIST_ACTION.changeCustom, { instance: 'a' }, null)).toEqual({ status: 'rejected', reason: 'invalid_input' })
        expect(s.registry.start(s.session, OPENROUTER_PROVIDER_LIST_ACTION.open, { instance: 'a' }, 'x')).toEqual({ status: 'rejected', reason: 'invalid_input' })
    })
})
