import { describe, expect, it } from 'vitest'
import type { NanoGPTModelProviders } from '../../../../engine/llm/catalog/remote/nanogpt'
import { NANOGPT_PROVIDER_PICKER_ACTION, nanoGPTProviderPickerLocalState } from './NanoGPTProviderPickerActions'
import { setupModelActions } from './model.testkit'

const data = (name: string): NanoGPTModelProviders => ({ canonicalId: name, displayName: name, supportsProviderSelection: true, defaultPrice: { inputPer1kTokens: 0, outputPer1kTokens: 0 }, providers: [] })

function deferred<T>() {
    let resolve!: (v: T) => void
    const promise = new Promise<T>((r) => { resolve = r })
    return { promise, resolve }
}

describe('NanoGPTProviderPicker 동작', () => {
    it('load: 받는 중 → 받음. 받을 때 apiKey 와 modelId 를 그대로 넘긴다', async () => {
        const d = deferred<NanoGPTModelProviders | null>()
        const calls: string[][] = []
        const s = setupModelActions({ remote: { nanoGPT: { getNanoGPTBalance: async () => null, getNanoGPTSubscription: async () => null, getNanoGPTModelProviders: (k, m) => { calls.push([k, m]); return d.promise } } } })
        const result = s.registry.start(s.session, NANOGPT_PROVIDER_PICKER_ACTION.load, { instance: 'a', apiKey: 'k', modelId: 'm/x' }, null)
        expect(result).toMatchObject({ status: 'started', touchesDatabase: false })
        const state = nanoGPTProviderPickerLocalState(s.session.local, 'a').providers
        expect(state.get()).toMatchObject({ status: 'loading', apiKey: 'k', modelId: 'm/x', data: null })
        d.resolve(data('x'))
        if (result.status === 'started') await result.done
        expect(state.get()).toMatchObject({ status: 'done', apiKey: 'k', modelId: 'm/x', data: data('x') })
        expect(calls).toEqual([['k', 'm/x']])
    })

    it('load: apiKey 나 modelId 가 비면 묻지 않고 null 이다(원본 15-17행)', async () => {
        let calls = 0
        const s = setupModelActions({ remote: { nanoGPT: { getNanoGPTBalance: async () => null, getNanoGPTSubscription: async () => null, getNanoGPTModelProviders: async () => { calls++; return data('x') } } } })
        for (const [apiKey, modelId] of [['', 'm'], ['k', ''], ['', '']]) {
            await s.run(NANOGPT_PROVIDER_PICKER_ACTION.load, { instance: 'a', apiKey, modelId })
            expect(nanoGPTProviderPickerLocalState(s.session.local, 'a').providers.get()).toMatchObject({ status: 'done', data: null })
        }
        expect(calls).toBe(0)
    })

    it('load: 받지 못하면(null) 받음 + null 이다', async () => {
        const s = setupModelActions()
        await s.run(NANOGPT_PROVIDER_PICKER_ACTION.load, { instance: 'a', apiKey: 'k', modelId: 'm' })
        expect(nanoGPTProviderPickerLocalState(s.session.local, 'a').providers.get()).toMatchObject({ status: 'done', data: null })
    })

    it('load: 늦게 끝난 옛 받기는 새 받기의 결과를 덮지 않는다', async () => {
        const first = deferred<NanoGPTModelProviders | null>()
        const second = deferred<NanoGPTModelProviders | null>()
        const queue = [first, second]
        const s = setupModelActions({ remote: { nanoGPT: { getNanoGPTBalance: async () => null, getNanoGPTSubscription: async () => null, getNanoGPTModelProviders: () => queue.shift()!.promise } } })
        const a = s.registry.start(s.session, NANOGPT_PROVIDER_PICKER_ACTION.load, { instance: 'a', apiKey: 'k', modelId: 'old' }, null)
        const b = s.registry.start(s.session, NANOGPT_PROVIDER_PICKER_ACTION.load, { instance: 'a', apiKey: 'k', modelId: 'new' }, null)
        second.resolve(data('new'))
        if (b.status === 'started') await b.done
        first.resolve(data('old'))
        if (a.status === 'started') await a.done
        expect(nanoGPTProviderPickerLocalState(s.session.local, 'a').providers.get()).toMatchObject({ status: 'done', modelId: 'new', data: data('new') })
    })

    it('pick: bind 에 고른 공급자를 준다(Auto 는 빈 글)', async () => {
        const s = setupModelActions()
        const result = await s.run(NANOGPT_PROVIDER_PICKER_ACTION.pick, { bind: s.ref('bind'), provider: 'alpha' })
        expect(result).toMatchObject({ status: 'started', touchesDatabase: true })
        await s.run(NANOGPT_PROVIDER_PICKER_ACTION.pick, { bind: s.ref('bind'), provider: '' })
        expect(s.events).toEqual([{ name: 'bind', input: 'alpha' }, { name: 'bind', input: '' }])
    })

    it('모양이 틀린 인자는 거절한다', () => {
        const s = setupModelActions()
        expect(s.registry.start(s.session, NANOGPT_PROVIDER_PICKER_ACTION.load, { instance: 'a', apiKey: 'k' }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(s.registry.start(s.session, NANOGPT_PROVIDER_PICKER_ACTION.pick, { bind: null }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
    })
})
