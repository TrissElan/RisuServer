import type { character } from '../../../domain/character'
import { playAudio } from '../playback'
import type { TtsContext, TtsHookIdentity } from '../types'

// 원본: reference/src/ts/process/tts.ts:132-153 (ttsMode 'elevenlab')
export async function sayElevenLabs(ctx: TtsContext, character: character, text: string, id: TtsHookIdentity): Promise<void> {
    const da = await ctx.plainFetch(`https://api.elevenlabs.io/v1/text-to-speech/${character.ttsSpeech}`, {
        body: JSON.stringify({
            text: text,
            model_id: "eleven_multilingual_v2"
        }),
        method: "POST",
        headers: {
            "Content-Type": "application/json",
            'xi-api-key': ctx.db.elevenLabKey || undefined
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
