// 원본: reference/src/lib/UI/ModelGrid.svelte
//
// 모델 격자(검색, 정렬, 고르기). 한 화면에 여럿일 수 있으므로 서버판은 instance(서버만 쓰는 prop)로 지역 상태와 영역을 가른다. 주지 않으면 'default'.
// 원본과 다른 점(props)
// - value 는 값이고, 원본의 bind:value 는 동작 참조 bind 이다. 고르면 bind 가 고른 id 를 입력으로 받아 부모의 변수(DB 의 모델 설정)를 고친다.
// - onselect(id, displayName) 는 동작 참조이고 { id, displayName } 을 입력으로 받는다. 고정 항목을 고를 때는 원본도 부르지 않는다.
// - bind 를 주지 않으면 고른 값이 어디에도 가지 않는다(원본은 $bindable 이라 부모가 묶지 않아도 칸 안에 기억했다).
// 원본의 localeCompare 는 사용자 브라우저의 기본 언어로 비교한다. 서버판은 ClientInfo 의 언어로 비교한다(언어 이름이 잘못되면 서버의 기본 언어).
import {
    MODEL_GRID, MODEL_GRID_ACTION, modelGridLocalState,
} from '../../app/actions/UI/model/ModelGridActions'
import { instanceKey } from '../../app/actions/UI/model/modelArgs'
import type { ModelGridItem, ModelGridPinnedItem } from '../../engine/llm/catalog/remote/modelGrid'
import { act, av, dep, each, html, regionId, when } from '../core'
import type { ActRef, Component, Html, ViewContext } from '../core'
import { TextInput } from './GUI/TextInput'
import { argsWithout, refArg } from '../core/refArg'

export interface ModelGridProps {
    value?: string
    items?: ModelGridItem[]
    pinnedItems?: ModelGridPinnedItem[]
    loading?: boolean
    showSubBadge?: boolean
    selectedLabelOverride?: string
    bind?: ActRef
    onselect?: ActRef
    // 서버만 쓰는 prop
    instance?: string
}

// 원본 67-71행
function formatContext(length: number): string {
    if (!length) return ''
    if (length >= 1_000_000) return `${(length / 1_000_000).toFixed(0)}M`
    return `${Math.round(length / 1000)}k`
}

function collatorFor(language: string): Intl.Collator {
    try {
        return new Intl.Collator(language ? language : undefined)
    } catch {
        return new Intl.Collator()
    }
}

export const ModelGrid: Component<ModelGridProps> = async (props, ctx) => {
    const key = instanceKey(props.instance ?? 'default')
    return ctx.region(regionId(MODEL_GRID, key), [dep.local(MODEL_GRID)], (c) => renderModelGrid(props, key, c))
}

async function renderModelGrid(props: ModelGridProps, key: string, ctx: ViewContext): Promise<Html> {
    const { value = '', items = [], pinnedItems = [], loading = false, showSubBadge = false, selectedLabelOverride, bind, onselect } = props
    const language = ctx.language
    const state = modelGridLocalState(ctx.local, key)
    const searchQuery = state.searchQuery.get()
    const sortField = state.sortField.get()
    const sortDir = state.sortDir.get()

    // 원본 22-31행
    const sortFields = [
        { key: 'name' as const, label: language.openRouterSortByName },
        { key: 'price' as const, label: language.openRouterSortByPrice },
        { key: 'provider' as const, label: language.openRouterSortByProvider },
    ]
    const sortDirs = [
        { key: 'asc' as const, label: language.openRouterSortAsc },
        { key: 'desc' as const, label: language.openRouterSortDesc },
    ]

    // 원본 33-51행
    const base = searchQuery.trim()
        ? (() => {
            const terms = searchQuery.trim().toLowerCase().split(/\s+/)
            return items.filter((m) => {
                const text = (m.displayName + ' ' + m.providerName + ' ' + m.id).toLowerCase()
                return terms.every((t) => text.includes(t))
            })
        })()
        : items
    const collator = collatorFor(ctx.clientInfo.language)
    const filteredItems = [...base].sort((a, b) => {
        let cmp = 0
        if (sortField === 'name') cmp = collator.compare(a.displayName, b.displayName)
        else if (sortField === 'price') cmp = a.sortPrice - b.sortPrice
        else if (sortField === 'provider') cmp = collator.compare(a.providerName, b.providerName)
        return sortDir === 'asc' ? cmp : -cmp
    })

    // 원본 53-65행
    const selectedLabel = (() => {
        if (selectedLabelOverride) {
            return showSubBadge ? `${selectedLabelOverride} [SUB]` : selectedLabelOverride
        }
        const pinned = pinnedItems.find((p) => p.id === value)
        if (pinned) return `${pinned.providerName} / ${pinned.displayName}`
        const item = items.find((m) => m.id === value)
        if (item) {
            const label = `${item.providerName} / ${item.displayName}`
            return showSubBadge ? `${label} [SUB]` : label
        }
        return value || '–'
    })()

    const bindArg = bind ? refArg(bind) : undefined
    const onselectArg = onselect ? refArg(onselect) : undefined
    const selectedCls = (selected: boolean) => selected
        ? 'bg-selected text-textcolor font-bold ring-2 ring-textcolor/30 ring-offset-1 ring-offset-bgcolor shadow-md'
        : 'bg-darkbutton text-textcolor2 font-medium hover:bg-darkbutton hover:text-textcolor'
    const cardCls = (selected: boolean) => selected ? 'border-selected bg-selected' : 'border-darkborderc hover:bg-selected'

    // 원본 81-105행
    const toolbar = !loading && items.length > 0
        ? html`<div class="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:items-center sm:gap-1"><div class="flex gap-1">${each(sortFields, (sf) => html`<button${act({ name: MODEL_GRID_ACTION.setSortField, args: { instance: key, key: sf.key } })} class="rounded px-3 py-1 text-sm transition-colors ${av(selectedCls(sortField === sf.key))}">${sf.label}</button>`)}</div><span class="hidden sm:inline mx-1.5 select-none text-textcolor2">|</span><div class="flex gap-1">${each(sortDirs, (sd) => html`<button${act({ name: MODEL_GRID_ACTION.setSortDir, args: { instance: key, key: sd.key } })} class="rounded px-3 py-1 text-sm transition-colors ${av(selectedCls(sortDir === sd.key))}">${sd.label}</button>`)}</div></div>${await TextInput({
            value: searchQuery,
            placeholder: language.openRouterSearchModel,
            size: 'sm',
            bind: { name: MODEL_GRID_ACTION.setSearch, args: { instance: key } },
        }, ctx)}`
        : ''

    // 원본 107-166행
    let body: Html
    if (loading) {
        body = html`<div class="flex h-full items-center justify-center"><div class="h-8 w-8 rounded-full border-2 border-blue-500 border-t-transparent animate-spin"></div></div>`
    } else {
        const pinned = each(pinnedItems, (p) => html`<button${act({ name: MODEL_GRID_ACTION.pickPinned, args: argsWithout({ bind: bindArg, id: p.id }) })} class="flex cursor-pointer flex-col rounded-md border p-2.5 text-left transition-colors ${av(cardCls(value === p.id))}"><span class="text-xs text-textcolor2">${p.providerName}</span><span class="text-sm font-semibold leading-tight text-textcolor">${p.displayName}</span></button>`)
        let list: Html
        if (items.length === 0) {
            list = html`<p class="col-span-full py-4 text-center text-sm text-textcolor2">${language.modelGridCouldNotLoad}</p>`
        } else if (filteredItems.length === 0) {
            list = html`<p class="col-span-full py-4 text-center text-sm text-textcolor2">${language.modelGridNoModelsMatch(searchQuery)}</p>`
        } else {
            list = each(filteredItems, (item) => html`<button${act({ name: MODEL_GRID_ACTION.pickItem, args: argsWithout({ bind: bindArg, onselect: onselectArg, id: item.id, displayName: item.displayName }) })} class="flex cursor-pointer flex-col rounded-md border p-2.5 text-left transition-colors ${av(cardCls(value === item.id))}"><div class="flex items-center gap-1"><span class="text-xs text-textcolor2">${item.providerName}</span>${when(showSubBadge, () => html`<span class="rounded px-1 text-[0.6rem] font-bold leading-tight bg-selected text-textcolor">SUB</span>`)}</div><span class="line-clamp-2 text-sm font-medium leading-snug text-textcolor">${item.displayName}</span>${when(item.description, () => html`<span class="mt-1 line-clamp-2 text-xs leading-snug text-textcolor2">${item.description}</span>`)}${when(item.prices.length > 0, () => html`<div class="mt-1.5 flex flex-col gap-0.5 text-xs text-textcolor2">${each(item.prices, (price) => html`<span>${price.label}: <span class="text-textcolor">${price.value}</span>/1M</span>`)}</div>`)}${when(item.context_length > 0, () => html`<span class="mt-1 text-xs text-textcolor2">${language.modelGridContext(formatContext(item.context_length))}</span>`)}</button>`)
        }
        body = html`<div class="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2 p-2">${pinned}${list}</div>`
    }

    return html`<div class="mt-2 mb-4 flex flex-col gap-2">${when(!loading, () => html`<p class="text-sm text-textcolor2">${language.model}: <span class="font-semibold text-base text-textcolor">${selectedLabel}</span></p>`)}${toolbar}<div class="h-80 overflow-y-auto rounded-lg border border-darkborderc bg-bgcolor">${body}</div></div>`
}
