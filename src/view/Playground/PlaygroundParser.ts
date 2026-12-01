// 원본: reference/src/lib/Playground/PlaygroundParser.svelte
import { PLAYGROUND_PARSER, PLAYGROUND_PARSER_ACTION as A, playgroundParserLocalState } from '../../app/actions/Playground/PlaygroundParserActions'
import { dep, html, regionId } from '../core'
import type { Component } from '../core'
import { TextAreaInput } from '../UI/GUI/TextAreaInput'

export const PlaygroundParser: Component = async (_props, ctx) => {
    return ctx.region(regionId(PLAYGROUND_PARSER), [dep.local(PLAYGROUND_PARSER)], async (c) => {
        const state = playgroundParserLocalState(c.local)
        return html`<h2 class="text-4xl text-textcolor my-6 font-black relative">Full Parser</h2><span class="text-textcolor text-lg">Input</span>${await TextAreaInput({
            value: state.input.get(),
            bind: { name: A.setInput },
            onInput: { name: A.onInput },
            optimaizedInput: false,
            instance: 'PlaygroundParser/input',
        }, c)}<span class="text-textcolor text-lg">Output HTML</span>${await TextAreaInput({
            value: state.output.get(),
            instance: 'PlaygroundParser/output',
        }, c)}`
    })
}
