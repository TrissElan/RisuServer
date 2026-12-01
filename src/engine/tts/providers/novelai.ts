import type { character } from '../../../domain/character'
import { playAudio, toArrayBuffer } from '../playback'
import type { TtsContext, TtsHookIdentity } from '../types'

// 원본: reference/src/ts/process/tts.ts:228-251 (ttsMode 'novelai')
export async function sayNovelAI(ctx: TtsContext, character: character, text: string, id: TtsHookIdentity): Promise<void> {
    if(text === ''){
        return
    }
    const encodedText = encodeURIComponent(text);
    const encodedSeed = encodeURIComponent(character.naittsConfig!.voice!);

    const url = `https://api.novelai.net/ai/generate-voice?text=${encodedText}&voice=-1&seed=${encodedSeed}&opus=false&version=${character.naittsConfig!.version}`;

    const response = await ctx.http.globalFetch(url, {
        method: 'GET',
        headers: {
            "Authorization": "Bearer " + ctx.db.NAIApiKey,
        },
        rawResponse: true
    });

    if (response.ok) {
        await playAudio(ctx, toArrayBuffer(response.data), 'audio/wav', id)
    } else {
        ctx.dialog.alertError("Error fetching or decoding audio data");
    }
}
