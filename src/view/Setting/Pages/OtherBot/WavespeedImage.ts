// 원본: reference/src/lib/Setting/Pages/OtherBotSettings.svelte:834-957 (그림 생성 공급자 'wavespeed' 의 칸)과 96-238행의 도우미(getModelDisplayName, getFilteredModels)
//
// 옮긴 방식
// - 원본의 $state wavespeedModels, isWavespeedLoading, wavespeedSearchQuery, wavespeedLoras 는 이 쪽의 지역 상태이다(otherBotSettingsModel.ts).
// - 모델 select 의 bind:value 와 onchange(handleModelChange)는 동작 setWavespeedModel 하나가 둘을 한다(SelectInput 이 함께 달 수 없다).
// - LoRA 칸의 bind:value 는 동작 setWavespeedLoraPath, setWavespeedLoraScale 이다. 원본 $effect(227-237행)가 하던 DB 쓰기는 그 동작이 한다.
// - {#await getCharImage(...)} 는 서버가 기다렸다가 then 쪽 마크업을 그린다(받는 동안의 'Uploading Image..' 칸은 그리지 않는다).
import { OTHER_BOT_SETTINGS_ACTION as A } from '../../../../app/actions/Setting/Pages/OtherBot/otherBotSettingsModel'
import type { WavespeedModel } from '../../../../app/actions/Setting/Pages/OtherBot/otherBotSettingsModel'
import { act, attr, html } from '../../../core'
import type { Html } from '../../../core'
import { OptionInput } from '../../../UI/GUI/OptionInput'
import { SelectInput } from '../../../UI/GUI/SelectInput'
import { SliderInput } from '../../../UI/GUI/SliderInput'
import { TextInput } from '../../../UI/GUI/TextInput'
import { createWidgets, label } from './common'
import type { OtherBotEnv } from './common'

// 원본 208-212행
function getModelDisplayName(model: WavespeedModel): string {
    const imageInputIcon = model.supportsImageInput ? '✓' : '✗'
    const loraIcon = model.supportsLoras ? '✓' : '✗'
    return `${model.name} (price: ${model.base_price}) [${imageInputIcon} Image] [${loraIcon} LoRA]`
}

// 원본 217-225행
function getFilteredModels(models: readonly WavespeedModel[], query: string): readonly WavespeedModel[] {
    if (query === '') {
        return models
    }
    const searchTerms = query.toLowerCase().trim().split(/\s+/)
    return models.filter((model) => {
        const modelText = (model.name + ' ' + model.model_id).toLowerCase()
        return searchTerms.every((term) => modelText.includes(term))
    })
}

export async function WavespeedImage(env: OtherBotEnv): Promise<Html> {
    const { ctx, db, state } = env
    const w = createWidgets(env)
    const image = db.wavespeedImage
    const models = state.wavespeedModels.get()
    const loading = state.isWavespeedLoading.get()
    const query = state.wavespeedSearchQuery.get()
    const loras = state.wavespeedLoras.get()
    const selectedModel = models.find((m) => m.model_id === image.model)
    const parts: Html[] = []
    const push = (...items: (Html | string)[]) => { parts.push(html`${items}`) }

    // 원본 835-836행
    push(label('text-textcolor', 'API Key'), await w.text(['wavespeedImage', 'key'], { size: 'sm', marginBottom: true, placeholder: 'sk-...', hideText: db.hideApiKey }))

    // 원본 838-863행
    push(label('text-textcolor', 'Model'))
    push(html`<button class="px-3 py-2 bg-darkbutton rounded-md hover:bg-textcolor2 transition-colors disabled:opacity-50"${attr('disabled', loading, true)}${act({ name: A.fetchWavespeedModels })}>${loading ? 'Loading...' : 'Refresh Models'}</button>`)
    push(await TextInput({ value: query, bind: { name: A.setWavespeedSearchQuery }, placeholder: 'Search models...', size: 'sm', marginBottom: true }, ctx))
    const modelOptions: Html[] = [await OptionInput({ value: '', bound: image.model === '', children: html`Select a model...` }, ctx)]
    if (models.length > 0) {
        for (const model of getFilteredModels(models, query)) {
            modelOptions.push(await OptionInput({ value: model.model_id, bound: image.model === model.model_id, children: html`${getModelDisplayName(model)}` }, ctx))
        }
    } else if (image.model) {
        modelOptions.push(await OptionInput({ value: image.model, bound: true, children: html`${image.model}` }, ctx))
    }
    push(await SelectInput({ className: 'mb-4', value: image.model, bind: { name: A.setWavespeedModel }, children: html`${modelOptions}` }, ctx))

    // 원본 865-891행
    push(label('text-textcolor mt-4', 'LoRAs'))
    if (selectedModel?.supportsLoras) {
        for (const [index, lora] of loras.entries()) {
            push(await TextInput({
                size: 'sm', marginBottom: true, marginTop: true, placeholder: `LoRA ${index + 1} URL (optional)`, value: lora.path,
                bind: { name: A.setWavespeedLoraPath, args: { index } },
            }, ctx))
            push(await SliderInput({ marginBottom: true, min: 0, max: 4, step: 0.1, fixed: 1, value: lora.scale, bind: { name: A.setWavespeedLoraScale, args: { index } } }, ctx))
        }
        push(label('text-textcolor2 text-xs mb-2 block', 'Only .safetensors files are supported. Use owner/model-name (Hugging Face) or direct URL (Civitai).'))
    } else {
        push(label('text-textcolor2 text-xs mb-2 block', 'Model does not support LoRA. Or refresh model list to update model status.'))
    }

    // 원본 893-956행
    push(label('text-textcolor', 'Image Reference'))
    if (selectedModel?.supportsImageInput) {
        push(await w.select(['wavespeedImage', 'reference_mode'], [['', 'None'], ['image', 'Upload Image'], ['character', 'Use Character Image']], 'mb-4'))
        if (image.reference_mode === 'image') {
            let inner: Html
            if (!image.reference_image || image.reference_image === '') {
                inner = html`<div class="rounded-md h-20 w-20 shadow-lg bg-textcolor2 cursor-pointer hover:text-green-500 flex items-center justify-center"><span class="text-sm">Upload<br>Image</span></div>`
            } else {
                const im = await ctx.services.getCharImage(image.reference_image, 'plain')
                inner = html`<img${attr('src', im)} class="rounded-md h-40 shadow-lg bg-textcolor2 cursor-pointer hover:text-green-500" alt="Base Preview">`
            }
            const del = image.reference_image && image.reference_image !== ''
                ? html`<button${act({ name: A.deleteWavespeedReference })} class="absolute top-2 right-2 bg-red-500 hover:bg-red-700 text-white font-bold py-1 px-2 rounded-sm">Delete</button>`
                : ''
            push(html`<div class="relative"><button class="mb-2"${act({ name: A.uploadWavespeedReference })}>${inner}</button>${del}</div>`)
        }
        if (image.reference_mode === 'character') {
            push(label('text-textcolor2 text-xs mb-2 block', "Use the character's default image."))
        }
    } else {
        push(label('text-textcolor2 text-xs mb-2 block', 'Model does not support image input. Or refresh model list to update model status.'))
    }
    return html`${parts}`
}

