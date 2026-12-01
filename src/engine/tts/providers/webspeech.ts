import type { character } from '../../../domain/character'
import type { TtsContext } from '../types'

// 원본: reference/src/ts/process/tts.ts:117-131 (ttsMode 'webspeech')
// 브라우저 내장 음성 합성은 브라우저 안에서만 되므로 AudioPlayer 의 speakWithBrowserVoice 로 돌린다. 음성 고르기(같은 이름 중 마지막, 없으면 첫 음성)는 그 쪽이 한다.
export async function sayWebSpeech(ctx: TtsContext, character: character, text: string): Promise<void> {
    await ctx.player.speakWithBrowserVoice(text, character.ttsSpeech)
}
