import type { character } from '../../../domain/character'
import { resolveUnifiedModelApiKey, resolveUnifiedModelUrl, resolveUnifiedSlotModel } from '../../../domain/unifiedModel'
import { BrowserBuffer } from '../../../shared/browserBuffer'
import { playAudio } from '../playback'
import type { TtsContext, TtsHookIdentity } from '../types'

// 원본: reference/src/ts/process/tts.ts:185-227 (ttsMode 'openai')
export async function sayOpenAI(ctx: TtsContext, character: character, text: string, id: TtsHookIdentity): Promise<void> {
    const db = ctx.db
    const unified = resolveUnifiedSlotModel(db, 'tts')
    const useUnified = unified?.format === 'openai-speech'
    const cfg = character.oaiTTSConfig?.enabled ? character.oaiTTSConfig : null
    const requestUrl = useUnified
        ? resolveUnifiedModelUrl(unified)
        : `${(cfg?.baseURL?.trim() || 'https://api.openai.com/v1').replace(/\/+$/, '')}/audio/speech`
    const apiKey  = (useUnified ? resolveUnifiedModelApiKey(db, unified) : (cfg?.apiKey || db.openAIKey || '')).trim()
    const model   = (useUnified ? unified.model : cfg?.model) || 'tts-1'
    const voice   = (useUnified ? (unified.ttsVoice || character.oaiVoice) : (cfg?.voice || character.oaiVoice)) || 'alloy'
    const format  = cfg?.format || 'mp3'

    const res = await ctx.http.globalFetch(requestUrl, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            ...(apiKey ? { 'Authorization': 'Bearer ' + apiKey } : {}),
        },
        body: {
            model,
            input: text,
            voice,
            response_format: format,
        },
        rawResponse: true,
    })
    const dat = res.data

    if(res.ok){
        try {
            const audio = BrowserBuffer.from(dat).buffer as ArrayBuffer
            await playAudio(ctx, audio, 'audio/mpeg', id)
        } catch (error) {
            ctx.dialog.alertError(ctx.getLanguage().errors.httpError + `${error}`)
        }
    }
    else{
        if(dat.error && dat.error.message){
            ctx.dialog.alertError((ctx.getLanguage().errors.httpError + `${dat.error.message}`))
        }
        else{
            ctx.dialog.alertError((ctx.getLanguage().errors.httpError + `${BrowserBuffer.from(res.data).toString()}`))
        }
    }
}
