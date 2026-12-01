import { describe, expect, it } from 'vitest'
import { NANOGPT_DASHBOARD, nanoGPTDashboardLocalState } from '../../app/actions/UI/model/NanoGPTDashboardActions'
import type { NanoGPTDashboardState } from '../../app/actions/UI/model/NanoGPTDashboardActions'
import type { NanoGPTSubscriptionUsage } from '../../engine/llm/catalog/remote/nanogpt'
import { createTestView } from '../core/view.testkit'
import { NanoGPTDashboard } from './NanoGPTDashboard'

// 기대 HTML 은 원본 reference/src/lib/UI/NanoGPTDashboard.svelte 를 읽어 구했다. 원본 mount 와의 견주기는 parity/viewUiModelNano.test.ts.
const body = (h: string) => h.replace(/<!--\/?r:[^>]*-->/g, '')

const bucket = (used: number, remaining: number, percentUsed: number, resetAt = 0) => ({ used, remaining, percentUsed, resetAt })
const sub = (over: Partial<NanoGPTSubscriptionUsage> = {}): NanoGPTSubscriptionUsage => ({
    active: true, state: 'active', graceUntil: null, cancelAtPeriodEnd: false,
    limits: { weeklyInputTokens: null, dailyInputTokens: null, dailyImages: null },
    weeklyInputTokens: null, dailyInputTokens: null, dailyImages: null, period: { currentPeriodEnd: '2026-12-24T09:08:07.000Z' },
    ...over,
})

function setup(client = { screenWidth: 1280, screenHeight: 800, language: 'en-US', timeZone: 'UTC' }) {
    const t = createTestView({ client })
    const set = (state: Partial<NanoGPTDashboardState> | null) => nanoGPTDashboardLocalState(t.session.local, 'd').dashboard.set(state === null ? null : { status: 'done', apiKey: 'k', token: 1, balance: null, subscription: null, ...state })
    const render = async (apiKey = 'k') => body((await NanoGPTDashboard({ apiKey, instance: 'd' }, t.ctx)).html)
    return { t, set, render }
}

const balance = { usd_balance: '12.34567', nano_balance: '0', nanoDepositAddress: 'x' }

describe('NanoGPTDashboard', () => {
    it('apiKey 가 없으면 아무것도 그리지 않는다', async () => {
        const { set, render } = setup()
        set({ balance })
        expect(await render('')).toBe('')
    })

    it('받은 상태가 없거나 받는 중이거나 다른 apiKey 로 받은 것이면 받는 중 모습', async () => {
        const { set, render } = setup()
        const loading = '<div class="mt-3 mb-2 flex items-center gap-2 text-sm text-textcolor"><span class="animate-pulse">●</span><span>Loading account info…</span></div>'
        expect(await render()).toBe(loading)
        set({ status: 'loading' })
        expect(await render()).toBe(loading)
        set({ status: 'done', apiKey: 'other', balance })
        expect(await render()).toBe(loading)
    })

    it('받기가 예외로 끝나면 불러오지 못했다는 글', async () => {
        const { set, render } = setup()
        set({ status: 'failed' })
        expect(await render()).toBe('<p class="mt-2 text-xs text-textcolor">Could not load account info.</p>')
    })

    it('둘 다 받지 못했으면(null, null) 아무것도 그리지 않는다', async () => {
        const { set, render } = setup()
        set({})
        expect(await render()).toBe('')
    })

    it('잔액: 소수 넷째 자리까지, 숫자가 아니면 –', async () => {
        const { set, render } = setup()
        set({ balance })
        expect(await render()).toBe('<div class="mt-3 mb-2 flex flex-col gap-3 rounded-lg border border-darkborderc bg-bgcolor p-3 text-sm"><div class="flex items-center gap-1.5"><span class="text-textcolor">Credit Balance:</span><span class="font-semibold text-textcolor">$12.3457</span></div></div>')
        set({ balance: { ...balance, usd_balance: 'abc' } })
        expect(await render()).toContain('<span class="font-semibold text-textcolor">–</span>')
    })

    it('잔액과 구독이 둘 다 있으면 사이에 구분선', async () => {
        const { set, render } = setup()
        set({ balance, subscription: sub() })
        expect(await render()).toContain('</div><hr class="border-darkborderc"><div class="flex items-center gap-2">')
        set({ subscription: sub(), balance: null })
        expect(await render()).not.toContain('<hr')
    })

    it('구독 상태 표시: 이름은 대문자, 색은 active 초록, grace 노랑, 나머지 회색. grace 에는 기한', async () => {
        const { set, render } = setup()
        const badge = (cls: string, text: string) => `<span class="inline-flex items-center justify-center rounded-full px-2.5 pb-[2px] pt-[4px] text-sm font-bold leading-none text-white ${cls}">${text}</span>`
        set({ subscription: sub() })
        expect(await render()).toContain(badge('bg-green-600', 'ACTIVE'))
        set({ subscription: sub({ state: 'grace', graceUntil: '2026-12-01T10:00:00.000Z' }) })
        const grace = await render()
        expect(grace).toContain(badge('bg-yellow-600', 'GRACE'))
        expect(grace).toContain('<span class="text-xs text-textcolor">until Dec 1, 2026, 10:00:00 AM</span>')
        set({ subscription: sub({ state: 'grace', graceUntil: null }) })
        expect(await render()).not.toContain('until')
        set({ subscription: sub({ state: 'inactive', active: false }) })
        const inactive = await render()
        expect(inactive).toContain(badge('bg-zinc-600', 'INACTIVE'))
        expect(inactive).toContain('<p class="text-xs text-textcolor">No active subscription.</p>')
        expect(inactive).not.toContain('Renews:')
    })

    it('비활성이면 취소 안내·사용량·갱신일을 그리지 않는다', async () => {
        const { set, render } = setup()
        set({ subscription: sub({ state: 'inactive', cancelAtPeriodEnd: true, weeklyInputTokens: bucket(1, 1, 0.5), dailyImages: bucket(1, 1, 0.5) }) })
        const got = await render()
        expect(got).not.toContain('Cancels at period end')
        expect(got).not.toContain('Weekly')
        expect(got).not.toContain('Daily')
    })

    it('기간 끝에 취소 안내와 갱신일(기간 정보가 없으면 –, 갱신일 줄 없음)', async () => {
        const { set, render } = setup()
        set({ subscription: sub({ cancelAtPeriodEnd: true }) })
        const got = await render()
        expect(got).toContain('<p class="text-xs text-yellow-400">Cancels at period end (Dec 24, 2026, 9:08:07 AM)</p>')
        expect(got).toContain('<p class="text-xs text-textcolor2">Renews: <span class="text-textcolor">Dec 24, 2026, 9:08:07 AM</span></p>')
        set({ subscription: sub({ cancelAtPeriodEnd: true, period: undefined as never }) })
        const none = await render()
        expect(none).toContain('Cancels at period end (–)')
        expect(none).not.toContain('Renews:')
    })

    it('사용량 칸: 퍼센트 글, 막대 너비와 색(0.6 노랑, 0.8 빨강), 토큰 줄임(k, M), 그림 수는 그대로', async () => {
        const { set, render } = setup()
        const reset = Date.UTC(2026, 10, 30, 3, 4, 5)
        set({ subscription: sub({ weeklyInputTokens: bucket(1_500_000, 3_500_000, 0.3, reset), dailyInputTokens: bucket(999, 1000, 0.6, 0), dailyImages: bucket(9, 1, 0.8, reset) }) })
        const got = await render()
        expect(got).toContain('<span class="text-textcolor2">Weekly Included Input Tokens — <span class="text-textcolor">30%</span> used</span><span class="text-textcolor2">Resets <span class="text-textcolor">Nov 30, 3:04:05 AM</span></span>')
        expect(got).toContain('<div class="h-full rounded-full transition-all bg-green-600" style="width: 30%"></div>')
        expect(got).toContain('<span class="text-textcolor2"><span class="text-textcolor">1.5M</span> used</span><span class="text-textcolor2"><span class="text-textcolor">3.5M</span> remaining</span>')
        expect(got).toContain('Daily Included Input Tokens — <span class="text-textcolor">60%</span> used</span><span class="text-textcolor2">Resets <span class="text-textcolor">–</span></span>')
        expect(got).toContain('bg-yellow-600" style="width: 60%"')
        expect(got).toContain('<span class="text-textcolor2"><span class="text-textcolor">999</span> used</span><span class="text-textcolor2"><span class="text-textcolor">1k</span> remaining</span>')
        expect(got).toContain('Daily Included Images — <span class="text-textcolor">80%</span> used')
        expect(got).toContain('bg-red-600" style="width: 80%"')
        expect(got).toContain('<span class="text-textcolor2"><span class="text-textcolor">9</span> used</span><span class="text-textcolor2"><span class="text-textcolor">1</span> remaining</span>')
    })

    it('날짜는 브라우저의 언어와 시간대로 적는다', async () => {
        const { set, render } = setup({ screenWidth: 1, screenHeight: 1, language: 'ko-KR', timeZone: 'Asia/Seoul' })
        set({ subscription: sub() })
        expect(await render()).toContain('Renews: <span class="text-textcolor">2026년 12월 24일')
        expect(await render()).toContain('오후 6:08:07')
        // 잘못된 언어 이름은 서버 기본 언어로 적는다(던지지 않는다)
        const bad = setup({ screenWidth: 1, screenHeight: 1, language: 'not a language!!', timeZone: 'UTC' })
        bad.set({ subscription: sub() })
        expect(await bad.render()).toContain('Renews:')
    })

    it('영역은 instance 마다 따로이고, 이 컴포넌트의 지역 상태가 바뀔 때 다시 그려진다', async () => {
        const { t, set, render } = setup()
        set({ balance })
        await render()
        expect(t.ctx.regions.ids()).toEqual([`${NANOGPT_DASHBOARD}/d`])
        expect(t.ctx.regions.affected([`local:["${NANOGPT_DASHBOARD}","dashboard","d"]`])).toEqual([`${NANOGPT_DASHBOARD}/d`])
        expect(t.ctx.regions.affected(['DBState'])).toEqual([])
    })
})
