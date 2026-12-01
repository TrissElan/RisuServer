import type { character } from '../../domain/character'
import { setEmotionImage } from './emotion'
import type { ImageGenContext } from './types'

// 원본: reference/src/ts/process/stableDiff.ts:620-679 (sdProvider === 'fal')
// 'inlay' 가 아닐 때 원본은 감정 그림을 넣고 return 없이 아래 갈래들을 지나 맨 끝의 return '' 에 닿는다. 그래서 returnSdData 가 아니라 '' 를 돌려준다.
export async function generateFal(ctx: ImageGenContext, genPrompt: string, currentChar: character, _neg: string, returnSdData: string): Promise<string | false> {
    const db = ctx.db
    const model = db.falModel
    const token = db.falToken

    const body: { [key: string]: any } = {
        prompt: genPrompt,
        enable_safety_checker: false,
        sync_mode: true,
        image_size: {
            "width": db.sdConfig.width,
            "height": db.sdConfig.height,
        }
    }

    if (db.falModel === 'fal-ai/flux-lora') {
        let loraPath = db.falLora
        if (loraPath.startsWith('urn:') || loraPath.startsWith('civitai:')) {
            const id = loraPath.split('@').pop()
            loraPath = `https://civitai.com/api/download/models/${id}?type=Model&format=SafeTensor`
        }
        body.loras = [{
            "path": loraPath,
            "scale": db.falLoraScale
        }]
    }

    if (db.falModel === 'fal-ai/flux-pro') {
        delete body.enable_safety_checker
    }

    const res = await ctx.http.globalFetch('https://fal.run/' + model, {
        headers: {
            "Authorization": "Key " + token,
            "Content-Type": "application/json"
        },
        method: 'POST',
        body: body
    })

    if (!res.ok) {
        ctx.dialog.alertError(JSON.stringify(res.data))
        return false
    }

    const image = res.data?.images?.[0]?.url
    if (!image) {
        ctx.dialog.alertError(JSON.stringify(res.data))
        return false
    }

    if (returnSdData === 'inlay') {
        return image
    }
    else {
        setEmotionImage(ctx, currentChar.chaId, image)
    }
    return ''
}
