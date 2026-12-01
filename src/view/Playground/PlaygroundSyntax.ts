// 원본: reference/src/lib/Playground/PlaygroundSyntax.svelte
import { PLAYGROUND_SYNTAX, PLAYGROUND_SYNTAX_ACTION as A, playgroundSyntaxLocalState } from '../../app/actions/Playground/PlaygroundSyntaxActions'
import { dep, html, regionId } from '../core'
import type { Component } from '../core'
import { TextAreaInput } from '../UI/GUI/TextAreaInput'

export const PlaygroundSyntax: Component = async (_props, ctx) => {
    return ctx.region(regionId(PLAYGROUND_SYNTAX), [dep.local(PLAYGROUND_SYNTAX)], async (c) => {
        const state = playgroundSyntaxLocalState(c.local)
        return html`<h2 class="text-4xl text-textcolor my-6 font-black relative">${c.language.syntax}</h2><span class="text-textcolor text-lg">Input</span>${await TextAreaInput({
            highlight: true,
            value: state.input.get(),
            bind: { name: A.setInput },
            onInput: { name: A.onInput },
            optimaizedInput: false,
            instance: 'PlaygroundSyntax/input',
        }, c)}<span class="text-textcolor text-lg">Result</span>${await TextAreaInput({
            value: state.output.get(),
            instance: 'PlaygroundSyntax/output',
        }, c)}`
    })
}
