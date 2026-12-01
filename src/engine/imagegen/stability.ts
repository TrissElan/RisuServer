import type { character } from '../../domain/character'
import { BrowserBuffer } from '../../shared/browserBuffer'
import { setEmotionImage } from './emotion'
import type { ImageGenContext } from './types'

// 원본: reference/src/ts/process/stableDiff.ts:435-485 (sdProvider === 'stability')
export async function generateStability(ctx: ImageGenContext, genPrompt: string, currentChar: character, neg: string, returnSdData: string): Promise<string | false> {
    const db = ctx.db
    const formData = new FormData()
    const model = db.stabilityModel
    formData.append('prompt', genPrompt)
    if (model !== 'core' && model !== 'ultra') {
        formData.append('negative_prompt', neg)
        formData.append('model', model)
    }
    if (model === 'core') {
        if (db.stabllityStyle) {
            formData.append('style_preset', db.stabllityStyle)
        }
    }
    if (model === 'ultra') {
        formData.append('negative_prompt', neg)
    }

    const uri = model === 'core' ? 'core' : model === 'ultra' ? 'ultra' : 'sd3'
    const da = await ctx.plainFetch("https://api.stability.ai/v2beta/stable-image/generate/" + uri, {
        body: formData,
        headers: {
            "authorization": "Bearer " + db.stabilityKey,
            "accept": "image/*"
        },
        method: 'POST'
    })

    const res = await da.arrayBuffer()
    if (!da.ok) {
        ctx.dialog.alertError(BrowserBuffer.from(res).toString())
        return false
    }

    // 원본은 Headers 객체에 da.headers["content-type"] 으로 접근한다. Headers 는 이 방식으로 값을 주지 않아 항상 undefined 이고 이 검사는 걸리지 않는다. 같은 식을 그대로 둔다.
    if (((da.headers as Record<string, string | undefined>)["content-type"] ?? "").startsWith('application/json')) {
        ctx.dialog.alertError(BrowserBuffer.from(res).toString())
        return false
    }

    if (returnSdData === 'inlay') {
        return `data:image/png;base64,${BrowserBuffer.from(res).toString('base64')}`
    }

    const img = `data:image/png;base64,${BrowserBuffer.from(res).toString('base64')}`
    setEmotionImage(ctx, currentChar.chaId, img)
    return returnSdData
}
