// 원본: reference/src/lib/Playground/PlaygroundImageTrans.svelte
//
// <style> 블록이 있다. 범위 class 는 공통 생성 작업이 맡는다.
// canvas 의 포인터 선택·그리기·합성은 현재 브라우저 규약에 없어 속성을 만들지 않는다(보고의 남은 것).
import { PLAYGROUND_IMAGE_TRANS, PLAYGROUND_IMAGE_TRANS_ACTION as A, playgroundImageTransLocalState } from '../../app/actions/Playground/PlaygroundImageTransActions'
import { attr, classAttr, dep, EMPTY, html, regionId } from '../core'
import type { Component } from '../core'
import { Button } from '../UI/GUI/Button'
import { NumberInput } from '../UI/GUI/NumberInput'
import { SelectInput } from '../UI/GUI/SelectInput'
import { TextAreaInput } from '../UI/GUI/TextAreaInput'
import { TextInput } from '../UI/GUI/TextInput'

export const PlaygroundImageTrans: Component = async (_props, ctx) => {
    return ctx.region(regionId(PLAYGROUND_IMAGE_TRANS), [dep.local(PLAYGROUND_IMAGE_TRANS)], async (c) => {
        const state = playgroundImageTransLocalState(c.local)
        const mode = state.mode.get()
        const loading = state.loading.get()
        const size = state.imageSize.get()
        const selectFile = mode === 'manual'
            ? await Button({ className: 'mt-4', onclick: { name: A.selectFile }, children: html`${c.language.image}` }, c)
            : EMPTY
        const output = state.output.get()
        const outputEditor = output
            ? html`<span class="text-textcolor text-lg mt-4">JSON</span> ${await TextAreaInput({
                value: output, bind: { name: A.setOutput }, className: 'overflow-x-auto', instance: 'PlaygroundImageTrans/output',
            }, c)}`
            : EMPTY
        return html`${await SelectInput({
            value: mode,
            className: 'w-1/2',
            bind: { name: A.setMode },
            children: html`<option value="auto"${attr('selected', mode === 'auto', true)}>auto</option> <option value="manual"${attr('selected', mode === 'manual', true)}>manual</option>`,
        }, c)} <span class="text-textcolor text-lg mt-4">${c.language.destinationLanguage}</span> ${await TextInput({
            value: state.selLang.get(), bind: { name: A.setSelLang },
        }, c)} <span class="text-textcolor text-lg mt-4">${c.language.prompt}</span> ${await TextAreaInput({
            value: state.prompt.get(), bind: { name: A.setPrompt }, instance: 'PlaygroundImageTrans/prompt',
        }, c)} <span class="text-textcolor text-lg mt-4">${c.language.font}</span> ${await TextInput({
            value: state.fontFamily.get(), bind: { name: A.setFontFamily },
        }, c)} <span class="text-textcolor text-lg mt-4">fontSize</span> ${await NumberInput({
            value: state.fontSize.get(), bind: { name: A.setFontSize },
        }, c)} ${selectFile} ${await Button({
            className: 'mt-4', onclick: { name: A.imageTranslate }, children: loading ? html`loading` : html`${c.language.imageTranslation}`,
        }, c)} ${outputEditor} <div class="relative mt-2"><canvas${classAttr('', { 'blur-effect': loading && mode === 'auto' })}${attr('width', size?.width)}${attr('height', size?.height)}></canvas> <div${classAttr('absolute top-0 left-0 w-0 h-0 pointer-events-none z-10 opacity-50 bg-blue-500', { 'backdrop-blur': loading && mode === 'manual' })}></div></div>`
    })
}
