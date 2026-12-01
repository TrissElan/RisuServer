import type { character } from '../../domain/character'
import { setEmotionImage } from './emotion'
import type { ImageGenContext } from './types'

// 원본: reference/src/ts/process/stableDiff.ts:67-122 (sdProvider === 'webui')
export async function generateWebui(ctx: ImageGenContext, genPrompt: string, currentChar: character, neg: string, returnSdData: string): Promise<string | false> {
    const db = ctx.db as typeof ctx.db & { webUiUseFullUrl?: boolean }
    const uri = new URL(db.webUiUrl)
    if (!db.webUiUseFullUrl) {
        uri.pathname = '/sdapi/v1/txt2img'
    }
    try {
        const da = await ctx.http.globalFetch(uri.toString(), {
            body: {
                "width": db.sdConfig.width,
                "height": db.sdConfig.height,
                "seed": -1,
                "steps": db.sdSteps,
                "cfg_scale": db.sdCFG,
                "prompt": genPrompt,
                "negative_prompt": neg,
                "sampler_name": db.sdConfig.sampler_name,
                "enable_hr": db.sdConfig.enable_hr,
                "denoising_strength": db.sdConfig.denoising_strength,
                "hr_scale": db.sdConfig.hr_scale,
                "hr_upscaler": db.sdConfig.hr_upscaler
            },
            headers: {
                'Content-Type': 'application/json'
            }
        })

        if (returnSdData === 'inlay') {
            if (da.ok) {
                return `data:image/png;base64,${da.data.images[0]}`
            }
            else {
                ctx.dialog.alertError(JSON.stringify(da.data))
                return ''
            }
        }
        else if (da.ok) {
            const img = `data:image/png;base64,${da.data.images[0]}`
            setEmotionImage(ctx, currentChar.chaId, img)
        }
        else {
            ctx.dialog.alertError(JSON.stringify(da.data))
            return false
        }

        return returnSdData
    } catch (error) {
        ctx.dialog.alertError(error as Error)
        return false
    }
}
