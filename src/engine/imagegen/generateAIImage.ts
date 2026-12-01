import type { character } from '../../domain/character'
import type { ImageGenerationOptions } from '../contracts/imagegen'
import { generateComfy } from './comfy'
import { generateDalle } from './dalle'
import { generateFal } from './fal'
import { generateImagen } from './imagen'
import { generateKei } from './kei'
import { generateNovelAI } from './novelai'
import { generateOpenaiCompat } from './openaiCompat'
import { generateStability } from './stability'
import type { ImageGenContext } from './types'
import { generateWavespeed } from './wavespeed'
import { generateWebui } from './webui'

// 원본: reference/src/ts/process/stableDiff.ts:64-950 (generateAIImage)
// db.sdProvider 로 공급자를 고른다: webui, novelai, dalle, stability, comfy, comfyui, kei, fal, Imagen, openai-compat, wavespeed.
// 어느 것도 아니면(빈 값 포함) 아무것도 하지 않고 '' 를 돌려준다.
export async function generateAIImage(ctx: ImageGenContext, genPrompt: string, currentChar: character, neg: string, returnSdData: string, options?: ImageGenerationOptions): Promise<string | false> {
    const provider = ctx.db.sdProvider
    if (provider === 'webui') {
        return await generateWebui(ctx, genPrompt, currentChar, neg, returnSdData)
    }
    if (provider === 'novelai') {
        return await generateNovelAI(ctx, genPrompt, currentChar, neg, returnSdData, options)
    }
    if (provider === 'dalle') {
        return await generateDalle(ctx, genPrompt, currentChar, neg, returnSdData)
    }
    if (provider === 'stability') {
        return await generateStability(ctx, genPrompt, currentChar, neg, returnSdData)
    }
    if (provider === 'comfy' || provider === 'comfyui') {
        return await generateComfy(ctx, genPrompt, currentChar, neg, returnSdData)
    }
    if (provider === 'kei') {
        return await generateKei(ctx, genPrompt, currentChar, neg, returnSdData)
    }
    if (provider === 'fal') {
        return await generateFal(ctx, genPrompt, currentChar, neg, returnSdData)
    }
    if (provider === 'Imagen') {
        return await generateImagen(ctx, genPrompt)
    }
    if (provider === 'openai-compat') {
        return await generateOpenaiCompat(ctx, genPrompt, currentChar, neg, returnSdData)
    }
    if (provider === 'wavespeed') {
        return await generateWavespeed(ctx, genPrompt, currentChar, neg, returnSdData)
    }
    return ''
}
