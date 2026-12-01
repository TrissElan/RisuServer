import type { character } from '../../../domain/character'
import { playAudio } from '../playback'
import type { TtsContext, TtsHookIdentity } from '../types'

// 원본: reference/src/ts/process/tts.ts:252-288 (ttsMode 'huggingface')
// 모델이 준비 중(503 + estimated_time)이면 그 시간만큼 기다린 뒤 다시 요청한다. 번역은 되풀이할 때마다 다시 한다(원본 그대로).
export async function sayHuggingFace(ctx: TtsContext, character: character, text: string, id: TtsHookIdentity): Promise<void> {
    while(true){
        if(character.hfTTS!.language !== 'en'){
            text = await ctx.translator.runTranslator(text, false, 'en', character.hfTTS!.language)
        }
        const response = await ctx.plainFetch(`https://api-inference.huggingface.co/models/${character.hfTTS!.model}`, {
            method: 'POST',
            headers: {
                "Authorization": "Bearer " + ctx.db.huggingfaceKey,
                "Content-Type": "application/json",
            },
            body: JSON.stringify({
                inputs: text,
            })
        });

        if(response.status === 503 && response.headers.get('content-type') === 'application/json'){
            const json = await response.json()
            if(json.estimated_time){
                await ctx.sleep(json.estimated_time * 1000)
                continue
            }
        }
        else if(response.status >= 400){
            ctx.dialog.alertError(ctx.getLanguage().errors.httpError + `${await response.text()}`)
            return
        }
        else if (response.status === 200) {
            const buffer = await response.arrayBuffer();
            const mimeType = response.headers.get('content-type') || 'audio/wav'
            await playAudio(ctx, buffer, mimeType, id)
        } else {
            ctx.dialog.alertError("Error fetching or decoding audio data");
        }
        return
    }
}
