// 원본: reference/src/lib/Playground/PlaygroundImageGen.svelte
import { PLAYGROUND_IMAGE_GEN, PLAYGROUND_IMAGE_GEN_ACTION as A, playgroundImageGenLocalState } from '../../app/actions/Playground/PlaygroundImageGenActions'
import { attr, dep, html, regionId, when } from '../core'
import type { Component } from '../core'
import { Button } from '../UI/GUI/Button'
import { TextAreaInput } from '../UI/GUI/TextAreaInput'

export const PlaygroundImageGen: Component = async (_props, ctx) => {
    return ctx.region(regionId(PLAYGROUND_IMAGE_GEN), [dep.local(PLAYGROUND_IMAGE_GEN)], async (c) => {
        const state = playgroundImageGenLocalState(c.local)
        const img = state.img.get()
        return html`<h2 class="text-4xl text-textcolor my-6 font-black relative">${c.language.imageGeneration}</h2><span class="text-textcolor text-lg">Prompt</span>${await TextAreaInput({
            value: state.prompt.get(), bind: { name: A.setPrompt }, instance: 'PlaygroundImageGen/prompt',
        }, c)}<span class="text-textcolor text-lg">Neg. Prompt</span>${await TextAreaInput({
            value: state.negPrompt.get(), bind: { name: A.setNegPrompt }, instance: 'PlaygroundImageGen/negPrompt',
        }, c)}${when(img, () => html`<span class="text-textcolor text-lg">Generated</span><img${attr('src', img)} class="max-w-full mt-4" alt="Generated"/>`)}${await Button({
            className: 'mt-6',
            onclick: { name: A.run },
            children: state.generating.get() ? html`<div class="loadmove"></div>` : html`Generate`,
        }, c)}`
    })
}
