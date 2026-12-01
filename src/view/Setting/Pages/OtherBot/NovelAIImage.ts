// 원본: reference/src/lib/Setting/Pages/OtherBotSettings.svelte:323-652 (그림 생성 공급자 'novelai' 의 칸)
//
// 옮긴 방식
// - {#await getCharImage(...)} 는 서버가 기다렸다가 then 쪽 마크업을 그린다(ctx.services.getCharImage). 받는 동안의 'Uploading Image..' 칸은 그리지 않는다.
// - 'Information Extracted' 의 <OptionInput value={숫자}> 는 숫자 그대로 값을 단다. 고른 값은 지금 InfoExtracted 와 같은 option 이다.
// - vibe 모델 select 의 bind:value 와 onchange 는 SelectInput 이 함께 달 수 없어(src/view/UI/GUI/SelectInput.ts) 동작 setVibeModel 하나가 둘을 한다.
// - reference_strength_multiple[0] 은 원본처럼 배열의 첫 값을 읽는다. 배열이 없으면 원본은 그리다 오류가 난다. 서버판은 값이 없는 칸(슬라이더의 '끔')으로 그린다.
import { OTHER_BOT_SETTINGS_ACTION as A } from '../../../../app/actions/Setting/Pages/OtherBot/otherBotSettingsModel'
import { act, attr, html } from '../../../core'
import type { Html, ViewContext } from '../../../core'
import { OptionInput } from '../../../UI/GUI/OptionInput'
import { SelectInput } from '../../../UI/GUI/SelectInput'
import { SliderInput } from '../../../UI/GUI/SliderInput'
import { createWidgets, field, label, options } from './common'
import type { OtherBotEnv } from './common'

const UPLOAD_BOX = 'rounded-md h-20 w-20 shadow-lg bg-textcolor2 cursor-pointer hover:text-green-500 flex items-center justify-center'
const PREVIEW_IMG = 'rounded-md h-40 shadow-lg bg-textcolor2 cursor-pointer hover:text-green-500'
const DELETE_BUTTON = 'absolute top-2 right-2 bg-red-500 hover:bg-red-700 text-white font-bold py-1 px-2 rounded-sm'

// 원본 {#await getCharImage(id, 'plain')}{:then im}<img src={im} ...>
async function savedImage(ctx: ViewContext, id: string): Promise<Html> {
    const im = await ctx.services.getCharImage(id, 'plain')
    return html`<img${attr('src', im)} class="${PREVIEW_IMG}" alt="Base Preview">`
}

// 원본 398-469행
async function vibeBlock(env: OtherBotEnv): Promise<Html> {
    const { ctx, db } = env
    const config = db.NAIImgConfig
    const vibe = config.vibe_data
    const upload = !vibe || !vibe.thumbnail
        ? html`<div class="${UPLOAD_BOX}"><span class="text-sm">Upload<br>Vibe</span></div>`
        : html`<img${attr('src', vibe.thumbnail)} alt="Vibe Preview" class="${PREVIEW_IMG}">`
    const head = html`<div class="relative"><button class="mb-4"${act({ name: A.uploadVibe })}>${upload}</button>${vibe ? html`<button${act({ name: A.deleteVibe })} class="${DELETE_BUTTON}">Delete</button>` : ''}</div>`
    if (!vibe) {
        return head
    }

    // 원본 473-498행
    const encodings = vibe.encodings as Record<string, Record<string, { params: { information_extracted: number } }> | undefined> | undefined
    const modelOptions: [string, string][] = []
    if (encodings?.v4full) modelOptions.push(['v4full', 'nai-diffusion-4-full'])
    if (encodings?.v4curated) modelOptions.push(['v4curated', 'nai-diffusion-4-curated'])
    if (encodings?.['v4-5full']) modelOptions.push(['v4-5full', 'nai-diffusion-4-5-full'])
    if (encodings?.['v4-5curated']) modelOptions.push(['v4-5curated', 'nai-diffusion-4-5-curated'])
    const modelSelect = await SelectInput({
        className: 'mb-2',
        value: config.vibe_model_selection as string,
        bind: { name: A.setVibeModel },
        children: await options(env, modelOptions, config.vibe_model_selection),
    }, ctx)

    // 원본 500-507행
    const selection = config.vibe_model_selection
    const infoOptions: Html[] = []
    if (selection && vibe.encodings[selection]) {
        for (const value of Object.values(vibe.encodings[selection])) {
            const v = value.params.information_extracted
            infoOptions.push(await OptionInput({ value: v, bound: v === config.InfoExtracted, children: html`${v}` }, ctx))
        }
    }
    const infoSelect = await SelectInput({ className: 'mb-2', value: config.InfoExtracted, bind: { name: A.setVibeInfoExtracted }, children: html`${infoOptions}` }, ctx)

    // 원본 509-510행
    const strength = await SliderInput({
        marginBottom: true, min: 0, max: 1, step: 0.1, fixed: 2,
        value: config.reference_strength_multiple?.[0], bind: field(['NAIImgConfig', 'reference_strength_multiple', 0]),
    }, ctx)

    return html`${head}${label('text-textcolor', 'Vibe Model')}${modelSelect}${label('text-textcolor', 'Information Extracted')}${infoSelect}${label('text-textcolor', 'Reference Strength Multiple')}${strength}`
}

// 원본 517-568행(캐릭터 참조)과 600-642행(I2I)이 같은 모양이다. 두 자리의 class 만 다르다.
async function imagePicker(env: OtherBotEnv, id: string | undefined, classes: { button: string }, upload: string, remove: string): Promise<Html> {
    const inner = !id || id === '' ? html`<div class="${UPLOAD_BOX}"><span class="text-sm">Upload<br>Image</span></div>` : await savedImage(env.ctx, id)
    const del = id && id !== '' ? html`<button${act({ name: remove })} class="${DELETE_BUTTON}">Delete</button>` : ''
    return html`<div class="relative"><button class="${classes.button}"${act({ name: upload })}>${inner}</button>${del}</div>`
}

export async function NovelAIImage(env: OtherBotEnv): Promise<Html> {
    const { ctx, db } = env
    const language = ctx.language
    const w = createWidgets(env)
    const config = db.NAIImgConfig
    const model = db.NAIImgModel
    const parts: Html[] = []
    const push = (...items: (Html | string)[]) => { parts.push(html`${items}`) }
    const is45 = model === 'nai-diffusion-4-5-full' || model === 'nai-diffusion-4-5-curated'

    // 원본 324-327행
    push(label('text-textcolor mt-2', `Novel AI ${language.providerURL}`), await w.text(['NAIImgUrl'], { size: 'sm', marginBottom: true, placeholder: 'https://image.novelai.net' }))
    push(label('text-textcolor', 'API Key'), await w.text(['NAIApiKey'], { size: 'sm', marginBottom: true, placeholder: 'pst-...' }))

    // 원본 329-340행
    push(label('text-textcolor', 'Model'), await w.select(['NAIImgModel'], [
        ['nai-diffusion-5-full', 'nai-diffusion-5-full'],
        ['nai-diffusion-5-full-medium', 'nai-diffusion-5-full-medium'],
        ['nai-diffusion-5-curated', 'nai-diffusion-5-curated'],
        ['nai-diffusion-4-5-full', 'nai-diffusion-4-5-full'],
        ['nai-diffusion-4-5-curated', 'nai-diffusion-4-5-curated'],
        ['nai-diffusion-4-full', 'nai-diffusion-4-full'],
        ['nai-diffusion-4-curated-preview', 'nai-diffusion-4-curated-preview'],
        ['nai-diffusion-3', 'nai-diffusion-3'],
        ['nai-diffusion-furry-3', 'nai-diffusion-furry-3'],
    ], 'mb-4'))

    // 원본 342-346행
    push(label('text-textcolor', 'Width'), await w.number(['NAIImgConfig', 'width'], { size: 'sm', marginBottom: true, min: 0, max: 2048 }))
    push(label('text-textcolor', 'Height'), await w.number(['NAIImgConfig', 'height'], { size: 'sm', marginBottom: true, min: 0, max: 2048 }))
    push(label('text-textcolor', 'Sampler'))

    // 원본 348-370행
    if (model === 'nai-diffusion-4-full' || model === 'nai-diffusion-4-curated-preview' || model === 'nai-diffusion-4-5-full' || model === 'nai-diffusion-4-5-curated') {
        push(await w.select(['NAIImgConfig', 'sampler'], [
            ['k_euler_ancestral', 'Euler Ancestral'], ['k_dpmpp_2s_ancestral', 'DPM++ 2S Ancestral'], ['k_dpmpp_2m_sde', 'DPM++ 2M SDE'],
            ['k_euler', 'Euler'], ['k_dpmpp_2m', 'DPM++ 2M'], ['k_dpmpp_sde', 'DPM++ SDE'],
        ], 'mb-4'))
    } else {
        push(await w.select(['NAIImgConfig', 'sampler'], [
            ['k_euler_ancestral', 'Euler Ancestral'], ['k_dpmpp_2s_ancestral', 'DPM++ 2S Ancestral'], ['k_dpmpp_sde', 'DPM++ SDE'],
            ['k_euler', 'Euler'], ['k_dpmpp_2m', 'DPM++ 2M'], ['k_dpmpp_2s', 'DPM++ 2S'], ['ddim_v3', 'DDIM'],
        ], 'mb-4'))
    }

    // 원본 372-385행
    push(label('text-textcolor', 'Noise Schedule'), await w.select(['NAIImgConfig', 'noise_schedule'], [
        ['native', 'native'], ['karras', 'karras'], ['exponential', 'exponential'], ['polyexponential', 'polyexponential'],
    ], 'mb-4'))
    push(label('text-textcolor', 'steps'), await w.number(['NAIImgConfig', 'steps'], { size: 'sm', marginBottom: true, min: 0, max: 2048 }))
    push(label('text-textcolor', 'CFG scale'), await w.number(['NAIImgConfig', 'scale'], { size: 'sm', marginBottom: true, min: 0, max: 2048 }))
    push(label('text-textcolor', 'CFG rescale'), await w.number(['NAIImgConfig', 'cfg_rescale'], { size: 'sm', marginBottom: true, min: 0, max: 1 }))

    // 원본 387-394행
    push(label('text-textcolor', 'Image Reference'), await w.select(['NAIImgConfig', 'reference_mode'], [
        ['', 'None'],
        ['vibe', 'Vibe Trasfer'],
        ...(is45 ? [['character', 'Character Reference'] as const] : []),
    ], 'mb-4'))

    // 원본 396-512행
    if (config.reference_mode === 'vibe') {
        push(await vibeBlock(env))
    }

    // 원본 514-568행
    if (config.reference_mode === 'character' && is45) {
        push(await imagePicker(env, config.character_image, { button: 'mb-2' }, A.uploadNaiCharacterImage, A.deleteNaiCharacterImage))
        push(html`<span class="text-textcolor2 text-xs mb-2 block">Leave blank to use the character's default image.</span>`)
        push(await w.check(['NAIImgConfig', 'style_aware'], { className: 'mb-4', name: 'Style Aware' }))
    }

    // 원본 573-595행
    if ((model === 'nai-diffusion-3' || model === 'nai-diffusion-furry-3' || model === 'nai-diffusion-2') && config.sampler !== 'ddim_v3') {
        push(await w.check(['NAIImgConfig', 'sm'], { name: 'Use SMEA' }))
    }
    if (model === 'nai-diffusion-3' && config.sampler !== 'ddim_v3') {
        push(await w.check(['NAIImgConfig', 'sm_dyn'], { name: 'Use DYN' }))
    }
    if (model === 'nai-diffusion-4-5-full' || model === 'nai-diffusion-4-5-curated' || model === 'nai-diffusion-4-full' || model === 'nai-diffusion-4-curated-preview'
        || model === 'nai-diffusion-3' || model === 'nai-diffusion-furry-3') {
        push(await w.check(['NAIImgConfig', 'variety_plus'], { name: 'Variety+' }))
    }
    if (model === 'nai-diffusion-3' || model === 'nai-diffusion-furry-3' || model === 'nai-diffusion-2') {
        push(await w.check(['NAIImgConfig', 'decrisp'], { name: 'Decrisp' }))
    }
    if (model === 'nai-diffusion-4-full' || model === 'nai-diffusion-4-curated-preview') {
        push(await w.check(['NAIImgConfig', 'legacy_uc'], { name: 'Use legacy uc' }))
    }

    // 원본 597-651행
    push(await w.check(['NAII2I'], { className: 'mt-4 mb-4', name: 'Enable I2I' }))
    if (db.NAII2I) {
        push(await imagePicker(env, config.image, { button: 'mb-2' }, A.uploadNaiImage, A.deleteNaiImage))
        push(html`<span class="text-textcolor2 text-xs block">Leave blank to use the character's default image.</span>`)
        push(label('text-textcolor mt-2', 'Strength'), await w.slider(['NAIImgConfig', 'strength'], { min: 0, max: 0.99, step: 0.01, fixed: 2 }))
        push(label('text-textcolor mt-2', 'Noise'), await w.slider(['NAIImgConfig', 'noise'], { min: 0, max: 0.99, step: 0.01, fixed: 2 }))
    }
    return html`${parts}`
}
