import type { ImageGenContext } from './types'

// 원본: reference/src/ts/process/stableDiff.ts:680-728 (sdProvider === 'Imagen')
// 원본은 returnSdData 와 상관없이 만든 그림을 data URL 로 돌려준다. 감정 그림 자리에는 넣지 않는다.
export async function generateImagen(ctx: ImageGenContext, genPrompt: string): Promise<string | false> {
    const db = ctx.db
    const model = db.ImagenModel
    const size = db.ImagenImageSize
    const aspect = db.ImagenAspectRatio
    const person = db.ImagenPersonGeneration

    const body: any = {
        instances: [{
            prompt: genPrompt
        }],
        parameters: {
            sampleCount: 1,
            aspectRatio: aspect,
            personGeneration: person,
        }
    }

    if (model === 'imagen-4.0-generate-001' || model === 'imagen-4.0-ultra-generate-001') {
        body.parameters = {
            ...body.parameters,
            sampleImageSize: size
        }
    }

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:predict?key=${db.google.accessToken}`

    const res = await ctx.http.globalFetch(url, {
        headers: {
            "Content-Type": "application/json"
        },
        method: 'POST',
        body: body,
    })

    if (!res.ok) {
        ctx.dialog.alertError(JSON.stringify(res.data))
        return false
    }

    const img64 = res.data?.predictions?.[0]?.bytesBase64Encoded

    if (!img64) {
        ctx.dialog.alertError(JSON.stringify(res.data))
        return false
    }

    const mimeType = res.data?.predictions?.[0]?.mimeType || 'image/png'
    return `data:${mimeType};base64,${img64}`
}
