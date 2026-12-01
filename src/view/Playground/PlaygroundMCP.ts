// 원본: reference/src/lib/Playground/PlaygroundMCP.svelte
import { PLAYGROUND_MCP, PLAYGROUND_MCP_ACTION as A, playgroundMCPLocalState } from '../../app/actions/Playground/PlaygroundMCPActions'
import { dep, html, regionId } from '../core'
import type { Component } from '../core'
import { Button } from '../UI/GUI/Button'
import { TextAreaInput } from '../UI/GUI/TextAreaInput'

export const PlaygroundMCP: Component = async (_props, ctx) => {
    return ctx.region(regionId(PLAYGROUND_MCP), [dep.local(PLAYGROUND_MCP)], async (c) => {
        const state = playgroundMCPLocalState(c.local)
        const tools = await Promise.all(state.tools.get().map(async (tool) => html`<div class="border border-gray-300 p-2 rounded-md"><h3 class="text-lg font-bold">${tool.name}</h3><p>${tool.description}</p><div class="prose prose-gray w-full"><pre class="overflow-x-auto w-full">${JSON.stringify(tool.inputSchema, null, 2)}</pre></div>${await TextAreaInput({
            value: state.toolInputs[tool.name],
            bind: { name: A.setToolInput, args: { name: tool.name } },
            placeholder: 'Input for this tool',
            instance: `PlaygroundMCP/tool/${tool.name}`,
        }, c)}${await Button({
            onclick: { name: A.execute, args: { name: tool.name } },
            children: html`Execute ${tool.name}`,
        }, c)}</div>`))
        return html`<h2 class="text-4xl text-textcolor my-6 font-black relative">MCP</h2><span class="text-textcolor text-lg">Metadatas</span>${await TextAreaInput({
            value: state.metadatas.get(), instance: 'PlaygroundMCP/metadatas',
        }, c)}<span class="text-textcolor text-lg">Tools</span><div class="flex flex-col gap-2">${tools}</div>${await Button({ onclick: { name: A.refresh }, children: html`Refresh` }, c)}`
    })
}
