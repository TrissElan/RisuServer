import type { character } from '../../domain/character'
import { BrowserBuffer } from '../../shared/browserBuffer'
import { setEmotionImage } from './emotion'
import type { ImageGenContext } from './types'

// 원본: reference/src/ts/process/stableDiff.ts:392-434 (sdProvider === 'dalle')
// 원본은 이 갈래에 try/catch 가 없다. 요청이나 응답 처리에서 난 예외는 부른 쪽으로 나간다.
export async function generateDalle(ctx: ImageGenContext, genPrompt: string, currentChar: character, _neg: string, returnSdData: string): Promise<string | false> {
    const db = ctx.db
    const da = await ctx.http.globalFetch("https://api.openai.com/v1/images/generations", {
        body: {
            "prompt": genPrompt,
            "model": "dall-e-3",
            "response_format": "b64_json",
            "style": "natural",
            "quality": db.dallEQuality || 'standard'
        },
        headers: {
            "Authorization": "Bearer " + db.openAIKey
        }
    })

    if (returnSdData === 'inlay') {
        const res = da?.data?.data?.[0]?.b64_json
        if (!res) {
            ctx.dialog.alertError(JSON.stringify(da.data))
            return ''
        }
        return `data:image/png;base64,${res}`
    }

    else if (da.ok) {
        let img = da?.data?.data?.[0]?.b64_json
        if (!img) {
            ctx.dialog.alertError(JSON.stringify(da.data))
            return false
        }
        img = `data:image/png;base64,${img}`
        setEmotionImage(ctx, currentChar.chaId, img)
    }
    else {
        ctx.dialog.alertError(BrowserBuffer.from(da.data).toString())
        return false
    }
    return returnSdData
}
