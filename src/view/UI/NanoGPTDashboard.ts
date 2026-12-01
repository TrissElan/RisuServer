// 원본: reference/src/lib/UI/NanoGPTDashboard.svelte
//
// NanoGPT 계정 정보 칸(잔액, 구독, 사용량). 서버판은 instance(서버만 쓰는 prop)로 지역 상태와 영역을 가른다. 주지 않으면 'default'.
// 원본은 {#await} 로 칸 안에서 잔액과 구독 사용량을 받아 왔다. view 는 네트워크를 부르지 않는다. 받아 오는 일은 동작(NanoGPTDashboard.svelte#load,
// app/actions/UI/model/NanoGPTDashboardActions.ts)이 하고 지역 상태 dashboard 에 둔다. 이 view 는 그 상태를 그린다.
//   그 apiKey 로 받은 상태가 없거나 받는 중 → 원본의 대기 모습(받는 중), 받기가 예외로 끝남 → 원본의 {:catch} 모습, 받음 → {:then} 모습.
// 날짜는 원본이 브라우저의 기본 언어·지역 시간대로 적는다. 서버판은 ClientInfo 의 언어와 시간대로 적는다.
import {
    NANOGPT_DASHBOARD, nanoGPTDashboardLocalState,
} from '../../app/actions/UI/model/NanoGPTDashboardActions'
import { instanceKey } from '../../app/actions/UI/model/modelArgs'
import type { NanoGPTBalance, NanoGPTSubscriptionUsage } from '../../engine/llm/catalog/remote/nanogpt'
import type { ClientInfo } from '../../ports/clientInfo'
import { dep, EMPTY, html, regionId, styleAttr, when } from '../core'
import type { Component, Html, ViewContext } from '../core'

export interface NanoGPTDashboardProps {
    apiKey: string
    // 서버만 쓰는 prop
    instance?: string
}

// 원본 33-62행
function fmtUSD(raw: string | undefined): string {
    const n = parseFloat(raw ?? '')
    return isNaN(n) ? '–' : `$${n.toFixed(4)}`
}

function localeString(date: Date, options: Intl.DateTimeFormatOptions, client: ClientInfo): string {
    try {
        return date.toLocaleString(client.language, { ...options, timeZone: client.timeZone })
    } catch {
        return date.toLocaleString(undefined, { ...options, timeZone: client.timeZone })
    }
}

function fmtDate(iso: string | null | undefined, client: ClientInfo): string {
    if (!iso) return '–'
    return localeString(new Date(iso), { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' }, client)
}

function fmtReset(ms: number | undefined, client: ClientInfo): string {
    if (!ms) return '–'
    return localeString(new Date(ms), { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', second: '2-digit' }, client)
}

function fmtTokens(n: number): string {
    if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`
    if (n >= 1_000) return `${(n / 1_000).toFixed(0)}k`
    return String(n)
}

function pct(v: number): string {
    return `${Math.round(v * 100)}%`
}

function barColor(v: number): string {
    if (v >= 0.8) return 'bg-red-600'
    if (v >= 0.6) return 'bg-yellow-600'
    return 'bg-green-600'
}

function stateColor(state: string): string {
    if (state === 'active') return 'bg-green-600'
    if (state === 'grace') return 'bg-yellow-600'
    return 'bg-zinc-600'
}

type Bucket = NonNullable<NanoGPTSubscriptionUsage['weeklyInputTokens']>

export const NanoGPTDashboard: Component<NanoGPTDashboardProps> = async (props, ctx) => {
    const key = instanceKey(props.instance ?? 'default')
    return ctx.region(regionId(NANOGPT_DASHBOARD, key), [dep.local(NANOGPT_DASHBOARD)], async (c) => renderDashboard(props, key, c))
}

async function renderDashboard(props: NanoGPTDashboardProps, key: string, ctx: ViewContext): Promise<Html> {
    const { apiKey } = props
    // 원본 71행
    if (!apiKey) {
        return EMPTY
    }
    const language = ctx.language
    const client = ctx.clientInfo
    const state = nanoGPTDashboardLocalState(ctx.local, key).dashboard.get()

    // 원본 72-76행: 받는 중
    if (!state || state.apiKey !== apiKey || state.status === 'loading') {
        return html`<div class="mt-3 mb-2 flex items-center gap-2 text-sm text-textcolor"><span class="animate-pulse">●</span><span>${language.nanoGPTLoadingAccountInfo}</span></div>`
    }
    // 원본 169-170행
    if (state.status === 'failed') {
        return html`<p class="mt-2 text-xs text-textcolor">${language.nanoGPTCouldNotLoadAccountInfo}</p>`
    }

    // 원본 77-168행
    const { balance, subscription } = state
    if (!balance && !subscription) {
        return EMPTY
    }

    // 원본 110-159행의 한 줄 막대 칸 세 개(주간 토큰, 일간 토큰, 일간 그림)
    const usage = (label: string, bucket: Bucket, used: string, remaining: string) => html`<div class="flex flex-col gap-1"><div class="flex justify-between text-xs"><span class="text-textcolor2">${label} — <span class="text-textcolor">${pct(bucket.percentUsed)}</span> ${language.nanoGPTUsedLabel}</span><span class="text-textcolor2">${language.nanoGPTResetsLabel} <span class="text-textcolor">${fmtReset(bucket.resetAt, client)}</span></span></div><div class="h-2 w-full overflow-hidden rounded-full bg-darkbutton"><div class="h-full rounded-full transition-all ${barColor(bucket.percentUsed)}"${styleAttr(`width: ${pct(bucket.percentUsed)}`)}></div></div><div class="flex justify-between text-xs"><span class="text-textcolor2"><span class="text-textcolor">${used}</span> ${language.nanoGPTUsedLabel}</span><span class="text-textcolor2"><span class="text-textcolor">${remaining}</span> ${language.nanoGPTRemainingLabel}</span></div></div>`

    const balanceHtml = (b: NanoGPTBalance) => html`<div class="flex items-center gap-1.5"><span class="text-textcolor">${language.nanoGPTCreditBalance}</span><span class="font-semibold text-textcolor">${fmtUSD(b.usd_balance)}</span></div>`

    const subscriptionHtml = (s: NanoGPTSubscriptionUsage) => html`<div class="flex items-center gap-2"><span class="text-textcolor">${language.nanoGPTSubscription}</span><span class="inline-flex items-center justify-center rounded-full px-2.5 pb-[2px] pt-[4px] text-sm font-bold leading-none text-white ${stateColor(s.state)}">${s.state.toUpperCase()}</span>${when(s.state === 'grace' && s.graceUntil, () => html`<span class="text-xs text-textcolor">${language.nanoGPTGraceUntil(fmtDate(s.graceUntil, client))}</span>`)}</div>${s.state === 'inactive'
        ? html`<p class="text-xs text-textcolor">${language.nanoGPTNoActiveSubscription}</p>`
        : html`${when(s.cancelAtPeriodEnd, () => html`<p class="text-xs text-yellow-400">${language.nanoGPTCancelsAtPeriodEnd(fmtDate(s.period?.currentPeriodEnd, client))}</p>`)}${when(s.weeklyInputTokens, () => usage(language.nanoGPTWeeklyTokensLabel, s.weeklyInputTokens!, fmtTokens(s.weeklyInputTokens!.used), fmtTokens(s.weeklyInputTokens!.remaining)))}${when(s.dailyInputTokens, () => usage(language.nanoGPTDailyTokensLabel, s.dailyInputTokens!, fmtTokens(s.dailyInputTokens!.used), fmtTokens(s.dailyInputTokens!.remaining)))}${when(s.dailyImages, () => usage(language.nanoGPTDailyImagesLabel, s.dailyImages!, String(s.dailyImages!.used), String(s.dailyImages!.remaining)))}${when(s.period, () => html`<p class="text-xs text-textcolor2">${language.nanoGPTRenewsLabel} <span class="text-textcolor">${fmtDate(s.period.currentPeriodEnd, client)}</span></p>`)}`}`

    return html`<div class="mt-3 mb-2 flex flex-col gap-3 rounded-lg border border-darkborderc bg-bgcolor p-3 text-sm">${balance ? balanceHtml(balance) : ''}${when(balance && subscription, () => html`<hr class="border-darkborderc">`)}${subscription ? subscriptionHtml(subscription) : ''}</div>`
}
