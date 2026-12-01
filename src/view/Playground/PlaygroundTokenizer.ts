// 원본: reference/src/lib/Playground/PlaygroundTokenizer.svelte
import { PLAYGROUND_TOKENIZER, PLAYGROUND_TOKENIZER_ACTION as A, playgroundTokenizerLocalState } from '../../app/actions/Playground/PlaygroundTokenizerActions'
import { tokenizerList } from '../../engine/tokenizer/tokenizerList'
import { attr, dep, each, html, regionId } from '../core'
import type { Component } from '../core'
import { SelectInput } from '../UI/GUI/SelectInput'
import { TextAreaInput } from '../UI/GUI/TextAreaInput'

export const PlaygroundTokenizer: Component = async (_props, ctx) => {
    return ctx.region(regionId(PLAYGROUND_TOKENIZER), [dep.local(PLAYGROUND_TOKENIZER)], async (c) => {
        const state = playgroundTokenizerLocalState(c.local)
        const selected = state.selectedTokenizer.get()
        const options = each(tokenizerList, ([value, label]) => html`<option${attr('value', value)} class="bg-bgcolor"${attr('selected', selected === value, true)}>${label}</option>`)
        return html`<h2 class="text-4xl text-textcolor my-6 font-black relative">${c.language.tokenizer}</h2><span class="text-textcolor text-lg">Tokenizer</span> ${await SelectInput({
            value: selected,
            bind: { name: A.onTokenizerChange },
            children: html`${options}`,
        }, c)} <span class="text-textcolor text-lg">Input</span>${await TextAreaInput({
            value: state.input.get(),
            bind: { name: A.setInput },
            onInput: { name: A.onInput },
            optimaizedInput: false,
            instance: 'PlaygroundTokenizer/input',
        }, c)}<span class="text-textcolor text-lg">Result</span>${await TextAreaInput({
            value: state.output.get(),
            instance: 'PlaygroundTokenizer/output',
        }, c)}<span class="text-textcolor2 text-lg">${state.outputLength.get()} ${c.language.tokens}</span> <span class="text-textcolor2 text-lg">${state.time.get()} ms</span>`
    })
}
