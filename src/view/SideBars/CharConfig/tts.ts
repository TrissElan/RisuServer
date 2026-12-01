// 원본: reference/src/lib/SideBars/CharConfig.svelte 768-1069행 (SubMenu 5, TTS)
//
// 옮긴 방식
// - 원본이 그리면서 받던 음성 목록(799, 809, 821, 1039행)은 open·setTtsMode 동작이 받아 지역 상태 칸에 둔다.
//   화면은 그 칸만 읽는다(바깥 요청을 그리면서 내지 않는다). 칸의 상태: pending(받는 중)·done(받음)·error(실패).
// - getFishSpeechModels 는 원본 198-223행의 요청을 서버에서 낸다(ttsActions 의 loadFishSpeechModels 가 engine/tts 의 목록 요청을 부른다).
//   목록을 받으면 칸이 done, 요청이 실패하면 빈 목록을 받아 done 으로 그린다(원본 catch 의 빈 목록). 받는 중에는 Loading... 을 그린다.
// - VITS 선택지·구역은 AGENTS.md '제외하는 기능'(브라우저 안에서 모델을 실행하는 기능 전부: VITS 음성)에 따라 그리지 않는다.
//   데이터(vits 필드)는 원본대로 둔다.
// - 원본의 <style> 은 .tabler·.char-grid 뿐이라 이 서브메뉴에는 범위 class 가 붙지 않는다.
import { CHAR_CONFIG_TTS_ACTION as A } from '../../../app/actions/SideBars/CharConfig/ttsActions'
import { charConfigLocalState, ttsConfigReady } from '../../../app/actions/SideBars/CharConfig/charConfigState'
import type { character, groupChat } from '../../../domain/character'
import type { Database } from '../../../domain/database'
import { getNovelAIVoices, oaiVoices } from '../../../engine/tts/voices'
import { act, attr, classAttr, EMPTY, html } from '../../core'
import { spaced } from './spaced'
import type { Html, ViewContext } from '../../core'
import { Button } from '../../UI/GUI/Button'
import { CheckInput } from '../../UI/GUI/CheckInput'
import { NumberInput } from '../../UI/GUI/NumberInput'
import { OptionInput } from '../../UI/GUI/OptionInput'
import { SelectInput } from '../../UI/GUI/SelectInput'
import { SliderInput } from '../../UI/GUI/SliderInput'
import { TextAreaInput } from '../../UI/GUI/TextAreaInput'
import { TextInput } from '../../UI/GUI/TextInput'

const TEXT_LANG_OPTIONS: [string, string][] = [
    ['auto', 'Multi-language Mixed'],
    ['auto_yue', 'Multi-language Mixed (Cantonese)'],
    ['en', 'English'],
    ['zh', 'Chinese-English Mixed'],
    ['ja', 'Japanese-English Mixed'],
    ['yue', 'Cantonese-English Mixed'],
    ['ko', 'Korean-English Mixed'],
    ['all_zh', 'Chinese'],
    ['all_ja', 'Japanese'],
    ['all_yue', 'Cantonese'],
    ['all_ko', 'Korean'],
]

const TEXT_SPLIT_OPTIONS: [string, string][] = [
    ['cut0', 'Cut 0 (No splitting)'],
    ['cut1', 'Cut 1 (Split every 4 sentences)'],
    ['cut2', 'Cut 2 (Split every 50 characters)'],
    ['cut3', 'Cut 3 (Split by Chinese periods)'],
    ['cut4', 'Cut 4 (Split by English periods)'],
    ['cut5', 'Cut 5 (Split by various punctuation marks)'],
]

const OAI_FORMAT_OPTIONS = ['mp3', 'opus', 'aac', 'flac', 'wav', 'pcm']

async function options(ctx: ViewContext, entries: [string, string][], current: string | undefined): Promise<Html> {
    const out: Html[] = []
    for (const [value, label] of entries) {
        out.push(await OptionInput({ value, bound: value === current, children: html`${label}` }, ctx))
    }
    return html`${out}`
}

export async function tts(ctx: ViewContext, db: Database, char: character | groupChat): Promise<Html> {
    if (char.type !== 'character') {
        return EMPTY
    }
    const language = ctx.language
    const c = char as character
    const mobile = ctx.stores.MobileGUI.get()
    const state = charConfigLocalState(ctx.local, db, ctx.stores.selectedCharID.get())
    const ttsMode = c.ttsMode ?? ''
    const ready = ttsConfigReady(c)
    const parts: Html[] = []

    // 원본 770-772행
    if (!mobile) {
        parts.push(html`<h2 class="mb-2 text-2xl font-bold mt-2">TTS</h2>`)
    }

    // 원본 773-789행. VITS 선택지는 제외 기능이라 뺐다.
    const providerOptions = html`${await OptionInput({ value: '', bound: ttsMode === '', children: html`${language.disabled}` }, ctx)} ${await OptionInput({ value: 'elevenlab', bound: ttsMode === 'elevenlab', children: html`ElevenLabs` }, ctx)} ${await OptionInput({ value: 'webspeech', bound: ttsMode === 'webspeech', children: html`Web Speech` }, ctx)} ${await OptionInput({ value: 'VOICEVOX', bound: ttsMode === 'VOICEVOX', children: html`VOICEVOX` }, ctx)} ${await OptionInput({ value: 'openai', bound: ttsMode === 'openai', children: html`OpenAI` }, ctx)} ${await OptionInput({ value: 'novelai', bound: ttsMode === 'novelai', children: html`NovelAI` }, ctx)} ${await OptionInput({ value: 'huggingface', bound: ttsMode === 'huggingface', children: html`Huggingface` }, ctx)} ${await OptionInput({ value: 'gptsovits', bound: ttsMode === 'gptsovits', children: html`GPT-SoVITS` }, ctx)} ${await OptionInput({ value: 'fishspeech', bound: ttsMode === 'fishspeech', children: html`fish-speech` }, ctx)}`
    parts.push(html`<span class="text-textcolor">${language.provider}</span> ${await SelectInput({ className: 'mb-4 mt-2', value: ttsMode, bind: { name: A.setTtsMode }, children: providerOptions }, ctx)}`)

    // 원본 792-806행
    if (ttsMode === 'webspeech') {
        const slot = state.webspeechVoices.get()
        if (slot.status === 'error') {
            parts.push(html`<span class="text-textcolor">Web Speech isn't supported in your browser or OS</span>`)
        } else {
            const voices = slot.status === 'done' ? slot.data ?? [] : []
            const voiceOptions = html`${await OptionInput({ value: '', bound: c.ttsSpeech === '', children: html`Auto` }, ctx)} ${voices.map((voice) => html`<option${attr('value', voice)}${attr('selected', c.ttsSpeech === voice, true)} class="bg-darkbg appearance-none">${voice}</option>`)}`
            const warning = c.ttsSpeech !== ''
                ? html`<span class="text-red-400 text-sm">If you do not set it to Auto, it may not work properly when importing from another OS or browser.</span>`
                : EMPTY
            parts.push(html`<span class="text-textcolor">${language.Speech}</span> ${await SelectInput({ className: 'mb-4 mt-2', value: c.ttsSpeech ?? '', bind: { name: A.setField, args: { path: ['ttsSpeech'] } }, children: voiceOptions }, ctx)} ${warning}`)
        }
    }

    // 원본 807-817행
    if (ttsMode === 'elevenlab') {
        parts.push(html`<span class="text-sm mb-2 text-textcolor2">Please set the ElevenLabs API key in "global Settings → Bot Settings → Others → ElevenLabs API key"</span>`)
        const slot = state.elevenlabVoices.get()
        if (slot.status === 'done') {
            const voices = slot.data ?? []
            const voiceOptions = html`${await OptionInput({ value: '', bound: c.ttsSpeech === '', children: html`Unset` }, ctx)} ${voices.map((voice) => html`<option${attr('value', voice.voice_id)}${attr('selected', c.ttsSpeech === voice.voice_id, true)} class="bg-darkbg appearance-none">${voice.name}</option>`)}`
            parts.push(html`<span class="text-textcolor">${language.Speech}</span> ${await SelectInput({ className: 'mb-4 mt-2', value: c.ttsSpeech ?? '', bind: { name: A.setField, args: { path: ['ttsSpeech'] } }, children: voiceOptions }, ctx)}`)
        }
    }

    // 원본 818-846행
    if (ttsMode === 'VOICEVOX') {
        const vv = c.voicevoxConfig ?? {}
        const slot = state.voicevoxVoices.get()
        const voices = slot.status === 'done' ? slot.data ?? [] : []
        // 원본 818-826행: 'None' 은 list 가 null 이라 option 의 value 속성이 빈 글("")이 된다. 고르면 speaker 는 null 이 된다.
        const speakerOptions = html`${voices.map((voice) => html`<option${attr('value', voice.list ?? '')}${attr('selected', vv.speaker === voice.list, true)} class="bg-darkbg appearance-none">${voice.name}</option>`)}`
        parts.push(html`<span class="text-textcolor">Speaker</span> ${await SelectInput({ className: 'mb-4 mt-2', value: vv.speaker ?? '', bind: { name: A.setVoicevoxSpeaker }, children: speakerOptions }, ctx)}`)
        if (vv.speaker) {
            const styles = JSON.parse(vv.speaker) as { name: string, id: string }[]
            const styleOptions = html`${styles.map((style) => html`<option${attr('value', style.id)}${attr('selected', c.ttsSpeech === style.id, true)} class="bg-darkbg appearance-none">${style.name}</option>`)}`
            parts.push(html`<span class="text=neutral-200">Style</span> ${await SelectInput({ className: 'mb-4 mt-2', value: c.ttsSpeech ?? '', bind: { name: A.setField, args: { path: ['ttsSpeech'] } }, children: styleOptions }, ctx)}`)
        }
        parts.push(html`<span class="text-textcolor">Speed scale</span> ${await NumberInput({ size: 'sm', marginBottom: true, value: vv.SPEED_SCALE, bind: { name: A.setField, args: { path: ['voicevoxConfig', 'SPEED_SCALE'] } } }, ctx)} <span class="text-textcolor">Pitch scale</span> ${await NumberInput({ size: 'sm', marginBottom: true, value: vv.PITCH_SCALE, bind: { name: A.setField, args: { path: ['voicevoxConfig', 'PITCH_SCALE'] } } }, ctx)} <span class="text-textcolor">Volume scale</span> ${await NumberInput({ size: 'sm', marginBottom: true, value: vv.VOLUME_SCALE, bind: { name: A.setField, args: { path: ['voicevoxConfig', 'VOLUME_SCALE'] } } }, ctx)} <span class="text-textcolor">Intonation scale</span> ${await NumberInput({ size: 'sm', marginBottom: true, value: vv.INTONATION_SCALE, bind: { name: A.setField, args: { path: ['voicevoxConfig', 'INTONATION_SCALE'] } } }, ctx)} <span class="text-sm mb-2 text-textcolor2">To use VOICEVOX, you need to run a colab and put the localtunnel URL in "Settings → Other Bots". https://colab.research.google.com/drive/1tyeXJSklNfjW-aZJAib1JfgOMFarAwze</span>`)
    }

    // 원본 847-871행
    if (ttsMode === 'novelai' && ready) {
        const nai = c.naittsConfig ?? {}
        const voicePart = nai.customvoice
            ? html`<span class="text-textcolor">Voice</span> ${await TextInput({ size: 'sm', value: nai.voice, bind: { name: A.setField, args: { path: ['naittsConfig', 'voice'] } } }, ctx)}`
            : html`<span class="text-textcolor">Voice</span> ${await SelectInput({ className: 'mb-4 mt-2', value: nai.voice ?? '', bind: { name: A.setField, args: { path: ['naittsConfig', 'voice'] } }, children: html`${getNovelAIVoices().map((group) => html`<optgroup${attr('label', group.gender)} class="bg-darkbg appearance-none">${group.voices.map((voice) => html`<option${attr('value', voice)}${attr('selected', nai.voice === voice, true)} class="bg-darkbg appearance-none">${voice}</option>`)}</optgroup>`)}` }, ctx)}`
        const versionOptions = html`${await OptionInput({ value: 'v1', bound: nai.version === 'v1', children: html`v1` }, ctx)} ${await OptionInput({ value: 'v2', bound: nai.version === 'v2', children: html`v2` }, ctx)}`
        parts.push(html`<span class="text-textcolor">Custom Voice Seed</span> ${await CheckInput({ check: nai.customvoice, bind: { name: A.setField, args: { path: ['naittsConfig', 'customvoice'] } } }, ctx)} ${voicePart} <span class="text-textcolor">Version</span> ${await SelectInput({ className: 'mb-4 mt-2', value: nai.version ?? '', bind: { name: A.setField, args: { path: ['naittsConfig', 'version'] } }, children: versionOptions }, ctx)}`)
    }

    // 원본 872-916행
    if (ttsMode === 'openai' && ready) {
        const oai = c.oaiTTSConfig ?? {}
        const voicePart = oai.enabled
            ? html`<span class="text-textcolor">Voice</span> ${await TextInput({ className: 'mb-4 mt-2', value: oai.voice, bind: { name: A.setField, args: { path: ['oaiTTSConfig', 'voice'] } }, placeholder: c.oaiVoice || 'alloy' }, ctx)}`
            : html`<span class="text-textcolor">Voice</span> ${await SelectInput({ className: 'mb-4 mt-2', value: c.oaiVoice ?? '', bind: { name: A.setField, args: { path: ['oaiVoice'] } }, children: html`${await OptionInput({ value: '', bound: c.oaiVoice === '', children: html`Unset` }, ctx)} ${oaiVoices.map((voice) => html`<option${attr('value', voice)}${attr('selected', c.oaiVoice === voice, true)} class="bg-darkbg appearance-none">${voice}</option>`)}` }, ctx)}`
        const advanced = oai.enabled
            ? html`<span class="text-textcolor">Base URL</span> ${await TextInput({ className: 'mb-4 mt-2', value: oai.baseURL, bind: { name: A.setField, args: { path: ['oaiTTSConfig', 'baseURL'] } }, placeholder: 'https://api.openai.com/v1' }, ctx)} <span class="text-textcolor">API Key (overrides global)</span> ${await TextInput({ className: 'mb-4 mt-2', hideText: db.hideApiKey, value: oai.apiKey, bind: { name: A.setField, args: { path: ['oaiTTSConfig', 'apiKey'] } }, placeholder: 'Leave empty to use global OpenAI API key' }, ctx)} <span class="text-textcolor">Model</span> ${await TextInput({ className: 'mb-4 mt-2', value: oai.model, bind: { name: A.setField, args: { path: ['oaiTTSConfig', 'model'] } }, placeholder: 'tts-1' }, ctx)} <span class="text-textcolor">Response Format</span> ${await SelectInput({ className: 'mb-4 mt-2', value: oai.format ?? '', bind: { name: A.setField, args: { path: ['oaiTTSConfig', 'format'] } }, children: await options(ctx, OAI_FORMAT_OPTIONS.map((f): [string, string] => [f, f]), oai.format) }, ctx)}`
            : EMPTY
        parts.push(html`${voicePart} <span class="text-textcolor">Advanced (OpenAI-compatible endpoint)</span> ${await CheckInput({ check: oai.enabled, bind: { name: A.setField, args: { path: ['oaiTTSConfig', 'enabled'] } } }, ctx)} ${advanced}`)
    }

    // 원본 917-922행
    if (ttsMode === 'huggingface') {
        const hf = c.hfTTS ?? { model: '', language: '' }
        parts.push(html`<span class="text-textcolor">Model</span> ${await TextInput({ className: 'mb-4 mt-2', value: hf.model, bind: { name: A.setField, args: { path: ['hfTTS', 'model'] } } }, ctx)} <span class="text-textcolor">Language</span> ${await TextInput({ className: 'mb-4 mt-2', value: hf.language, bind: { name: A.setField, args: { path: ['hfTTS', 'language'] } }, placeholder: 'en' }, ctx)}`)
    }

    // 원본 935-1037행
    if (ttsMode === 'gptsovits' && ready) {
        const g = c.gptSoVitsConfig ?? {}
        const refAudio = g.ref_audio_data
        const refLabel = !refAudio || refAudio.assetId === '' || refAudio.assetId === undefined ? language.selectFile : refAudio.fileName
        const pathPart = !g.use_auto_path
            ? html`<span class="text-textcolor">Reference Audio Path (e.g. C:/Users/user/Downloads/GPT-SoVITS-v2-240821)</span> ${await TextInput({ className: 'mb-4 mt-2', value: g.ref_audio_path, bind: { name: A.setField, args: { path: ['gptSoVitsConfig', 'ref_audio_path'] } } }, ctx)}`
            : EMPTY
        const promptPart = !g.use_long_audio
            ? html`<span class="text-textcolor">Use Reference Audio Script</span> ${await CheckInput({ check: g.use_prompt, bind: { name: A.setField, args: { path: ['gptSoVitsConfig', 'use_prompt'] } } }, ctx)}`
            : EMPTY
        const promptText = g.use_prompt && !g.use_long_audio
            ? html`<span class="text-textcolor">Reference Audio Script</span> ${await TextAreaInput({ className: 'mb-4 mt-2', value: g.prompt ?? '', bind: { name: A.setField, args: { path: ['gptSoVitsConfig', 'prompt'] } }, instance: 'CharConfig/gptPrompt' }, ctx)}`
            : EMPTY
        parts.push(html`<span class="text-textcolor">Volume</span> ${await SliderInput({ min: 0.0, max: 1.0, step: 0.01, fixed: 2, value: g.volume, bind: { name: A.setField, args: { path: ['gptSoVitsConfig', 'volume'] } } }, ctx)} <span class="text-textcolor">URL</span> ${await TextInput({ className: 'mb-4 mt-2', value: g.url, bind: { name: A.setField, args: { path: ['gptSoVitsConfig', 'url'] } } }, ctx)} <span class="text-textcolor">Use Auto Path</span> ${await CheckInput({ check: g.use_auto_path, bind: { name: A.setField, args: { path: ['gptSoVitsConfig', 'use_auto_path'] } } }, ctx)} ${pathPart} <span class="text-textcolor">Use Long Audio</span> ${await CheckInput({ check: g.use_long_audio, bind: { name: A.setField, args: { path: ['gptSoVitsConfig', 'use_long_audio'] } } }, ctx)} <span class="text-textcolor">Reference Audio Data (3~10s audio file)</span> ${await Button({ onclick: { name: A.selectRefAudio }, className: 'h-10', children: html`${refLabel}` }, ctx)} <span class="text-textcolor">Text Language</span> ${await SelectInput({ className: 'mb-4 mt-2', value: g.text_lang ?? '', bind: { name: A.setField, args: { path: ['gptSoVitsConfig', 'text_lang'] } }, children: await options(ctx, TEXT_LANG_OPTIONS, g.text_lang) }, ctx)} ${promptPart} ${promptText} <span class="text-textcolor">Reference Audio Language</span> ${await SelectInput({ className: 'mb-4 mt-2', value: g.prompt_lang ?? '', bind: { name: A.setField, args: { path: ['gptSoVitsConfig', 'prompt_lang'] } }, children: await options(ctx, TEXT_LANG_OPTIONS, g.prompt_lang) }, ctx)} <span class="text-textcolor">Top P</span> ${await SliderInput({ min: 0.0, max: 1.0, step: 0.05, fixed: 2, value: g.top_p, bind: { name: A.setField, args: { path: ['gptSoVitsConfig', 'top_p'] } } }, ctx)} <span class="text-textcolor">Temperature</span> ${await SliderInput({ min: 0.0, max: 1.0, step: 0.05, fixed: 2, value: g.temperature, bind: { name: A.setField, args: { path: ['gptSoVitsConfig', 'temperature'] } } }, ctx)} <span class="text-textcolor">Speed</span> ${await SliderInput({ min: 0.6, max: 1.65, step: 0.05, fixed: 2, value: g.speed, bind: { name: A.setField, args: { path: ['gptSoVitsConfig', 'speed'] } } }, ctx)} <span class="text-textcolor">Top K</span> ${await SliderInput({ min: 1, max: 100, step: 1, value: g.top_k, bind: { name: A.setField, args: { path: ['gptSoVitsConfig', 'top_k'] } } }, ctx)} <span class="text-textcolor">Text Split Method</span> ${await SelectInput({ className: 'mb-4 mt-2', value: g.text_split_method ?? '', bind: { name: A.setField, args: { path: ['gptSoVitsConfig', 'text_split_method'] } }, children: await options(ctx, TEXT_SPLIT_OPTIONS, g.text_split_method) }, ctx)}`)
    }

// 원본 1038-1063행. 목록 칸(state.fishSpeechModels)의 상태에 따라 Loading... / 모델 선택 / 오류 글을 그린다.
    if (ttsMode === 'fishspeech' && ready) {
        const f = c.fishSpeechConfig ?? { model: { _id: '', title: '', description: '' }, chunk_length: 200, normalize: false }
        const slot = state.fishSpeechModels.get()
        let modelPart: Html
        if (slot.status === 'done') {
            const models = slot.data ?? []
            const modelOptions = html`${await OptionInput({ value: '', bound: (f.model?._id ?? '') === '', children: html`Not selected` }, ctx)} ${models.map((model) => html`<option${attr('value', model._id)}${attr('selected', f.model?._id === model._id, true)} class="bg-darkbg appearance-none"><div class="flex items-center"><span>${model.title}</span> <span class="text-sm text-textcolor2">${model.description}</span> </div> </option>`)}`
            modelPart = html`<span class="text-textcolor">Model</span> ${await SelectInput({ className: 'mb-4 mt-2', value: f.model?._id ?? '', bind: { name: A.setField, args: { path: ['fishSpeechConfig', 'model', '_id'] } }, children: modelOptions }, ctx)}`
        } else if (slot.status === 'error') {
            modelPart = html`<span class="text-textcolor">An error occurred while fetching the models.</span>`
        } else {
            modelPart = html`<span class="text-textcolor">Loading...</span>`
        }
        parts.push(html`${modelPart} <span class="text-textcolor">Chunk Length</span> ${await NumberInput({ className: 'mb-4 mt-2', value: f.chunk_length, bind: { name: A.setField, args: { path: ['fishSpeechConfig', 'chunk_length'] } } }, ctx)} <span class="mt-2 text-textcolor">Normalize</span> ${await CheckInput({ className: 'mb-4 mt-2', check: f.normalize, bind: { name: A.setField, args: { path: ['fishSpeechConfig', 'normalize'] } } }, ctx)}`)
    }

    // 원본 1064-1068행
    if (ttsMode) {
        parts.push(html`<div class="flex items-center mt-2">${await CheckInput({ check: c.ttsReadOnlyQuoted, bind: { name: A.setField, args: { path: ['ttsReadOnlyQuoted'] } }, name: language.ttsReadOnlyQuoted }, ctx)}</div>`)
    }

    return spaced(parts)
}
