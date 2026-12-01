// 원본: reference/src/lib/Playground/PlaygroundJinja.svelte
import { PLAYGROUND_JINJA, PLAYGROUND_JINJA_ACTION as A, playgroundJinjaLocalState } from '../../app/actions/Playground/PlaygroundJinjaActions'
import { dep, html, regionId } from '../core'
import type { Component } from '../core'
import { TextAreaInput } from '../UI/GUI/TextAreaInput'

export const PlaygroundJinja: Component = async (_props, ctx) => {
    return ctx.region(regionId(PLAYGROUND_JINJA), [dep.local(PLAYGROUND_JINJA)], async (c) => {
        const state = playgroundJinjaLocalState(c.local)
        return html`<h2 class="text-4xl text-textcolor my-6 font-black relative">Jinja</h2><span class="text-textcolor text-lg">Jinja</span>${await TextAreaInput({
            value: state.input.get(),
            bind: { name: A.setInput },
            onInput: { name: A.onInput },
            instance: 'PlaygroundJinja/input',
        }, c)}<span class="text-textcolor text-lg">Data (JSON)</span>${await TextAreaInput({
            value: state.json.get(),
            bind: { name: A.setJson },
            onInput: { name: A.onInput },
            instance: 'PlaygroundJinja/json',
        }, c)}<span class="text-textcolor text-lg">Result</span>${await TextAreaInput({
            value: state.output.get(),
            instance: 'PlaygroundJinja/output',
        }, c)}`
    })
}
