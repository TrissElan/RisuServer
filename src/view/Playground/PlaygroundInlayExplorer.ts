// 원본: reference/src/lib/Playground/PlaygroundInlayExplorer.svelte
import { PLAYGROUND_INLAY_EXPLORER, PLAYGROUND_INLAY_EXPLORER_ACTION as A, playgroundInlayExplorerLocalState } from '../../app/actions/Playground/PlaygroundInlayExplorerActions'
import type { InlayAsset } from '../../engine/contracts/inlay'
import { act, attr, dep, EMPTY, html, item, regionId, when } from '../core'
import type { Component, Html } from '../core'
import { Button } from '../UI/GUI/Button'
import { CheckInput } from '../UI/GUI/CheckInput'

// 원본: reference/src/lib/Playground/PlaygroundInlayExplorer.svelte:81-92
function formatSize(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function assetSize(asset: InlayAsset): string {
    if (asset.data !== null && typeof asset.data === 'object') {
        return formatSize(asset.data.data.length)
    }
    return formatSize((asset.data?.length ?? 0) * 0.75)
}

function preview(asset: InlayAsset, url: string | undefined): Html {
    if (!url) return html``
    if (asset.type === 'image') {
        return html`<img${attr('alt', asset.name)} class="w-full h-40 object-contain rounded bg-black/20"${attr('src', url)} />`
    }
    if (asset.type === 'video') {
        return html`<video class="w-full h-40 object-contain rounded bg-black/20" controls${attr('src', url)}><track kind="captions"></video>`
    }
    if (asset.type === 'audio') {
        return html`<audio class="w-full" controls${attr('src', url)}><track kind="captions"></audio>`
    }
    return html``
}

export const PlaygroundInlayExplorer: Component = async (_props, ctx) => {
    return ctx.region(regionId(PLAYGROUND_INLAY_EXPLORER), [dep.local(PLAYGROUND_INLAY_EXPLORER)], async (c) => {
        const state = playgroundInlayExplorerLocalState(c.local)
        const allAssets = state.allAssets.get()
        const displayed = allAssets.slice(0, state.displayCount.get())
        const selection = state.selection.get()
        const urls = state.previewURLs.get()
        const hasMore = state.displayCount.get() < allAssets.length
        const hasSelection = selection.length > 0
        const language = c.language
        const cards = await Promise.all(displayed.map(async ([id, asset]) => html`<div class="border border-darkborderc rounded-lg p-4 bg-darkbg"${item(id)}><div class="flex items-center gap-2 mb-3">${await CheckInput({
            check: selection.includes(id), hiddenName: true, margin: false, onChange: { name: A.toggleSelect, args: { id } },
        }, c)}<span class="px-2 py-1 text-xs rounded bg-darkbutton text-textcolor2">${asset.type}</span></div><div class="mb-3">${preview(asset, urls[id])}</div><div class="flex justify-between items-start mb-2"><div class="flex-1 min-w-0"><p class="text-textcolor font-medium truncate"${attr('title', asset.name)}>${asset.name}</p>${when(asset.name !== id, () => html`<p class="text-textcolor2 text-xs truncate"${attr('title', id)}>${id}</p>`)}</div></div><div class="text-textcolor2 text-sm mb-3">${when(asset.width && asset.height, () => html`<span>${asset.width}x${asset.height} •</span>`)} <span>${assetSize(asset)}</span></div>${await Button({
            onclick: { name: A.deleteAsset, args: { id } }, styled: 'danger', size: 'sm', children: html`Delete`,
        }, c)}</div>`))
        const headerButtons = allAssets.length === 0 ? EMPTY : html`<div class="flex gap-2 ml-auto">${hasSelection ? html`${await Button({
            onclick: { name: A.deleteSelected }, styled: 'danger', size: 'sm', children: html`${language.playground.inlayDeleteSelected}`,
        }, c)}${await Button({ onclick: { name: A.deselectAll }, styled: 'primary', size: 'sm', children: html`${language.playground.inlayDeselectAll} (${selection.length})` }, c)}` : await Button({
            onclick: { name: A.selectAll }, styled: 'primary', size: 'sm', children: html`${language.playground.inlaySelectAll}`,
        }, c)}</div>`
        const empty = allAssets.length === 0 && !state.loading.get()
        const content = empty ? EMPTY : html`<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">${cards}</div>${when(hasMore, () => html`<div class="h-12 flex items-center justify-center text-textcolor2 text-sm"${act({
            name: A.loadMore, event: 'visible', observe: { threshold: 0, margin: '200px 0px', repeat: true },
        })}>Loading...</div>`)}`
        return html`<h2 class="text-4xl text-textcolor mt-6 font-black relative">${language.playground.inlayExplorer}</h2><header class="flex flex-wrap gap-4 py-6 items-center sticky top-0 bg-bgcolor"><span class="text-textcolor2">${language.playground.inlayTotalAssets.replace('{count}', allAssets.length.toString())}</span>${headerButtons}</header>${when(empty, () => html`<div class="text-center py-12 text-textcolor2"><p class="text-lg">${language.playground.inlayEmpty}</p><p class="text-sm mt-2">${language.playground.inlayEmptyDesc}</p></div>`)}${content}`
    })
}
