import type { character } from '../../../domain/character'
import { resolveUnifiedModelApiKey, resolveUnifiedModelUrl, resolveUnifiedSlotModel } from '../../../domain/unifiedModel'
import { BrowserBuffer } from '../../../shared/browserBuffer'
import { playAudio, toArrayBuffer } from '../playback'
import type { TtsContext, TtsHookIdentity } from '../types'

// 원본: reference/src/ts/process/tts.ts:382-418 (ttsMode 'fishspeech')
export async function sayFishSpeech(ctx: TtsContext, character: character, text: string, id: TtsHookIdentity): Promise<void> {
    const unified = resolveUnifiedSlotModel(ctx.db, 'tts')
    const useUnified = unified?.format === 'fishspeech'
    const cfg = character.fishSpeechConfig
    const refId = cfg?.model?._id || (useUnified ? unified.ttsVoice : '') || ''
    if (refId === ''){
        throw new Error('FishSpeech Model is not selected')
    }

    const body = {
        text: text,
        reference_id: refId,
        chunk_length: cfg?.chunk_length ?? 200,
        normalize: cfg?.normalize ?? true,
        format: 'mp3',
        mp3_bitrate: 192,
    }

    ctx.logger?.debug(body)

    const url = useUnified ? resolveUnifiedModelUrl(unified) : `https://api.fish.audio/v1/tts`
    const apiKey = useUnified ? resolveUnifiedModelApiKey(ctx.db, unified) : ctx.db.fishSpeechKey
    const response = await ctx.http.globalFetch(url, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${apiKey}`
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
