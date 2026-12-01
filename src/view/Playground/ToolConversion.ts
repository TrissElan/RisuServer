// 원본: reference/src/lib/Playground/ToolConversion.svelte
import { TOOL_CONVERSION, TOOL_CONVERSION_ACTION as A, toolConversionLocalState } from '../../app/actions/Playground/ToolConversionActions'
import { dep, html, regionId } from '../core'
import type { Component } from '../core'
import { Button } from '../UI/GUI/Button'

export const ToolConversion: Component = async (_props, ctx) => {
    return ctx.region(regionId(TOOL_CONVERSION), [dep.local(TOOL_CONVERSION)], async (c) => {
        const files = toolConversionLocalState(c.local).files.get()
        const rows = await Promise.all(files.map(async (file) => html`<div class="flex justify-between items-center"><div class="flex items-center justify-start">${file.type !== 'NOTSUPPORTED'
            ? html`<span class="bg-blue-500 rounded-md text-white mr-2 font-bold px-2 py-1">${file.type}</span>`
            : html`<span class="bg-red-500 rounded-md text-white mr-2 font-bold px-2 py-1">NOTSUPPORTED</span>`}<span>${file.name}</span></div>${await Button({ children: html`Delete` }, c)}</div>`))
        return html`<h2 class="text-4xl text-textcolor my-6 font-black relative">${c.language.promptConvertion}</h2><span class="text-textcolor2">${c.language.convertionStep1}</span><div class="border border-darkborderc flex flex-col rounded-md p-4 gap-2">${rows}${await Button({
            onclick: { name: A.addFile }, children: html`Add`,
        }, c)}</div>${await Button({
            className: 'mt-6', onclick: { name: A.run }, children: html`Run`,
        }, c)}`
    })
}
