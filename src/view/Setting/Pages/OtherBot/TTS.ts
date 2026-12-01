// 원본: reference/src/lib/Setting/Pages/OtherBotSettings.svelte:961-984 (TTS 칸)
import { html } from '../../../core'
import type { Html } from '../../../core'
import { accordion, createWidgets, label } from './common'
import type { OtherBotEnv } from './common'

export async function ttsSection(env: OtherBotEnv): Promise<Html> {
    return accordion(env, 'OtherBotSettings/tts', 'TTS', async () => {
        const w = createWidgets(env)
        return html`${await w.check(['ttsAutoSpeech'], { name: 'Auto Speech', className: 'mt-2' })}${
            label('text-textcolor mt-2', 'ElevenLabs API key')}${await w.text(['elevenLabKey'], { size: 'sm', marginBottom: true })}${
            label('text-textcolor mt-2', 'VOICEVOX URL')}${await w.text(['voicevoxUrl'], { size: 'sm', marginBottom: true })}${
            label('text-textcolor', 'OpenAI Key')}${await w.text(['openAIKey'], { size: 'sm', marginBottom: true })}${
            label('text-textcolor mt-2', 'NovelAI API key')}${await w.text(['NAIApiKey'], { size: 'sm', marginBottom: true, placeholder: 'pst-...' })}${
            label('text-textcolor', 'Huggingface Key')}${await w.text(['huggingfaceKey'], { size: 'sm', marginBottom: true, placeholder: 'hf_...' })}${
            label('text-textcolor', 'fish-speech API Key')}${await w.text(['fishSpeechKey'], { size: 'sm', marginBottom: true })}`
    })
}
