// 원본: reference/src/lib/Setting/Pages/OtherBotSettings.svelte:268-959 중 그림 생성 칸(공급자 고르기와 NovelAI·WaveSpeed 를 뺀 공급자별 칸)
//
// 옮긴 방식
// - 원본 `{#if !isTauri}` 안내 글은 Node 서버판의 동작(isTauri 거짓)을 따라 늘 그린다.
// - 공급자 고르기 select 의 'ComfyUI (Legacy)' 선택지는 원본처럼 지금 공급자가 'comfy' 일 때만 있다.
// - ComfyUI 워크플로 올리기 단추의 onclick 은 동작 importComfyWorkflow 이다.
import { OTHER_BOT_SETTINGS_ACTION as A } from '../../../../app/actions/Setting/Pages/OtherBot/otherBotSettingsModel'
import { act, html, icon } from '../../../core'
import type { Html } from '../../../core'
import { Help } from '../../../Others/Help'
import { TextAreaInput } from '../../../UI/GUI/TextAreaInput'
import { NovelAIImage } from './NovelAIImage'
import { WavespeedImage } from './WavespeedImage'
import { accordion, createWidgets, field, label } from './common'
import type { OtherBotEnv } from './common'

// 원본 268-959행
export async function imageGenerationSection(env: OtherBotEnv): Promise<Html> {
    return accordion(env, 'OtherBotSettings/imageGeneration', env.ctx.language.imageGeneration, () => imageGenerationBody(env))
}

async function imageGenerationBody(env: OtherBotEnv): Promise<Html> {
    const { ctx, db } = env
    const language = ctx.language
    const w = createWidgets(env)
    const parts: Html[] = []
    const push = (...items: (Html | string)[]) => { parts.push(html`${items}`) }
    const help = (key: Parameters<typeof Help>[0]['key']) => Help({ key }, ctx)
    const provider = db.sdProvider

    // 원본 270-287행
    push(label('text-textcolor mt-2', html`${language.imageGeneration} ${language.provider} ${await help('sdProvider')}`))
    push(await w.select(['sdProvider'], [
        ['', 'None'],
        ['webui', 'Stable Diffusion WebUI'],
        ['novelai', 'Novel AI'],
        ['dalle', 'Dall-E'],
        ['stability', 'Stability API'],
        ['fal', 'Fal.ai'],
        ['comfyui', 'ComfyUI'],
        ['Imagen', 'Imagen'],
        ['openai-compat', 'OpenAI Compatible'],
        ['wavespeed', 'WaveSpeedAI'],
        // Legacy
        ...(provider === 'comfy' ? [['comfy', 'ComfyUI (Legacy)'] as const] : []),
    ], 'mt-2 mb-4'))

    // 원본 289-321행
    if (provider === 'webui') {
        push(label('text-draculared text-xs mb-2', 'You must use WebUI with --api flag'))
        push(label('text-draculared text-xs mb-2', 'You must use WebUI without agpl license or use unmodified version with agpl license to observe the contents of the agpl license.'))
        push(label('text-draculared text-xs mb-2', 'You are using web version. you must use ngrok or other tunnels to use your local webui.'))
        push(label('text-textcolor mt-2', `WebUI ${language.providerURL}`))
        push(await w.text(['webUiUrl'], { size: 'sm', marginBottom: true, placeholder: 'https://...' }))
        push(label('text-textcolor', 'Steps'), await w.number(['sdSteps'], { size: 'sm', marginBottom: true, min: 0, max: 100 }))
        push(label('text-textcolor', 'CFG Scale'), await w.number(['sdCFG'], { size: 'sm', marginBottom: true, min: 0, max: 20 }))
        push(label('text-textcolor', 'Width'), await w.number(['sdConfig', 'width'], { size: 'sm', marginBottom: true, min: 0, max: 2048 }))
        push(label('text-textcolor', 'Height'), await w.number(['sdConfig', 'height'], { size: 'sm', marginBottom: true, min: 0, max: 2048 }))
        push(label('text-textcolor', 'Sampler'), await w.text(['sdConfig', 'sampler_name'], { size: 'sm', marginBottom: true }))
        push(html`<div class="flex items-center mt-2">${await w.check(['sdConfig', 'enable_hr'], { name: 'Enable Hires' })}</div>`)
        if (db.sdConfig.enable_hr === true) {
            push(label('text-textcolor', 'denoising_strength'), await w.number(['sdConfig', 'denoising_strength'], { size: 'sm', marginBottom: true, min: 0, max: 10 }))
            push(label('text-textcolor', 'hr_scale'), await w.number(['sdConfig', 'hr_scale'], { size: 'sm', marginBottom: true, min: 0, max: 10 }))
            push(label('text-textcolor', 'Upscaler'), await w.text(['sdConfig', 'hr_upscaler'], { size: 'sm', marginBottom: true }))
        }
    }

    // 원본 323-652행
    if (provider === 'novelai') {
        push(await NovelAIImage(env))
    }

    // 원본 656-666행
    if (provider === 'dalle') {
        push(label('text-textcolor', 'OpenAI API Key'), await w.text(['openAIKey'], { size: 'sm', marginBottom: true, placeholder: 'sk-...' }))
        push(label('text-textcolor mt-4', 'Dall-E Quality'), await w.select(['dallEQuality'], [['standard', 'Standard'], ['hd', 'HD']], 'mt-2 mb-4'))
    }

    // 원본 668-703행
    if (provider === 'stability') {
        push(label('text-textcolor', 'Stability API Key'), await w.text(['stabilityKey'], { size: 'sm', marginBottom: true, placeholder: '...' }))
        push(label('text-textcolor', 'Stability Model'), await w.select(['stabilityModel'], [['ultra', 'SD Ultra'], ['core', 'SD Core'], ['sd3-large', 'SD3 Large'], ['sd3-medium', 'SD3 Medium']], 'mt-2 mb-4'))
        if (db.stabilityModel === 'core') {
            push(label('text-textcolor', 'SD Core Style'), await w.select(['stabllityStyle'], [
                ['', 'Unspecified'], ['3d-model', '3D Model'], ['analog-film', 'Analog Film'], ['anime', 'Anime'], ['cinematic', 'Cinematic'],
                ['comic-book', 'Comic Book'], ['digital-art', 'Digital Art'], ['enhance', 'Enhance'], ['fantasy-art', 'Fantasy Art'], ['isometric', 'Isometric'],
                ['line-art', 'Line Art'], ['low-poly', 'Low Poly'], ['modeling-compound', 'Modeling Compound'], ['neon-punk', 'Neon Punk'], ['origami', 'Origami'],
                ['photographic', 'Photographic'], ['pixel-art', 'Pixel Art'], ['tile-texture', 'Tile Texture'],
            ], 'mt-2 mb-4'))
        }
    }

    // 원본 705-717행
    if (provider === 'comfyui') {
        push(label('text-textcolor mt-2', `ComfyUI ${language.providerURL}`))
        push(await w.text(['comfyUiUrl'], { size: 'sm', marginBottom: true, placeholder: 'http://127.0.0.1:8188' }))
        push(label('text-textcolor', html`${language.comfyWorkflow} ${await help('comfyWorkflow')}`))
        push(await TextAreaInput({ size: 'sm', fullwidth: true, height: '32', value: db.comfyConfig.workflow, bind: field(['comfyConfig', 'workflow']), instance: 'comfyWorkflow' }, ctx))
        push(html`<div class="mt-2 mb-4 flex items-center"><button class="text-textcolor2 hover:text-green-500 cursor-pointer"${act({ name: A.importComfyWorkflow })}>${icon('HardDriveUploadIcon', { size: 24 })}</button></div>`)
        push(label('text-textcolor', 'Timeout (sec)'), await w.number(['comfyConfig', 'timeout'], { size: 'sm', marginBottom: true, min: 1, max: 120 }))
    }

    // 원본 719-739행
    if (provider === 'comfy') {
        push(label('text-draculared text-xs mb-2', 'The first image generated by the prompt will be selected. '))
        push(label('text-draculared text-xs mb-2', '"Please run comfyUI with --enable-cors-header."'))
        push(label('text-textcolor mt-2', `ComfyUI ${language.providerURL}`))
        push(await w.text(['comfyUiUrl'], { size: 'sm', marginBottom: true, placeholder: 'http://127.0.0.1:8188' }))
        push(label('text-textcolor', 'Workflow'), await w.text(['comfyConfig', 'workflow'], { size: 'sm', marginBottom: true, placeholder: 'valid ComfyUI API json (Enable Dev mode Options in ComfyUI)' }))
        push(label('text-textcolor', 'Positive Text Node: ID'), await w.text(['comfyConfig', 'posNodeID'], { size: 'sm', marginBottom: true, placeholder: 'eg. 1, 3, etc' }))
        push(label('text-textcolor', 'Positive Text Node: Input Field Name'), await w.text(['comfyConfig', 'posInputName'], { size: 'sm', marginBottom: true, placeholder: 'eg. text' }))
        push(label('text-textcolor', 'Negative Text Node: ID'), await w.text(['comfyConfig', 'negNodeID'], { size: 'sm', marginBottom: true, placeholder: 'eg. 1, 3, etc' }))
        push(label('text-textcolor', 'Positive Text Node: Input Field Name'), await w.text(['comfyConfig', 'negInputName'], { size: 'sm', marginBottom: true, placeholder: 'eg. text' }))
        push(label('text-textcolor', 'Timeout (sec)'), await w.number(['comfyConfig', 'timeout'], { size: 'sm', marginBottom: true, min: 1, max: 120 }))
    }

    // 원본 741-767행
    if (provider === 'fal') {
        push(label('text-textcolor', 'Fal.ai API Key'), await w.text(['falToken'], { size: 'sm', marginBottom: true, placeholder: '...' }))
        push(label('text-textcolor mt-4', 'Width'), await w.number(['sdConfig', 'width'], { size: 'sm', marginBottom: true, min: 0, max: 2048 }))
        push(label('text-textcolor mt-4', 'Height'), await w.number(['sdConfig', 'height'], { size: 'sm', marginBottom: true, min: 0, max: 2048 }))
        push(label('text-textcolor mt-4', 'Model'), await w.select(['falModel'], [
            ['fal-ai/flux/dev', 'Flux[Dev]'], ['fal-ai/flux-lora', 'Flux[Dev] with Lora'], ['fal-ai/flux-pro', 'Flux[Pro]'], ['fal-ai/flux/schnell', 'Flux[Schnell]'],
        ], 'mt-2'))
        if (db.falModel === 'fal-ai/flux-lora') {
            push(label('text-textcolor mt-4', html`Lora Model URL ${await help('urllora')}`), await w.text(['falLora'], { size: 'sm', marginBottom: true }))
            push(label('text-textcolor mt-4', 'Lora Weight'), await w.slider(['falLoraScale'], { fixed: 2, min: 0, max: 2, step: 0.01 }))
        }
    }

    // 원본 769-804행
    if (provider === 'Imagen') {
        push(label('text-textcolor mt-2', 'GoogleAI API Key'), await w.text(['google', 'accessToken'], { marginBottom: true, size: 'sm', placeholder: '...', hideText: db.hideApiKey }))
        push(label('text-textcolor', 'Model'), await w.select(['ImagenModel'], [
            ['imagen-4.0-generate-001', 'Imagen 4'], ['imagen-4.0-ultra-generate-001', 'Imagen 4 Ultra'], ['imagen-4.0-fast-generate-001', 'Imagen 4 Fast'], ['imagen-3.0-generate-002', 'Imagen 3.0'],
        ], 'mb-4'))
        if (db.ImagenModel === 'imagen-4.0-generate-001' || db.ImagenModel === 'imagen-4.0-ultra-generate-001') {
            push(label('text-textcolor', 'Image size'), await w.select(['ImagenImageSize'], [['1K', '1K'], ['2K', '2K']], 'mb-4'))
        }
        push(label('text-textcolor', 'Aspect ratio'), await w.select(['ImagenAspectRatio'], [['1:1', '1:1'], ['3:4', '3:4'], ['4:3', '4:3'], ['9:16', '9:16'], ['16:9', '16:9']], 'mb-4'))
        push(label('text-textcolor', 'Person generation'), await w.select(['ImagenPersonGeneration'], [['allow_all', 'Allow all'], ['allow_adult', 'Allow adult'], ['dont_allow', "Don't allow"]], 'mb-4'))
    }

    // 원본 806-832행
    if (provider === 'openai-compat') {
        push(label('text-textcolor mt-2', 'API URL'), await w.text(['openaiCompatImage', 'url'], { size: 'sm', marginBottom: true, placeholder: 'https://api.example.com/v1/images/generations' }))
        push(label('text-textcolor', 'API Key'), await w.text(['openaiCompatImage', 'key'], { size: 'sm', marginBottom: true, placeholder: 'sk-...', hideText: db.hideApiKey }))
        push(label('text-textcolor', 'Model'), await w.text(['openaiCompatImage', 'model'], { size: 'sm', marginBottom: true, placeholder: 'dall-e-3' }))
        push(label('text-textcolor', 'Image Size'), await w.select(['openaiCompatImage', 'size'], [
            ['1024x1024', '1024x1024'], ['1536x1024', '1536x1024'], ['1024x1536', '1024x1536'], ['512x512', '512x512'], ['256x256', '256x256'],
        ], 'mb-4'))
        push(label('text-textcolor', 'Quality'), await w.select(['openaiCompatImage', 'quality'], [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High']], 'mb-4'))
    }

    // 원본 834-957행
    if (provider === 'wavespeed') {
        push(await WavespeedImage(env))
    }
    return html`${parts}`
}

