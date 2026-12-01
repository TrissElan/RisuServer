import { describe, expect, it } from 'vitest'
import type { NanoGPTBalance, NanoGPTSubscriptionUsage } from '../../../../engine/llm/catalog/remote/nanogpt'
import { NANOGPT_DASHBOARD_ACTION, nanoGPTDashboardLocalState } from './NanoGPTDashboardActions'
import { setupModelActions } from './model.testkit'

const balance: NanoGPTBalance = { usd_balance: '1.5', nano_balance: '0', nanoDepositAddress: 'x' }
const sub = (state: NanoGPTSubscriptionUsage['state']): NanoGPTSubscriptionUsage => ({
    active: state !== 'inactive', state, graceUntil: null, cancelAtPeriodEnd: false,
    limits: { weeklyInputTokens: null, dailyInputTokens: null, dailyImages: null },
    weeklyInputTokens: null, dailyInputTokens: null, dailyImages: null, period: { currentPeriodEnd: '2026-12-01T00:00:00Z' },
})

function deferred<T>() {
    let resolve!: (v: T) => void
    const promise = new Promise<T>((r) => { resolve = r })
    return { promise, resolve }
}

describe('NanoGPTDashboard 동작(load)', () => {
    it('받는 중 → 받음. 잔액·구독을 받고 구독 상태를 DB 에 적고 바뀜을 알린다', async () => {
        const d = deferred<NanoGPTBalance | null>()
        const s = setupModelActions({ remote: { nanoGPT: { getNanoGPTBalance: () => d.promise, getNanoGPTSubscription: async () => sub('active'), getNanoGPTModelProviders: async () => null } } })
        const result = s.registry.start(s.session, NANOGPT_DASHBOARD_ACTION.load, { instance: 'a', apiKey: 'k' }, null)
        expect(result).toMatchObject({ status: 'started', touchesDatabase: true })
        const state = nanoGPTDashboardLocalState(s.session.local, 'a').dashboard
        expect(state.get()).toMatchObject({ status: 'loading', apiKey: 'k' })
        d.resolve(balance)
        if (result.status === 'started') await result.done
        expect(state.get()).toMatchObject({ status: 'done', apiKey: 'k', balance, subscription: sub('active') })
        expect((s.db as unknown as { nanogptSubscriptionState: string }).nanogptSubscriptionState).toBe('active')
        expect(s.changed).toContain('DBState.nanogptSubscriptionState')
    })

    it('구독을 받지 못하면 DB 에는 빈 글을 적는다(원본 29행: subscription?.state ?? "")', async () => {
        const s = setupModelActions({
            db: { nanogptSubscriptionState: 'grace' } as never,
            remote: { nanoGPT: { getNanoGPTBalance: async () => balance, getNanoGPTSubscription: async () => null, getNanoGPTModelProviders: async () => null } },
        })
        await s.run(NANOGPT_DASHBOARD_ACTION.load, { instance: 'a', apiKey: 'k' })
        expect((s.db as unknown as { nanogptSubscriptionState: string }).nanogptSubscriptionState).toBe('')
        expect(nanoGPTDashboardLocalState(s.session.local, 'a').dashboard.get()).toMatchObject({ status: 'done', balance, subscription: null })
    })

    it('DB 값이 그대로면 바뀜을 알리지 않는다', async () => {
        const s = setupModelActions({ remote: { nanoGPT: { getNanoGPTBalance: async () => balance, getNanoGPTSubscription: async () => null, getNanoGPTModelProviders: async () => null } } })
        await s.run(NANOGPT_DASHBOARD_ACTION.load, { instance: 'a', apiKey: 'k' })
        expect(s.changed).not.toContain('DBState.nanogptSubscriptionState')
    })

    it('apiKey 가 비면 묻지 않고 빈 결과로 끝낸다(원본 19행)', async () => {
        let calls = 0
        const s = setupModelActions({ remote: { nanoGPT: { getNanoGPTBalance: async () => { calls++; return balance }, getNanoGPTSubscription: async () => { calls++; return null }, getNanoGPTModelProviders: async () => null } } })
        await s.run(NANOGPT_DASHBOARD_ACTION.load, { instance: 'a', apiKey: '' })
        expect(calls).toBe(0)
        expect(nanoGPTDashboardLocalState(s.session.local, 'a').dashboard.get()).toMatchObject({ status: 'done', apiKey: '', balance: null, subscription: null })
    })

    it('받기가 예외로 끝나면 failed 이다(원본의 {:catch})', async () => {
        const s = setupModelActions({ remote: { nanoGPT: { getNanoGPTBalance: async () => { throw new Error('boom') }, getNanoGPTSubscription: async () => null, getNanoGPTModelProviders: async () => null } } })
        await s.run(NANOGPT_DASHBOARD_ACTION.load, { instance: 'a', apiKey: 'k' })
        expect(nanoGPTDashboardLocalState(s.session.local, 'a').dashboard.get()).toMatchObject({ status: 'failed', apiKey: 'k' })
    })

    it('늦게 끝난 옛 받기는 새 받기의 결과를 덮지 않는다(구독 상태 DB 쓰기는 원본처럼 한다)', async () => {
        const first = deferred<NanoGPTSubscriptionUsage | null>()
        const second = deferred<NanoGPTSubscriptionUsage | null>()
        const queue = [first, second]
        const s = setupModelActions({ remote: { nanoGPT: { getNanoGPTBalance: async () => balance, getNanoGPTSubscription: () => queue.shift()!.promise, getNanoGPTModelProviders: async () => null } } })
        const a = s.registry.start(s.session, NANOGPT_DASHBOARD_ACTION.load, { instance: 'a', apiKey: 'old' }, null)
        const b = s.registry.start(s.session, NANOGPT_DASHBOARD_ACTION.load, { instance: 'a', apiKey: 'new' }, null)
        second.resolve(sub('active'))
        if (b.status === 'started') await b.done
        first.resolve(sub('grace'))
        if (a.status === 'started') await a.done
        const state = nanoGPTDashboardLocalState(s.session.local, 'a').dashboard.get()
        expect(state).toMatchObject({ status: 'done', apiKey: 'new', subscription: sub('active') })
        expect((s.db as unknown as { nanogptSubscriptionState: string }).nanogptSubscriptionState).toBe('grace')
    })

    it('instance 마다 따로 둔다. 모양이 틀린 인자는 거절한다', async () => {
        const s = setupModelActions()
        await s.run(NANOGPT_DASHBOARD_ACTION.load, { instance: 'a', apiKey: 'k' })
        expect(nanoGPTDashboardLocalState(s.session.local, 'b').dashboard.get()).toBeNull()
        expect(s.registry.start(s.session, NANOGPT_DASHBOARD_ACTION.load, { instance: 'a' }, null)).toEqual({ status: 'rejected', reason: 'invalid_args' })
        expect(s.registry.start(s.session, NANOGPT_DASHBOARD_ACTION.load, { instance: 'a', apiKey: 'k' }, 'x')).toEqual({ status: 'rejected', reason: 'invalid_input' })
    })
})
