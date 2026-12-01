import type { character } from '../../../domain/character'
import { BrowserBuffer } from '../../../shared/browserBuffer'
import { playAudio, toArrayBuffer } from '../playback'
import type { TtsContext, TtsHookIdentity } from '../types'

// 원본: reference/src/ts/process/tts.ts:382-418 (ttsMode 'fishspeech')
export async function sayFishSpeech(ctx: TtsContext, character: character, text: string, id: TtsHookIdentity): Promise<void> {
    const cfg = character.fishSpeechConfig!
    if (cfg.model!._id === ''){
        throw new Error('FishSpeech Model is not selected')
    }

    const body = {
        text: text,
        reference_id: cfg.model!._id,
        chunk_length: cfg.chunk_length,
        normalize: cfg.normalize,
        format: 'mp3',
        mp3_bitrate: 192,
    }

    ctx.logger?.debug(body)

    const response = await ctx.http.globalFetch(`https://api.fish.audio/v1/tts`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${ctx.db.fishSpeechKey}`
        },
        body: body,
        rawResponse: true,
    })
    ctx.logger?.debug(response)

    if (response.ok) {
        await playAudio(ctx, toArrayBuffer(response.data), 'audio/mpeg', id)
    } else {
        const textBuffer: Uint8Array = response.data.buffer
        const errorText = BrowserBuffer.from(textBuffer).toString('utf-8')
        throw new Error(errorText);
    }
}
