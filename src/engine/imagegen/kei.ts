import type { character } from '../../domain/character'
import { BrowserBuffer } from '../../shared/browserBuffer'
import { setEmotionImage } from './emotion'
import type { ImageGenContext } from './types'

// 원본: reference/src/ts/process/stableDiff.ts:587-619 (sdProvider === 'kei')
export async function generateKei(ctx: ImageGenContext, genPrompt: string, currentChar: character, _neg: string, returnSdData: string): Promise<string | false> {
    const db = ctx.db
    // 원본: stableDiff.ts:589-593. AGENTS.md 제외하는 기능 > Risu 계정 동기화에 따라 계정이 없을 때의 원본 동작(토큰 없음, fallbackRisuToken 없음 → db.account = null, x-api-key 는 undefined)으로 한다.
    // 계정 토큰은 읽지 않는다. db 에 토큰이 들어 있어도(옛 DB) 보내지 않고 db.account 도 건드리지 않는다.
    if (!db?.account?.token) {
        // 원본은 JSON.parse(null) 의 결과인 null 을 넣는다. 타입은 객체 또는 없음만 받으므로 단언한다.
        (db as any).account = null
    }
    const auth = undefined as unknown as string
    // 원본: reference/src/ts/kei/kei.ts:4-8 (keiServerURL)
    const keiServerURL = db.keiServerURL ? db.keiServerURL : ctx.hubUrl + '/kei'
    const da = await ctx.http.globalFetch(keiServerURL + '/imaggen', {
        body: {
            "prompt": genPrompt,
        },
        headers: {
            "x-api-key": auth
        }
    })

    if (!da.ok || !da.data.success) {
        ctx.dialog.alertError(BrowserBuffer.from(da.data.message || da.data).toString())
        return false
    }
    if (returnSdData === 'inlay') {
        return da.data.data
    }
    else {
        const img = da.data.data
        setEmotionImage(ctx, currentChar.chaId, img)
    }
    return returnSdData
}
