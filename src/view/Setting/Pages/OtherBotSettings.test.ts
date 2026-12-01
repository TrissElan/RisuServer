import { describe, expect, it } from 'vitest'
import { OTHER_BOT_SETTINGS_ACTION as A, otherBotSettingsLocalState } from '../../../app/actions/Setting/Pages/OtherBot/otherBotSettingsModel'
import { ACCORDION_ACTION, accordionLocalState } from '../../../app/actions/UI/AccordionActions'
import { instanceKey } from '../../../app/actions/UI/model/modelArgs'
import { createFakeDb } from '../../../app/session/session.testkit'
import { createHypaV3Preset } from '../../../domain/memory'
import { createTestView } from '../../core/view.testkit'
import { OtherBotSettings } from './OtherBotSettings'

// 기대값은 원본 reference/src/lib/Setting/Pages/OtherBotSettings.svelte 의 {#if} 분기와 AGENTS.md '원본과 다르게 가는 것'을 읽어 구했다.
// 원본과 같은 모양인지는 parity/viewSettingOther.test.ts 가 원본을 mount 해 견준다.
function dbWith(extra: Record<string, unknown> = {}) {
    return createFakeDb({
        useLegacyGUI: false, hideApiKey: false, language: 'en',
        sdProvider: '', webUiUrl: '', sdSteps: 20, sdCFG: 7, sdConfig: { width: 512, height: 512, sampler_name: 'Euler a', enable_hr: false, denoising_strength: 0.7, hr_scale: 1.25, hr_upscaler: 'Latent' },
        NAIImgUrl: '', NAIApiKey: '', NAIImgModel: 'nai-diffusion-4-5-full',
        NAIImgConfig: { width: 1, height: 1, sampler: 'k_euler', noise_schedule: 'karras', steps: 28, scale: 5, cfg_rescale: 0, reference_mode: '', strength: 0.6, noise: 0, InfoExtracted: 1, reference_strength_multiple: [0.7] },
        NAII2I: false, openAIKey: '', dallEQuality: 'standard', stabilityKey: '', stabilityModel: 'ultra', stabllityStyle: '', comfyUiUrl: '', comfyConfig: { workflow: '', timeout: 30 },
        falToken: '', falModel: 'fal-ai/flux/dev', falLora: '', falLoraScale: 1, google: { accessToken: '' }, ImagenModel: 'imagen-4.0-generate-001', ImagenImageSize: '1K', ImagenAspectRatio: '1:1', ImagenPersonGeneration: 'allow_all',
        openaiCompatImage: { url: '', key: '', model: '', size: '1024x1024', quality: 'auto' },
        wavespeedImage: { key: '', model: '', loras: [], reference_mode: '', reference_image: '', reference_base64image: '' },
        ttsAutoSpeech: false, elevenLabKey: '', voicevoxUrl: '', huggingfaceKey: '', fishSpeechKey: '', emotionProcesser: 'submodel',
        hypaV3: false, hypav2: false, hanuraiEnable: false, supaModelType: 'none', hypaV3Presets: [createHypaV3Preset('Default'), createHypaV3Preset('Other <1>')], hypaV3PresetId: 0,
        hypaCustomSettings: { url: 'http://e', key: 'k', model: 'm' }, hypaModel: 'custom',
        ...extra,
    } as never)
}

async function render(extra: Record<string, unknown> = {}, prepare?: (t: ReturnType<typeof createTestView>) => void) {
    const t = createTestView({ db: dbWith(extra) as never })
    prepare?.(t)
    const view = async () => (await OtherBotSettings({}, t.ctx)).html
    return { ...t, view, got: await view() }
}
const has = (got: string, ...parts: string[]) => parts.forEach((p) => expect(got).toContain(p))
const lacks = (got: string, ...parts: string[]) => parts.forEach((p) => expect(got).not.toContain(p))
const tab = (text: string) => `<span>${text}</span></button>`

describe('OtherBotSettings: 하위 메뉴', () => {
    it('새 화면: 탭 넷과 긴 기억 칸 하나. 칸은 disabled 라 머리 단추가 없다', async () => {
        const { got } = await render()
        has(got, 'Other Bots', tab('Long Term Memory'), tab('TTS'), tab('Emotion Images'), tab('Image Generation'), A.setSubmenu)
        // 현재 탭만 bg-darkbutton
        expect(got.match(/bg-darkbutton/g)?.length).toBe(1)
        has(got, 'Type')
        lacks(got, 'Auto Speech', 'Provider', ACCORDION_ACTION.toggle)
        // 원본 두 번째 탭의 class 는 'p2'(오타)
        has(got, 'class="p2 flex-1 border-r border-darkborderc"')
    })

    it('탭마다 그 탭의 칸만 그린다', async () => {
        for (const [index, present, absent] of [
            [1, ['Auto Speech', 'ElevenLabs API key', 'fish-speech API Key'], ['Type', 'Provider']],
            [2, ['Emotion Method', 'Ax. Model', 'MiniLM-L6-v2'], ['Auto Speech']],
            [3, ['Image Generation Provider', 'Stable Diffusion WebUI', 'WaveSpeedAI'], ['Auto Speech', 'Emotion Method']],
        ] as const) {
            const { got } = await render({}, (t) => otherBotSettingsLocalState(t.session.local, t.db).submenu.set(index))
            has(got, ...present)
            lacks(got, ...absent)
        }
    })

    it('옛 화면(-1): 탭이 없고 칸 넷의 머리 단추가 있다. 칸은 열려야 안쪽이 나온다', async () => {
        const t = await render({ useLegacyGUI: true })
        lacks(t.got, tab('TTS'))
        has(t.got, 'Image Generation', 'TTS', 'Emotion Images', 'Long Term Memory', ACCORDION_ACTION.toggle)
        lacks(t.got, 'Auto Speech', 'Emotion Method', 'Image Generation Provider', 'Preset')
        for (const instance of ['OtherBotSettings/tts', 'OtherBotSettings/emotionImage', 'OtherBotSettings/imageGeneration', 'OtherBotSettings/longTermMemory']) {
            accordionLocalState(t.session.local, instanceKey(instance)).open.set(true)
        }
        has(await t.view(), 'Auto Speech', 'Emotion Method', 'Image Generation Provider', 'Type')
    })
})

describe('OtherBotSettings: 그림 생성 공급자', () => {
    const image = (extra: Record<string, unknown>) => render({ ...extra }, (t) => otherBotSettingsLocalState(t.session.local, t.db).submenu.set(3))

    it('공급자 select: 목록과 옛 ComfyUI 선택지(지금이 comfy 일 때만)', async () => {
        const none = (await image({ sdProvider: '' })).got
        has(none, 'Image Generation Provider', '>None</option>', 'Stable Diffusion WebUI', 'Novel AI', 'Dall-E', 'Stability API', 'Fal.ai', '>ComfyUI</option>', 'Imagen', 'OpenAI Compatible', 'WaveSpeedAI')
        lacks(none, 'ComfyUI (Legacy)')
        has((await image({ sdProvider: 'comfy' })).got, 'ComfyUI (Legacy)')
    })

    it('공급자마다 칸이 나온다', async () => {
        const cases: [string, Record<string, unknown>, string[], string[]][] = [
            ['webui', {}, ['You must use WebUI with --api flag', 'you must use ngrok or other tunnels', 'WebUI Request URL', 'CFG Scale', 'Sampler', 'Enable Hires'], ['denoising_strength']],
            ['webui', { sdConfig: { enable_hr: true, width: 1, height: 1, sampler_name: '', denoising_strength: 0.7, hr_scale: 1, hr_upscaler: 'L' } }, ['denoising_strength', 'hr_scale', 'Upscaler'], []],
            ['dalle', {}, ['OpenAI API Key', 'Dall-E Quality', 'HD'], ['Stability API Key']],
            ['stability', {}, ['Stability API Key', 'Stability Model', 'SD3 Large'], ['SD Core Style']],
            ['stability', { stabilityModel: 'core' }, ['SD Core Style', 'Neon Punk'], []],
            ['fal', {}, ['Fal.ai API Key', 'Flux[Dev] with Lora'], ['Lora Weight']],
            ['fal', { falModel: 'fal-ai/flux-lora' }, ['Lora Model URL', 'Lora Weight'], []],
            ['comfyui', {}, ['ComfyUI Request URL', 'Timeout (sec)', A.importComfyWorkflow, 'lucide-hard-drive-upload'], ['Positive Text Node']],
            ['comfy', {}, ['The first image generated by the prompt will be selected. ', 'Positive Text Node: ID', 'Negative Text Node: ID'], [A.importComfyWorkflow]],
            ['Imagen', {}, ['GoogleAI API Key', 'Imagen 4 Ultra', 'Image size', 'Person generation'], []],
            ['Imagen', { ImagenModel: 'imagen-3.0-generate-002' }, ['Aspect ratio'], ['Image size']],
            ['openai-compat', {}, ['API URL', 'Image Size', 'Quality', 'dall-e-3'], []],
        ]
        for (const [provider, extra, present, absent] of cases) {
            const { got } = await image({ sdProvider: provider, ...extra })
            has(got, ...present)
            lacks(got, ...absent)
        }
    })

    it('NovelAI: 모델마다 표집기 목록과 체크 칸이 다르다', async () => {
        const v45 = (await image({ sdProvider: 'novelai', NAIImgModel: 'nai-diffusion-4-5-full' })).got
        has(v45, 'Novel AI Request URL', 'DPM++ 2M SDE', 'Noise Schedule', 'CFG rescale', 'Image Reference', 'Variety+', 'Enable I2I', 'Character Reference')
        lacks(v45, 'Use SMEA', 'Decrisp', 'Use legacy uc', 'DDIM')
        const v3 = (await image({ sdProvider: 'novelai', NAIImgModel: 'nai-diffusion-3' })).got
        has(v3, 'DDIM', 'Use SMEA', 'Use DYN', 'Variety+', 'Decrisp')
        lacks(v3, 'DPM++ 2M SDE', 'Character Reference', 'Use legacy uc')
        const v4 = (await image({ sdProvider: 'novelai', NAIImgModel: 'nai-diffusion-4-full' })).got
        has(v4, 'DPM++ 2M SDE', 'Use legacy uc', 'Variety+')
        lacks(v4, 'Use SMEA', 'Character Reference')
        // ddim 이면 SMEA, DYN 이 없다
        const ddim = (await image({ sdProvider: 'novelai', NAIImgModel: 'nai-diffusion-3', NAIImgConfig: { sampler: 'ddim_v3', reference_mode: '' } })).got
        lacks(ddim, 'Use SMEA', 'Use DYN')
    })

    it('NovelAI: 참조 방식과 I2I 칸', async () => {
        const vibeNone = (await image({ sdProvider: 'novelai', NAIImgConfig: { reference_mode: 'vibe', sampler: 'k_euler' } })).got
        has(vibeNone, 'Upload<br>Vibe', A.uploadVibe)
        lacks(vibeNone, 'Vibe Model', 'Delete')
        const vibe = (await image({
            sdProvider: 'novelai',
            NAIImgConfig: {
                reference_mode: 'vibe', sampler: 'k_euler', vibe_model_selection: 'v4full', InfoExtracted: 0.5, reference_strength_multiple: [0.4],
                vibe_data: { thumbnail: 'data:image/png;base64,AA', encodings: { v4full: { a: { params: { information_extracted: 1 } }, b: { params: { information_extracted: 0.5 } } }, 'v4-5curated': {} } },
            },
        })).got
        has(vibe, 'alt="Vibe Preview"', 'Delete', A.deleteVibe, 'Vibe Model', 'nai-diffusion-4-full', 'nai-diffusion-4-5-curated', 'Information Extracted', 'Reference Strength Multiple', '0.40', A.setVibeModel, A.setVibeInfoExtracted)
        lacks(vibe, 'nai-diffusion-4-curated<', 'Upload<br>Vibe')
        // 고른 정보 값이 선택돼 있다
        expect(vibe).toMatch(/<option value="0.5" class="bg-darkbg appearance-none" selected="">0.5<\/option>/)
        const character = (await image({ sdProvider: 'novelai', NAIImgModel: 'nai-diffusion-4-5-curated', NAIImgConfig: { reference_mode: 'character', sampler: 'k_euler', character_image: '' } })).got
        has(character, 'Upload<br>Image', A.uploadNaiCharacterImage, "Leave blank to use the character&#039;s default image.".replace('&#039;', "'"), 'Style Aware')
        lacks(character, 'Delete')
        const i2i = await image({ sdProvider: 'novelai', NAIImgConfig: { reference_mode: '', sampler: 'k_euler', image: 'x.png', strength: 0.6, noise: 0 }, NAII2I: true }, )
        has(i2i.got, 'Strength', 'Noise', 'Delete', A.deleteNaiImage)
    })

    it('WaveSpeed: 모델 목록을 받기 전과 받은 뒤', async () => {
        const t = await image({ sdProvider: 'wavespeed', wavespeedImage: { key: 'k', model: 'saved/model', loras: [], reference_mode: '', reference_image: '', reference_base64image: '' } })
        has(t.got, 'Refresh Models', 'Search models...', 'Select a model...', '> saved/model</option>'.replace('> ', '>'), 'Model does not support LoRA', 'Model does not support image input')
        lacks(t.got, 'LoRA 1 URL')
        const s = otherBotSettingsLocalState(t.session.local, t.db)
        s.wavespeedModels.set([
            { model_id: 'a/alpha', name: 'Alpha', base_price: 0.1, supportsImageInput: true, supportsLoras: false },
            { model_id: 'z/zeta', name: 'Zeta <z>', base_price: 0.5, supportsImageInput: false, supportsLoras: true },
        ])
        let got = await t.view()
        has(got, 'Alpha (price: 0.1) [✓ Image] [✗ LoRA]', 'Zeta &lt;z&gt; (price: 0.5) [✗ Image] [✓ LoRA]')
        lacks(got, '>saved/model<')
        s.wavespeedSearchQuery.set('  zeta ')
        got = await t.view()
        has(got, 'Zeta')
        lacks(got, 'Alpha (price')
        s.isWavespeedLoading.set(true)
        has(await t.view(), 'Loading...', 'disabled')
        // LoRA 를 받는 모델이면 칸 셋, 이미지 입력을 받는 모델이면 참조 방식
        t.db.wavespeedImage.model = 'z/zeta'
        got = await t.view()
        has(got, 'LoRA 1 URL (optional)', 'LoRA 2 URL (optional)', 'LoRA 3 URL (optional)', 'Only .safetensors files are supported')
        t.db.wavespeedImage.model = 'a/alpha'
        t.db.wavespeedImage.reference_mode = 'image'
        got = await t.view()
        has(got, 'Upload Image', 'Use Character Image', 'Upload<br>Image', A.uploadWavespeedReference)
        t.db.wavespeedImage.reference_mode = 'character'
        has(await t.view(), "Use the character&#39;s default image.")
    })
})

describe('OtherBotSettings: TTS와 감정 그림', () => {
    it('TTS 의 키 칸과 자동 읽기', async () => {
        const { got } = await render({ ttsAutoSpeech: true, elevenLabKey: 'e <1>' }, (t) => otherBotSettingsLocalState(t.session.local, t.db).submenu.set(1))
        has(got, 'Auto Speech', 'ElevenLabs API key', 'e &lt;1&gt;', 'VOICEVOX URL', 'OpenAI Key', 'NovelAI API key', 'pst-...', 'Huggingface Key', 'hf_...', 'fish-speech API Key')
        expect(got).toMatch(/alt="Auto Speech" checked/)
    })

    it('감정 그림 방법: 원본의 선택지 이름 그대로', async () => {
        const { got } = await render({ emotionProcesser: 'embedding' }, (t) => otherBotSettingsLocalState(t.session.local, t.db).submenu.set(2))
        has(got, 'Ax. Model', 'MiniLM-L6-v2')
        expect(got).toMatch(/<option value="embedding" class="bg-darkbg appearance-none" selected="">/)
    })
})

describe('OtherBotSettings: 긴 기억', () => {
    it('기억 방식 select 는 None 과 HypaV3 만 있다(제외하는 기능). 다른 방식의 칸은 없다', async () => {
        const { got } = await render({ hypaV3: false, hypav2: true, hanuraiEnable: false, supaModelType: 'distilbart' })
        has(got, '>None</option>', 'HypaMemory V3', A.setHypaType)
        lacks(got, 'SupaMemory', 'HypaMemory V2', 'HanuraiMemory', 'distilbart', 'Chunk Size', 'Max Supa Chunk Size')
        // 원본 1001-1005행: hypav2 가 참이면 select 값은 'hypaV2' 이다. 이쪽 선택지에는 없으므로 어느 option 에도 selected 가 없다.
        expect(got).not.toMatch(/<option value="(none|hypaV3)"[^>]*selected/)
        lacks(got, 'Preset')
    })

    it('기억 방식 select 의 값은 원본 순서(hypaV3, hypav2, supaModelType, hanuraiEnable)로 정한다', async () => {
        const cases: [Record<string, unknown>, string | null][] = [
            [{ hypaV3: true, hypav2: true }, 'hypaV3'],
            [{ hypaV3: false, hypav2: false, supaModelType: 'distilbart' }, null],
            [{ hypaV3: false, hypav2: false, supaModelType: 'none', hanuraiEnable: true }, null],
            [{ hypaV3: false, hypav2: false, supaModelType: 'none', hanuraiEnable: false }, 'none'],
        ]
        for (const [over, selected] of cases) {
            const { got } = await render(over)
            const marks = [...got.matchAll(/<option value="(none|hypaV3)"[^>]*selected/g)].map((m) => m[1])
            expect(marks, JSON.stringify(over)).toEqual(selected ? [selected] : [])
        }
    })

    it('HypaV3 가 켜져 있어도 다른 방식의 깃발이 함께 켜져 있으면 HypaV3 칸을 그리지 않는다(원본은 그 방식의 칸을 먼저 그렸다)', async () => {
        for (const extra of [{ hypav2: true }, { hanuraiEnable: true }]) {
            const { got } = await render({ hypaV3: true, ...extra })
            lacks(got, 'Preset', 'Summarization Prompt')
            // select 의 값은 원본 1001-1005행대로 'hypaV3' 이다(칸을 그리는 조건과 다르다)
            expect(got).toMatch(/<option value="hypaV3" class="bg-darkbg appearance-none" selected="">/)
        }
    })

    it('임베딩: 선택 없이 사용자 지정 칸만 늘 나온다(바꾸는 기능). 다른 임베딩 칸은 없다', async () => {
        for (const hypaModel of ['custom', 'MiniLM', 'openai3small', 'voyageContext3']) {
            const { got } = await render({ hypaModel })
            has(got, 'Embedding', 'URL', 'Key/Password', 'Request Model', 'http://e')
            lacks(got, 'MiniLM L6 v2', 'Nomic', 'OpenAI API Key', 'Voyage API Key', 'OpenAI Ada', 'Custom (OpenAI-compatible)')
        }
        // 도움말 단추가 임베딩 글 옆에 있다
        expect((await render()).got).toMatch(/Embedding <button[^>]*lib\/Others\/Help.svelte#showHelp/)
    })

    it('HypaV3: 설명, 프리셋 select 와 단추 다섯, 요약 모델은 subModel 하나', async () => {
        const { got } = await render({ hypaV3: true, hypaV3PresetId: 1 })
        has(got, 'HypaMemory V3 is a long-term memory system', 'Preset', A.setHypaPresetId, A.addHypaPreset, A.renameHypaPreset, A.removeHypaPreset, A.exportHypaPreset, A.importHypaPreset)
        has(got, 'Default</option>', 'Other &lt;1&gt;</option>')
        expect(got).toMatch(/<option value="1" class="bg-darkbg appearance-none" selected="">Other &lt;1&gt;<\/option>/)
        has(got, 'SupaMemory Model', 'Auxiliary Model')
        lacks(got, 'Qwen3')
        for (const icon of ['PlusIcon', 'PencilIcon', 'TrashIcon', 'DownloadIcon', 'HardDriveUploadIcon']) {
            has(got, `lucide-${icon.replace(/Icon$/, '').replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase()}`)
        }
        // 고른 프리셋(1)의 settings 칸으로 보낸다
        has(got, '&quot;path&quot;:[&quot;hypaV3Presets&quot;,1,&quot;settings&quot;,&quot;memoryTokensRatio&quot;]')
    })

    it('HypaV3: 최대 비율은 센 값이 있을 때만 나온다(없으면 아무것도 없다, 오류면 오류 글)', async () => {
        const t = await render({ hypaV3: true })
        lacks(t.got, 'Max Memory Tokens Ratio (Estimated)', 'Unable to calculate')
        const state = otherBotSettingsLocalState(t.session.local, t.db).maxMemoryRatio
        state.set({ status: 'done', value: 0.77 })
        const done = await t.view()
        has(done, 'Max Memory Tokens Ratio (Estimated)', 'value="0.77"', 'disabled')
        state.set({ status: 'error' })
        const failed = await t.view()
        has(failed, 'Unable to calculate Max Memory Tokens Ratio', 'text-red-400')
        lacks(failed, 'Max Memory Tokens Ratio (Estimated)')
    })

    it('HypaV3: 무작위 비율은 1 - 최근 - 비슷한 것(소수 둘째 자리)이고, 추가 요약 비율 슬라이더의 최대는 1 - 기억 비율이다', async () => {
        const presets = [createHypaV3Preset('P', { recentMemoryRatio: 0.3, similarMemoryRatio: 0.45, memoryTokensRatio: 0.25 })]
        const { got } = await render({ hypaV3: true, hypaV3Presets: presets, hypaV3PresetId: 0 })
        has(got, 'value="0.25"', 'aria-valuemax="0.75"')
    })

    it('고급 설정 칸은 열려야 안쪽이 나온다. 실험 구현 여부에 따라 칸이 다르다', async () => {
        const t = await render({ hypaV3: true })
        has(t.got, 'Advanced Settings')
        lacks(t.got, 'Use Experimental Implementation')
        accordionLocalState(t.session.local, instanceKey('OtherBotSettings/hypaAdvanced')).open.set(true)
        const closed = await t.view()
        has(closed, 'Use Experimental Implementation', 'Always Toggle On', 'Enable Similarity Correction')
        lacks(closed, 'Summarization Requests Per Minute')
        const experimental = (await render({ hypaV3: true, hypaV3Presets: [createHypaV3Preset('P', { useExperimentalImpl: true })] }, (x) => {
            accordionLocalState(x.session.local, instanceKey('OtherBotSettings/hypaAdvanced')).open.set(true)
        })).got
        has(experimental, 'Summarization Requests Per Minute', 'Summarization Max Concurrent', 'Embedding Requests Per Minute', 'Embedding Max Concurrent')
        lacks(experimental, 'Enable Similarity Correction')
    })

    it('프리셋 settings 가 없으면 설정 칸은 없고 안쪽 여백만 있다', async () => {
        const { got } = await render({ hypaV3: true, hypaV3Presets: [] })
        has(got, 'Preset', 'mb-8')
        lacks(got, 'Summarization Prompt', 'Advanced Settings')
    })

    it('영역은 DB 와 이 쪽의 지역 상태가 바뀔 때 다시 그린다', async () => {
        const t = await render()
        const ids = t.ctx.regions.ids()
        expect(ids.some((id) => id.includes('OtherBotSettings.svelte'))).toBe(true)
        const record = t.ctx.regions.get(ids.find((id) => id.includes('OtherBotSettings.svelte'))!)!
        expect(record.deps).toContain('DBState')
    })
})
