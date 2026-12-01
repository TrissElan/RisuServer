import type { character } from '../../../domain/character'
import { resolveUnifiedModelApiKey, resolveUnifiedModelUrl, resolveUnifiedSlotModel } from '../../../domain/unifiedModel'
import { playAudio } from '../playback'
import type { TtsContext, TtsHookIdentity } from '../types'

// 원본: reference/src/ts/process/tts.ts:132-153 (ttsMode 'elevenlab')
export async function sayElevenLabs(ctx: TtsContext, character: character, text: string, id: TtsHookIdentity): Promise<void> {
    const unified = resolveUnifiedSlotModel(ctx.db, 'tts')
    const useUnified = unified?.format === 'elevenlabs'
    const voice = character.ttsSpeech || (useUnified ? unified.ttsVoice : '') || ''
    const url = useUnified
        ? resolveUnifiedModelUrl(unified, { voice })
        : `https://api.elevenlabs.io/v1/text-to-speech/${character.ttsSpeech}`
    const da = await ctx.plainFetch(url, {
        body: JSON.stringify({
            text: text,
            model_id: (useUnified && unified.model) ? unified.model : "eleven_multilingual_v2"
        }),
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            'xi-api-key': (useUnified ? resolveUnifiedModelApiKey(ctx.db, unified) : ctx.db.elevenLabKey) || undefined
        }
    })
    if(da.status >= 200 && da.status < 300){
        const buffer = await da.arrayBuffer()
        const mimeType = da.headers.get('content-type') || 'audio/mpeg'
        await playAudio(ctx, buffer, mimeType, id)
    }
    else{
        ctx.dialog.alertError(await da.text())
    }
}
