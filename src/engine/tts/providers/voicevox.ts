import type { character } from '../../../domain/character'
import { playAudio } from '../playback'
import type { TtsContext, TtsHookIdentity } from '../types'

// 원본: reference/src/ts/process/tts.ts:154-184 (ttsMode 'VOICEVOX')
export async function sayVoicevox(ctx: TtsContext, character: character, text: string, id: TtsHookIdentity): Promise<void> {
    const db = ctx.db
    const jpText = await ctx.translator.translateVox(text)
    const query = await ctx.plainFetch(`${db.voicevoxUrl}/audio_query?text=${jpText}&speaker=${character.ttsSpeech}`, {
        method: 'POST',
        headers: { "Content-Type": "application/json"},
    })
    if (query.status == 200){
        const queryJson = await query.json();
        const bodyData = {
            accent_phrases: queryJson.accent_phrases,
            speedScale: character.voicevoxConfig!.SPEED_SCALE,
            pitchScale: character.voicevoxConfig!.PITCH_SCALE,
            volumeScale: character.voicevoxConfig!.VOLUME_SCALE,
            intonationScale: character.voicevoxConfig!.INTONATION_SCALE,
            prePhonemeLength: queryJson.prePhonemeLength,
            postPhonemeLength: queryJson.postPhonemeLength,
            outputSamplingRate: queryJson.outputSamplingRate,
            outputStereo: queryJson.outputStereo,
            kana: queryJson.kana,
        }
        const getVoice = await ctx.plainFetch(`${db.voicevoxUrl}/synthesis?speaker=${character.ttsSpeech}`, {
            method: 'POST',
            headers: { "Content-Type": "application/json"},
            body: JSON.stringify(bodyData),
        })
        if (getVoice.status == 200 && getVoice.headers.get('content-type') === 'audio/wav'){
            await playAudio(ctx, await getVoice.arrayBuffer(), 'audio/wav', id)
        }
    }
}
