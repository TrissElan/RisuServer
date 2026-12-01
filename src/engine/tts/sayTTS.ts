import type { character } from '../../domain/character'
import { resolveUnifiedSlotModel } from '../../domain/unifiedModel'
import type { BeforeTTSContext, BeforeTTSResult } from '../contracts/tts'
import { sayElevenLabs } from './providers/elevenlabs'
import { sayFishSpeech } from './providers/fishspeech'
import { sayGptSoVits } from './providers/gptsovits'
import { sayHuggingFace } from './providers/huggingface'
import { sayNovelAI } from './providers/novelai'
import { sayOpenAI } from './providers/openai'
import { sayVits } from './providers/vits'
import { sayVoicevox } from './providers/voicevox'
import { sayWebSpeech } from './providers/webspeech'
import { prepareReadText } from './readText'
import { runHookPipeline } from './ttsHooks'
import type { TtsContext, TtsHookIdentity } from './types'

// 원본: reference/src/ts/process/tts.ts:80-423 (sayTTS)
// 실패는 던지지 않고 사용자에게 'TTS Error: ...' 로 알린다(원본 그대로).
export async function sayTTS(ctx: TtsContext, character: character | null | undefined, text: string): Promise<void> {
    try {
        if(!character){
            const v = ctx.getCurrentCharacter()
            if(v.type === 'group'){
                return
            }
            character = v
        }

        if(!text){
            return
        }

        text = prepareReadText(text, character.ttsReadOnlyQuoted)

        const beforeResult = await runHookPipeline<BeforeTTSContext, BeforeTTSResult>(
            ctx.hooks.getTTSPreprocessors(),
            { text, ttsMode: character.ttsMode ?? '', characterId: character.chaId },
            undefined,
            ctx.logger,
            ctx.sleep,
        );
        if (beforeResult.skip) {
            return;
        }
        text = beforeResult.ctx.text;

        const unifiedTts = resolveUnifiedSlotModel(ctx.db, 'tts')
        const effectiveMode = character.ttsMode && character.ttsMode !== 'none'
            ? character.ttsMode
            : (unifiedTts
                ? (unifiedTts.format === 'openai-speech' ? 'openai'
                    : unifiedTts.format === 'elevenlabs' ? 'elevenlab'
                    : unifiedTts.format === 'voicevox' ? 'VOICEVOX'
                    : unifiedTts.format === 'fishspeech' ? 'fishspeech'
                    : '')
                : '')
        const id: TtsHookIdentity = { ttsMode: effectiveMode, characterId: character.chaId }

        switch(effectiveMode){
            case "webspeech":
                await sayWebSpeech(ctx, character, text)
                break
            case "elevenlab":
                await sayElevenLabs(ctx, character, text, id)
                break
            case "VOICEVOX":
                await sayVoicevox(ctx, character, text, id)
                break
            case 'openai':
                await sayOpenAI(ctx, character, text, id)
                break;
            case 'novelai':
                await sayNovelAI(ctx, character, text, id)
                break;
            case 'huggingface':
                await sayHuggingFace(ctx, character, text, id)
                return
            case 'vits':
                sayVits(character, text)
                break;
            case 'gptsovits':
                await sayGptSoVits(ctx, character, text, id)
                break;
            case 'fishspeech':
                await sayFishSpeech(ctx, character, text, id)
                break;
        }
    } catch (error) {
        ctx.dialog.alertError(`TTS Error: ${error}`)
    }
}

// 원본: reference/src/ts/process/tts.ts:431-438 (stopTTS)
export function stopTTS(ctx: Pick<TtsContext, 'player'>): void {
    ctx.player.stop()
}
