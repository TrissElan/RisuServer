// 원본: reference/src/lib/Playground/PlaygroundSubtitle.svelte
//
// whisperLocal 선택지와 WebGPU 경고는 제외 기능이라 그리지 않는다.
// 완료 소리·미디어 길이·영상 변환은 동작 쪽 의존과 남은 것으로 돌린다.
import { PLAYGROUND_SUBTITLE, PLAYGROUND_SUBTITLE_ACTION as A, playgroundSubtitleLocalState } from '../../app/actions/Playground/PlaygroundSubtitleActions'
import { LLMFlags } from '../../domain/llm'
import { attr, dep, EMPTY, html, regionId } from '../core'
import type { Component } from '../core'
import { Button } from '../UI/GUI/Button'
import { OptionInput } from '../UI/GUI/OptionInput'
import { SelectInput } from '../UI/GUI/SelectInput'
import { TextAreaInput } from '../UI/GUI/TextAreaInput'
import { TextInput } from '../UI/GUI/TextInput'

export const PlaygroundSubtitle: Component = async (_props, ctx) => {
    return ctx.region(regionId(PLAYGROUND_SUBTITLE), [dep.local(PLAYGROUND_SUBTITLE), dep.dbField('aiModel'), dep.dbField('useStreaming')], async (c) => {
        const db = c.getDatabase()!
        const state = playgroundSubtitleLocalState(c.local, db.language)
        const mode = state.mode.get()
        const modelInfo = c.services.getModelInfo(db.aiModel)
        const outputText = state.outputText.get()
        const fileB64 = state.fileB64.get()
        const vttB64 = state.vttB64.get()
        const options = html`${await OptionInput({ value: 'llm', bound: mode === 'llm', children: html`LLM` }, c)} ${await OptionInput({ value: 'whisper', bound: mode === 'whisper', children: html`Whisper` }, c)}`
        const output = !outputText
            ? await Button({ className: 'mt-4', onclick: { name: A.run }, children: html`${c.language.run}` }, c)
            : vttB64 && fileB64
                ? html`<details class="mt-4"><pre>${outputText}</pre></details>`
                : html`<pre>${outputText}</pre>`
        const result = vttB64 && fileB64 ? html`<div class="mt-4"><video controls${attr('src', fileB64)} class="w-full"><track${attr('default', true, true)} kind="captions"${attr('src', vttB64)} srclang="en"></video></div><span class="text-textcolor text-lg mt-4">${c.language.download}</span>${await Button({
            className: 'mt-4', onclick: { name: A.reset }, children: html`${c.language.reset}`,
        }, c)}${await Button({ className: 'mt-4', onclick: { name: A.download }, children: html`${c.language.download}` }, c)}` : EMPTY
        const warning1 = !(modelInfo.flags.includes(LLMFlags.hasAudioInput) && modelInfo.flags.includes(LLMFlags.hasVideoInput)) && mode === 'llm'
            ? html`<span class="text-draculared text-lg mt-4">${c.language.subtitlesWarning1}</span>`
            : EMPTY
        const warning2 = !(modelInfo.flags.includes(LLMFlags.hasStreaming) && db.useStreaming)
            ? html`<span class="text-draculared text-lg mt-4">${c.language.subtitlesWarning2}</span>`
            : EMPTY
        return html`<h2 class="text-4xl text-textcolor my-6 font-black relative">${c.language.subtitles}</h2> ${EMPTY} <span class="text-textcolor text-lg mt-4">${c.language.destinationLanguage}</span> ${await TextInput({
            value: state.selLang.get(), bind: { name: A.setSelLang },
        }, c)} <span class="text-textcolor text-lg mt-4">${c.language.prompt}</span> ${await TextAreaInput({
            value: state.prompt.get(), bind: { name: A.setPrompt }, instance: 'PlaygroundSubtitle/prompt',
        }, c)} <span class="text-textcolor text-lg mt-4">${c.language.type}</span> ${await SelectInput({
            value: mode, bind: { name: A.setMode }, children: options,
        }, c)} ${warning1} ${warning2} ${EMPTY} ${output} ${result}`
    })
}
