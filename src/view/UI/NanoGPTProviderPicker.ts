// 원본: reference/src/lib/UI/NanoGPTProviderPicker.svelte
//
// NanoGPT 공급자 고르기 칸. 서버판은 instance(서버만 쓰는 prop)로 지역 상태와 영역을 가른다. 주지 않으면 'default'.
// 원본은 {#await providersPromise then data} 로 칸 안에서 공급자 목록을 받아 왔다. view 는 네트워크를 부르지 않는다. 받아 오는 일은 동작
// (NanoGPTProviderPicker.svelte#load, app/actions/UI/model/NanoGPTProviderPickerActions.ts)이 하고 지역 상태 providers 에 둔다. 이 view 는 그 상태를 그린다.
// 그 apiKey·modelId 로 받은 상태가 없거나 받는 중이면 원본의 대기 모습(아무것도 그리지 않음)이다.
// value 는 값이고, 원본의 bind:value 는 동작 참조 bind 이다. 고르면 bind 가 고른 공급자를 입력으로 받아 부모의 변수(DB 의 nanogptProvider)를 고친다. 빈 글은 Auto 이다.
import {
    NANOGPT_PROVIDER_PICKER, NANOGPT_PROVIDER_PICKER_ACTION, nanoGPTProviderPickerLocalState,
} from '../../app/actions/UI/model/NanoGPTProviderPickerActions'
import { instanceKey } from '../../app/actions/UI/model/modelArgs'
import { act, av, dep, each, EMPTY, html, regionId, when } from '../core'
import type { ActRef, Component, Html, ViewContext } from '../core'
import { argsWithout, refArg } from '../core/refArg'

export interface NanoGPTProviderPickerProps {
    apiKey: string
    modelId: string
    value: string
    bind?: ActRef
    // 서버만 쓰는 prop
    instance?: string
}

type Badge = { label: string, cls: string }

// 원본 20-38행
function fmtTps(tps: number): string {
    return `${Math.round(tps)}`
}

function fmtTtft(ms: number): string {
    return ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${Math.round(ms)}ms`
}

function discountBadge(pctValue: number, dir: 'less' | 'more'): Badge | null {
    if (Math.abs(pctValue) < 0.5) return null
    if (dir === 'less') return { label: `↓${Math.round(pctValue)}%`, cls: 'bg-green-700 text-white' }
    return { label: `↑${Math.round(Math.abs(pctValue))}%`, cls: 'bg-red-700 text-white' }
}

export const NanoGPTProviderPicker: Component<NanoGPTProviderPickerProps> = async (props, ctx) => {
    const key = instanceKey(props.instance ?? 'default')
    return ctx.region(regionId(NANOGPT_PROVIDER_PICKER, key), [dep.local(NANOGPT_PROVIDER_PICKER)], async (c) => renderPicker(props, key, c))
}

async function renderPicker(props: NanoGPTProviderPickerProps, key: string, ctx: ViewContext): Promise<Html> {
    const { apiKey, modelId, value = '', bind } = props
    const language = ctx.language
    // 원본 14-18행: apiKey 나 modelId 가 없으면 null. 받는 중이거나 받은 것이 이 apiKey·modelId 것이 아니면 아직 없는 것이다.
    if (!apiKey || !modelId) {
        return EMPTY
    }
    const state = nanoGPTProviderPickerLocalState(ctx.local, key).providers.get()
    if (!state || state.apiKey !== apiKey || state.modelId !== modelId || state.status === 'loading') {
        return EMPTY
    }
    const data = state.data
    // 원본 42행
    if (!(data && data.supportsProviderSelection && data.providers.length > 0)) {
        return EMPTY
    }

    // 원본 20-24행
    const fmtPrice = (per1k: number): string => {
        if (per1k === 0) return language.nanoGPTProviderFree
        const per1M = per1k * 1000
        return `$${per1M.toFixed(2)}`
    }
    const cardCls = (selected: boolean) => selected ? 'border-selected bg-selected' : 'border-darkborderc hover:bg-selected'
    const pick = (provider: string) => act({ name: NANOGPT_PROVIDER_PICKER_ACTION.pick, args: argsWithout({ bind: bind ? refArg(bind) : undefined, provider }) })
    const badges = (inBadge: Badge | null, outBadge: Badge | null) => when(inBadge || outBadge, () => html`<div class="flex gap-1 mt-1.5">${when(inBadge, () => html`<span class="rounded px-1 text-xs font-bold leading-tight ${inBadge!.cls}">${inBadge!.label} ${language.nanoGPTProviderInput}</span>`)}${when(outBadge, () => html`<span class="rounded px-1 text-xs font-bold leading-tight ${outBadge!.cls}">${outBadge!.label} ${language.nanoGPTProviderOutput}</span>`)}</div>`)

    // 원본 47-73행: Auto 단추
    const autoCmp = data.autoComparison
    const autoInBadge = autoCmp ? discountBadge(autoCmp.platformVsOfficial.inputDiscountPct, autoCmp.platformVsOfficial.inputDirection) : null
    const autoOutBadge = autoCmp ? discountBadge(autoCmp.platformVsOfficial.outputDiscountPct, autoCmp.platformVsOfficial.outputDirection) : null
    const auto = html`<button${pick('')} class="flex cursor-pointer flex-col rounded-md border p-2.5 text-left transition-colors ${av(cardCls(value === ''))}"><span class="text-sm font-medium leading-snug text-textcolor">${language.nanoGPTProviderAuto}</span><div class="mt-1.5 flex flex-col gap-0.5 text-xs text-textcolor2">${when(data.autoTps, () => html`<span>${fmtTps(data.autoTps!)} t/s · ${fmtTtft(data.autoTtftMs ?? 0)} TTFT</span>`)}<span>${language.nanoGPTProviderInput}: <span class="text-textcolor">${fmtPrice(data.defaultPrice.inputPer1kTokens)}</span>/1M · ${language.nanoGPTProviderOutput}: <span class="text-textcolor">${fmtPrice(data.defaultPrice.outputPer1kTokens)}</span>/1M</span></div>${badges(autoInBadge, autoOutBadge)}</button>`

    // 원본 75-102행
    const providers = each(data.providers.filter((p) => p.available), (p) => {
        const inBadge = p.comparison ? discountBadge(p.comparison.platformVsOfficial.inputDiscountPct, p.comparison.platformVsOfficial.inputDirection) : null
        const outBadge = p.comparison ? discountBadge(p.comparison.platformVsOfficial.outputDiscountPct, p.comparison.platformVsOfficial.outputDirection) : null
        return html`<button${pick(p.provider)} class="flex cursor-pointer flex-col rounded-md border p-2.5 text-left transition-colors ${av(cardCls(value === p.provider))}"><span class="text-sm font-medium leading-snug text-textcolor">${p.provider}</span><div class="mt-1.5 flex flex-col gap-0.5 text-xs text-textcolor2"><span>${language.nanoGPTProviderQuantization}: <span class="text-textcolor">${p.quantization && p.quantization !== 'unknown' ? p.quantization : language.nanoGPTProviderUndisclosed}</span></span><span>${language.nanoGPTProviderCache}: <span class="text-textcolor">${p.supportsPromptCaching ? language.nanoGPTProviderCacheSupported : language.nanoGPTProviderCacheNotSupported}</span></span><span>${language.nanoGPTProviderInput}: <span class="text-textcolor">${fmtPrice(p.pricing.inputPer1kTokens)}</span>/1M · ${language.nanoGPTProviderOutput}: <span class="text-textcolor">${fmtPrice(p.pricing.outputPer1kTokens)}</span>/1M</span>${when(p.pricing.cacheReadInputPer1kTokens, () => html`<span>${language.nanoGPTProviderCacheRead}: <span class="text-textcolor">${fmtPrice(p.pricing.cacheReadInputPer1kTokens!)}</span>/1M</span>`)}</div>${badges(inBadge, outBadge)}</button>`
    })

    return html`<div class="mt-2 flex flex-col gap-1.5"><span class="text-textcolor mt-4">${language.nanoGPTProvider} <span class="text-sm opacity-60">${language.nanoGPTProviderPayAsYouGoOnly}</span></span><div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">${auto}${providers}</div></div>`
}
