import type { character } from '../../../domain/character'
import { BrowserBuffer } from '../../../shared/browserBuffer'
import { playAudio, toArrayBuffer } from '../playback'
import type { TtsContext, TtsHookIdentity } from '../types'

// 원본: reference/src/ts/process/tts.ts:293-381 (ttsMode 'gptsovits')
export async function sayGptSoVits(ctx: TtsContext, character: character, text: string, id: TtsHookIdentity): Promise<void> {
    const cfg = character.gptSoVitsConfig!
    const audio = await ctx.loadAsset(cfg.ref_audio_data!.assetId);
    // 원본: btoa(바이트를 한 글자씩 이은 글). 같은 base64 글이 나온다.
    const base64Audio = BrowserBuffer.from(new Uint8Array(audio as any)).toString('base64');

    const body: { [key: string]: any } = {
        text: text,
        text_lang: cfg.text_lang,
        ref_audio_path: undefined,
        ref_audio_name: cfg.ref_audio_data!.fileName,
        ref_audio_data: base64Audio,
        prompt_text: undefined,
        prompt_lang: cfg.prompt_lang,
        top_p: cfg.top_p,
        temperature: cfg.temperature,
        speed_factor: cfg.speed,
        top_k: cfg.top_k,
        text_split_method: cfg.text_split_method,
        parallel_infer: true,
        // media_type: character.gptSoVitsConfig.ref_audio_data.fileName.split('.')[1],
        ref_free: cfg.use_long_audio || !cfg.use_prompt,
    }

    if (cfg.use_prompt){
        body.prompt_text = cfg.prompt
    }

    if (cfg.use_auto_path){
        ctx.logger?.debug('auto')
        const path = await ctx.http.globalFetch(`${cfg.url}/get_path`, {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json'
            },
            rawResponse: false,
            plainFetchDeforce: true,
        })
        ctx.logger?.debug(path)
        if(path.ok){
            body.ref_audio_path = path.data.message + '/public/audio/' + cfg.ref_audio_data!.fileName
        }
        else{
            throw new Error('Failed to Auto get path')
        }
    } else {
        body.ref_audio_path = cfg.ref_audio_path + '/public/audio/' + cfg.ref_audio_data!.fileName
    }
    ctx.logger?.debug(body)

    const response = await ctx.http.globalFetch(`${cfg.url}/tts`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: body,
        rawResponse: true,
    })
    ctx.logger?.debug(response)

    if (response.ok) {
        const mimeType = 'audio/wav'
        const volume = cfg.volume
        if (volume !== undefined && volume !== 1.0) {
            // 원본 주석: volume 이 1 이 아니면 GainNode 가 필요해 playAudio 를 그대로 쓸 수 없다. 훅 파이프라인은 같게 돌린다.
            await playAudio(ctx, toArrayBuffer(response.data), mimeType, id, { volume })
        } else {
            await playAudio(ctx, toArrayBuffer(response.data), mimeType, id)
        }
    } else {
        const textBuffer: Uint8Array = response.data.buffer
        const errorText = BrowserBuffer.from(textBuffer).toString('utf-8')
        throw new Error(errorText);
    }
}
