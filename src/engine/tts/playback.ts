import type { AfterTTSResult } from '../contracts/tts'
import type { TtsContext, TtsHookIdentity } from './types'

// 원본: reference/src/ts/process/tts.ts:20-66 (runPostprocessorPipeline)
// 등록된 후처리 훅을 차례로 돌린다. 훅을 부르기 전마다 지금 소리의 새 복사본을 넘긴다(플러그인 쪽에서 넘긴 버퍼를 비우기 때문).
// 훅이 예외를 던지면 남기고 다음 훅으로 간다. skip 이면 그 자리까지의 소리를 돌려주며 skip 을 알린다.
export async function runPostprocessorPipeline(
    ctx: Pick<TtsContext, 'hooks' | 'logger'>,
    audio: ArrayBuffer,
    mimeType: string,
    id: TtsHookIdentity,
): Promise<{ audio: ArrayBuffer; mimeType: string; skip: boolean }> {
    const hooks = ctx.hooks.getTTSPostprocessors();
    if (hooks.length === 0) return { audio, mimeType, skip: false };

    let currentAudio = audio;
    let currentMime = mimeType;

    for (const hook of hooks) {
        const disposable = currentAudio.slice(0); // fresh clone per hook
        let result: AfterTTSResult | void;
        try {
            result = await Promise.resolve().then(() =>
                hook({
                    audio: disposable,
                    mimeType: currentMime,
                    ttsMode: id.ttsMode,
                    characterId: id.characterId,
                })
            );
        } catch (err) {
            ctx.logger?.error('[TTS postprocessor] threw, continuing with next hook:', err);
            continue;
        }

        if (!result) continue;
        if (result.skip) return { audio: currentAudio, mimeType: currentMime, skip: true };
        if (result.audio && result.audio.byteLength > 0) currentAudio = result.audio;
        if (typeof result.mimeType === 'string' && result.mimeType) currentMime = result.mimeType;
    }

    return { audio: currentAudio, mimeType: currentMime, skip: false };
}

// 원본: reference/src/ts/process/tts.ts:68-78 (playAudio), 354-371 (gptsovits 의 크기 조절 재생)
// 후처리 훅을 돌린 뒤 AudioPlayer 에 넘긴다. 원본의 gptsovits 갈래는 volume 이 1 이 아닐 때 playAudio 를 거치지 않고
// 훅 파이프라인만 돌린 뒤 GainNode 를 낀 재생을 했다. options.volume 으로 같은 일을 한다.
export async function playAudio(
    ctx: Pick<TtsContext, 'hooks' | 'logger' | 'player'>,
    audio: ArrayBuffer,
    mimeType: string,
    id: TtsHookIdentity,
    options?: { volume?: number },
): Promise<void> {
    const processed = await runPostprocessorPipeline(ctx, audio, mimeType, id);
    if (processed.skip) return;

    if (options && options.volume !== undefined) {
        await ctx.player.playAudio(processed.audio, processed.mimeType, { volume: options.volume });
    } else {
        await ctx.player.playAudio(processed.audio, processed.mimeType);
    }
}

// 원본: Uint8Array 의 .buffer 를 그대로 쓰던 자리(reference/src/ts/process/tts.ts:246, 360, 373, 411).
// 값이 버퍼의 일부만 가리키면(앞뒤에 다른 바이트가 있으면) 그 부분만 잘라 넘긴다. 아니면 원본처럼 .buffer 그대로다.
export function toArrayBuffer(data: any): ArrayBuffer {
    if (data instanceof Uint8Array && (data.byteOffset !== 0 || data.byteLength !== data.buffer.byteLength)) {
        return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
    }
    return data.buffer;
}
