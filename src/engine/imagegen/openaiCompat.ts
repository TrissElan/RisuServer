import type { character } from '../../domain/character'
import { setEmotionImage } from './emotion'
import type { ImageGenContext } from './types'

// 원본: reference/src/ts/process/stableDiff.ts:729-786 (sdProvider === 'openai-compat')
export async function generateOpenaiCompat(ctx: ImageGenContext, genPrompt: string, currentChar: character, _neg: string, returnSdData: string): Promise<string | false> {
    const config = ctx.db.openaiCompatImage
    if (!config.url) {
        ctx.dialog.alertError("OpenAI Compatible API URL is not set")
        return false
    }

    const body: { [key: string]: any } = {
        "prompt": genPrompt,
        "response_format": "b64_json",
        "size": config.size || "1024x1024",
        "quality": config.quality || "auto"
    }

    if (config.model) {
        body.model = config.model
    }

    const headers: { [key: string]: string } = {
        "Content-Type": "application/json"
    }

    if (config.key) {
        headers["Authorization"] = "Bearer " + config.key
    }

    const da = await ctx.http.globalFetch(config.url, {
        body: body,
        headers: headers
    })

    if (returnSdData === 'inlay') {
        const res = da?.data?.data?.[0]?.b64_json
        if (!res) {
            ctx.dialog.alertError(JSON.stringify(da.data))
            return ''
        }
        return `data:image/png;base64,${res}`
    }

    if (da.ok) {
        let img = da?.data?.data?.[0]?.b64_json
        if (!img) {
            ctx.dialog.alertError(JSON.stringify(da.data))
            return false
        }
        img = `data:image/png;base64,${img}`
        setEmotionImage(ctx, currentChar.chaId, img)
    }
    else {
        ctx.dialog.alertError(JSON.stringify(da.data))
        return false
    }
    return returnSdData
}
