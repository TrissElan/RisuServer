// 원본: reference/src/lib/Playground/PlaygroundEmbedding.svelte
//
// AGENTS.md 바꾸는 기능 > 임베딩 모델: 모델 select 와 다른 모델·OpenAI 키 칸은 없고 사용자 지정 칸만 늘 그린다.
import { PLAYGROUND_EMBEDDING, PLAYGROUND_EMBEDDING_ACTION as A, playgroundEmbeddingLocalState } from '../../app/actions/Playground/PlaygroundEmbeddingActions'
import { localeUpperCase } from '../../shared/locale'
import { dep, each, html, regionId, when } from '../core'
import type { Component } from '../core'
import { Button } from '../UI/GUI/Button'
import { TextInput } from '../UI/GUI/TextInput'

export const PlaygroundEmbedding: Component = async (_props, ctx) => {
    return ctx.region(regionId(PLAYGROUND_EMBEDDING), [dep.local(PLAYGROUND_EMBEDDING), dep.dbField('hypaCustomSettings')], async (c) => {
        const state = playgroundEmbeddingLocalState(c.local)
        const db = c.getDatabase()!
        const custom = (field: 'url' | 'key' | 'model') => ({ name: A.setCustomSetting, args: { field } })
        const result = state.dataresult.get()
        const dataInputs = await Promise.all(state.data.get().map(async (item, i) => html`${await TextInput({
            value: item, bind: { name: A.setData, args: { index: i } }, size: 'lg', fullwidth: true, marginBottom: true,
        }, c)} `))
        return html`<h2 class="text-4xl text-textcolor my-6 font-black relative">${c.language.embedding}</h2><span class="text-textcolor text-lg">URL</span> ${await TextInput({
            size: 'sm', marginBottom: true, value: db.hypaCustomSettings.url, bind: custom('url'),
        }, c)} <span class="text-textcolor text-lg">Key/Password</span> ${await TextInput({
            size: 'sm', marginBottom: true, value: db.hypaCustomSettings.key, bind: custom('key'),
        }, c)} <span class="text-textcolor text-lg">Request Model</span> ${await TextInput({
            size: 'sm', marginBottom: true, value: db.hypaCustomSettings.model, bind: custom('model'),
        }, c)}<div class="mb-4"></div><span class="text-textcolor text-lg">Query</span> ${await TextInput({
            value: state.query.get(), bind: { name: A.setQuery }, size: 'lg', fullwidth: true,
        }, c)} <span class="text-textcolor text-lg mt-6">Data</span> ${dataInputs}${await Button({
            styled: 'outlined', onclick: { name: A.addData }, children: html`+`,
        }, c)} <span class="text-textcolor text-lg mt-6">Result</span> ${when(result.length === 0, () => html`<span class="text-textcolor2 text-lg">No result</span>`)} ${each(result, ([item, score]) => html`<div class="flex justify-between"><span>${item}</span><span>${score.toFixed(2)}</span></div>`)}${await Button({
            className: 'mt-6 flex justify-center',
            size: 'lg',
            onclick: { name: A.run },
            children: state.running.get() ? html`<div class="loadmove"></div>` : html`${localeUpperCase(c.language.run ?? '', c.clientInfo.language)}`,
        }, c)}`
    })
}
