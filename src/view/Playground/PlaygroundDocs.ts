// 원본: reference/src/lib/Playground/PlaygroundDocs.svelte
import { PLAYGROUND_DOCS, PLAYGROUND_DOCS_ACTION as A, playgroundDocsLocalState } from '../../app/actions/Playground/PlaygroundDocsActions'
import { dep, each, html, raw, regionId, when } from '../core'
import type { Component } from '../core'
import { TextInput } from '../UI/GUI/TextInput'

export const PlaygroundDocs: Component = async (_props, ctx) => {
    return ctx.region(regionId(PLAYGROUND_DOCS), [dep.local(PLAYGROUND_DOCS)], async (c) => {
        const state = playgroundDocsLocalState(c.local)
        const search = state.searchTerm.get().toLowerCase()
        const doc = state.doc.get()
        const searchedDoc = doc.filter((item) => item.name.toLowerCase().includes(search)
            || item.alias.some((alias) => alias.toLowerCase().includes(search)))
        return html`<h2 class="text-4xl text-textcolor my-6 font-black relative">CBS Docs Beta</h2><div class="max-w-4xl w-full p-6"><div class="mb-8 w-full">${await TextInput({
            placeholder: 'Search documentation...',
            className: 'w-full',
            fullwidth: true,
            value: state.searchTerm.get(),
            bind: { name: A.setSearchTerm },
        }, c)}</div><div class="grid gap-6">${each(searchedDoc, (item) => html`<div class="rounded-lg border border-darkborderc p-6"><div class="flex items-start justify-between mb-4"><h3 class="text-xl font-semibold text-textcolor">${item.name}</h3></div><div class="text-textcolor2 mb-4 leading-relaxed">${raw(item.description)}</div>${when(item.alias.length > 0, () => html`<div class="flex flex-wrap gap-2"><span class="text-sm text-textcolor2 mr-2">Aliases:</span>${each(item.alias, (alias) => html`<span class="bg-darkbg text-textcolor2 text-xs px-2 py-1 rounded-full">${alias}</span>`)}</div>`)}</div>`)}</div>${when(doc.length === 0, () => html`<div class="text-center py-12"><div class="text-gray-400 text-6xl mb-4">📚</div><h3 class="text-xl text-gray-600 mb-2">No documentation found</h3><p class="text-gray-500">Documentation will appear here when available.</p></div>`)}</div>`
    })
}
