import type { character } from '../../domain/character'
import type { ImageGenerationOptions } from '../contracts/imagegen'
import { BrowserBuffer } from '../../shared/browserBuffer'
import { setEmotionImage } from './emotion'
import { applyImageOrientation } from './orientation'
import { randomInt } from './randomInt'
import type { ImageGenContext } from './types'
import { processZip } from './unzipImage'

// 원본: reference/src/ts/process/stableDiff.ts:123-391 (sdProvider === 'novelai')
export async function generateNovelAI(ctx: ImageGenContext, genPrompt: string, currentChar: character, neg: string, returnSdData: string, options?: ImageGenerationOptions): Promise<string | false> {
    const db = ctx.db
    const dimensions = applyImageOrientation(db.NAIImgConfig.width, db.NAIImgConfig.height, options?.orientation)

    genPrompt = genPrompt
        .replaceAll('\\(', "♧")
        .replaceAll('\\)', "♤")
        .replaceAll('(', '{')
        .replaceAll(')', '}')
        .replaceAll('♧', '(')
        .replaceAll('♤', ')')

    let reqlist: any = {}

    const commonReq = {
        body: {
            "input": genPrompt,
            "model": db.NAIImgModel,
            "parameters": {
                "params_version": 3,
                "add_original_image": true,
                "cfg_rescale": db.NAIImgConfig.cfg_rescale,
                "controlnet_strength": 1,
                "dynamic_thresholding": db.NAIImgModel.includes('nai-diffusion-3') || db.NAIImgModel.includes('nai-diffusion-furry-3') || db.NAIImgModel.includes('nai-diffusion-2') ? db.NAIImgConfig.decrisp : false,
                "n_samples": 1,
                "width": dimensions.width,
                "height": dimensions.height,
                "sampler": db.NAIImgConfig.sampler,
                "steps": db.NAIImgConfig.steps,
                "scale": db.NAIImgConfig.scale,
                "negative_prompt": neg,
                "sm": db.NAIImgModel.includes('nai-diffusion-3') || db.NAIImgModel.includes('nai-diffusion-furry-3') || db.NAIImgModel.includes('nai-diffusion-2') ? db.NAIImgConfig.sm : undefined,
                "sm_dyn": db.NAIImgModel.includes('nai-diffusion-3') || db.NAIImgModel.includes('nai-diffusion-furry-3') ? db.NAIImgConfig.sm_dyn : undefined,
                "noise_schedule": db.NAIImgConfig.noise_schedule,
                "normalize_reference_strength_multiple": true,
                "ucPreset": 3,
                "uncond_scale": 1,
                "qualityToggle": false,
                "legacy_v3_extend": false,
                "legacy": false,
                //add v4
                "autoSmea": false,
                "use_coords": false,
                "legacy_uc": db.NAIImgConfig.legacy_uc,
                "v4_prompt": {
                    caption: {
                        base_caption: genPrompt,
                        char_captions: []
                    },
                    use_coords: false,
                    use_order: true,
                },
                "v4_negative_prompt": {
                    caption: {
                        base_caption: neg,
                        char_captions: []
                    },
                    legacy_uc: db.NAIImgConfig.legacy_uc,
                },
                "reference_image_multiple": [] as any[],
                "reference_strength_multiple": [] as any[],
                //add reference image
                "image": undefined as any,
                "strength": undefined as any,
                "noise": undefined as any,
                //add additional parameters
                "seed": randomInt(ctx.random, 0, 2 ** 32 - 1),
                "extra_noise_seed": randomInt(ctx.random, 0, 2 ** 32 - 1),
                "prefer_brownian": true,
                "deliberate_euler_ancestral_bug": false,
                "skip_cfg_above_sigma": null as number | null,
                //add character reference
                "director_reference_images": [] as any[],
                "director_reference_descriptions": [] as any[],
                "director_reference_information_extracted": [] as any[],
                "director_reference_strength_values": [] as any[],
            } as any,
        } as any,
        headers: {
            "Authorization": "Bearer " + db.NAIApiKey
        },
        rawResponse: true
    }

    // Add Variety+ option
    if (db.NAIImgConfig.variety_plus) {
        if (db.NAIImgModel.includes('nai-diffusion-4-full') || db.NAIImgModel.includes('nai-diffusion-4-curated')
            || db.NAIImgModel.includes('nai-diffusion-3') || db.NAIImgModel.includes('nai-diffusion-furry-3')) {
            commonReq.body.parameters.skip_cfg_above_sigma = Math.sqrt(db.NAIImgConfig.width * db.NAIImgConfig.height) * 0.01889
        }
        if (db.NAIImgModel.includes('nai-diffusion-4-5-full') || db.NAIImgModel.includes('nai-diffusion-4-5-curated')) {
            commonReq.body.parameters.skip_cfg_above_sigma = Math.sqrt(db.NAIImgConfig.width * db.NAIImgConfig.height) * 0.05766
        }
    }

    // Add vibe reference_image_multiple if exists
    if (db.NAIImgConfig.reference_mode === 'vibe' && db.NAIImgConfig.vibe_data) {
        const vibeData = db.NAIImgConfig.vibe_data
        // Determine which model to use based on vibe_model_selection or fallback to current model
        const modelKey = db.NAIImgConfig.vibe_model_selection ||
            (db.NAIImgModel.includes('nai-diffusion-4-full') ? 'v4full' :
                db.NAIImgModel.includes('nai-diffusion-4-curated') ? 'v4curated' :
                    db.NAIImgModel.includes('nai-diffusion-4-5-full') ? 'v4-5full' :
                        db.NAIImgModel.includes('nai-diffusion-4-5-curated') ? 'v4-5curated' : null)

        if (modelKey && vibeData.encodings && vibeData.encodings[modelKey]) {
            // Initialize arrays if they don't exist
            if (!commonReq.body.parameters.reference_image_multiple) {
                commonReq.body.parameters.reference_image_multiple = []
            }
            if (!commonReq.body.parameters.reference_strength_multiple) {
                commonReq.body.parameters.reference_strength_multiple = []
            }

            // Use selected encoding or first available
            const encodingKey = db.NAIImgConfig.vibe_model_selection ?
                Object.keys(vibeData.encodings[modelKey]).find(key =>
                    vibeData.encodings[modelKey][key].params.information_extracted ===
                    (db.NAIImgConfig.InfoExtracted || 1)) :
                Object.keys(vibeData.encodings[modelKey])[0]

            if (encodingKey) {
                const encoding = vibeData.encodings[modelKey][encodingKey].encoding
                // Add encoding to the array
                commonReq.body.parameters.reference_image_multiple.push(encoding)

                // Add reference_strength_multiple if it exists
                const strength = db.NAIImgConfig.reference_strength_multiple &&
                    db.NAIImgConfig.reference_strength_multiple.length > 0 ?
                    db.NAIImgConfig.reference_strength_multiple[0] : 0.5
                commonReq.body.parameters.reference_strength_multiple.push(strength)
            }
        }
    }

    if (db.NAIImgConfig.reference_mode === 'character' &&
        (db.NAIImgModel.includes('nai-diffusion-4-5-full') || db.NAIImgModel.includes('nai-diffusion-4-5-curated'))
    ) {
        let base64img = ''
        if (!db.NAIImgConfig.character_image || db.NAIImgConfig.character_image === '') {
            const charimg = currentChar.image
            const img = await ctx.readImage(charimg as string)
            if (img) {
                base64img = BrowserBuffer.from(img).toString('base64')
            }
        }
        else {
            base64img = db.NAIImgConfig.character_base64image
        }

        // 원본은 canvas 로 1472x1472 검은 바탕에 맞춰 그린다(272-304줄). 그릴 수 없는 그림이면 원본은 끝나지 않는다(AGENTS.md "고치는 원본 결함").
        // 서버판은 오류로 알리고 끝낸다.
        // sharp 어댑터는 Node 의 Buffer 나 Uint8Array 만 받으므로(npm 'buffer' 의 Buffer 는 'Unsupported input' 으로 거절된다) 일반 Uint8Array 로 바꿔 넘긴다.
        try {
            const resized = await ctx.image.fitSquareOnBlack(new Uint8Array(BrowserBuffer.from(base64img, 'base64')), 1472)
            base64img = BrowserBuffer.from(resized).toString('base64')
        } catch (error) {
            ctx.dialog.alertError(error as Error)
            return false
        }

        if (base64img) {
            commonReq.body.parameters.director_reference_descriptions = [
                {
                    caption: {
                        base_caption: "character" + (db.NAIImgConfig.style_aware ? "&style" : ""),
                        char_captions: []
                    },
                    legacy_uc: db.NAIImgConfig.legacy_uc,
                }
            ]
            commonReq.body.parameters.director_reference_images = [base64img]
            commonReq.body.parameters.director_reference_information_extracted = [1]
            commonReq.body.parameters.director_reference_strength_values = [1]
        }
    }

    if (db.NAII2I) {
        // 원본은 seed 를 한 번 뽑고(326줄) 쓰지 않는다. 난수를 한 번 소비하는 것까지 같게 둔다.
        randomInt(ctx.random, 0, 1000000000)

        let base64img = ''
        if (!db.NAIImgConfig.image || db.NAIImgConfig.image === '') {
            const charimg = currentChar.image

            const img = await ctx.readImage(charimg as string)
            if (img) {
                base64img = BrowserBuffer.from(img).toString('base64')
            }
        }
        else {
            base64img = db.NAIImgConfig.base64image
        }

        if (base64img) {
            reqlist = commonReq
            reqlist.body.action = "img2img"
            reqlist.body.parameters.image = base64img
            reqlist.body.parameters.strength = db.NAIImgConfig.strength || 0.7
            reqlist.body.parameters.noise = db.NAIImgConfig.noise || 0
        }
    } else {
        reqlist = commonReq
        reqlist.body.action = 'generate'
    }
    try {
        const da = await ctx.http.globalFetch(db.NAIImgUrl, reqlist)

        if (returnSdData === 'inlay') {
            if (da.ok) {
                const img = await processZip(da.data)
                return img
            }
            else {
                ctx.dialog.alertError(BrowserBuffer.from(da.data).toString())
                return ''
            }
        }

        else if (da.ok) {
            const img = await processZip(da.data)
            setEmotionImage(ctx, currentChar.chaId, img)
        }
        else {
            ctx.dialog.alertError(BrowserBuffer.from(da.data).toString())
            return false
        }

        return returnSdData
    } catch (error) {
        ctx.dialog.alertError(error as Error)
        return false
    }
}
