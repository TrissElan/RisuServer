import * as fflate from 'fflate'
import { describe, expect, it } from 'vitest'
import { generateAIImage } from './generateAIImage'
import { fail, makeChar, makeKit, ok } from './imagegen.testkit'

const char = makeChar()
const zipOf = (name: string, bytes: number[]) => fflate.zipSync({ [name]: new Uint8Array(bytes) })

describe('novelai 요청(원본 stableDiff.ts:123-358)', () => {
    it('프롬프트 괄호 바꾸기, 매개변수, 난수 두 개', async () => {
        const k = makeKit({ sdProvider: 'novelai' })
        k.randoms.push(0.5, 0.25)
        k.fetchResults.push(ok(zipOf('a.png', [1, 2, 3])))
        const r = await generateAIImage(k.ctx, 'a (b) \\(c\\)', char, 'neg', 'inlay')
        expect(r).toBe('data:image/png;base64,AQID')
        const c = k.calls[0]
        expect(c.url).toBe('https://image.novelai.net/ai/generate-image')
        expect(c.arg.rawResponse).toBe(true)
        expect(c.arg.headers).toEqual({ Authorization: 'Bearer naikey' })
        const b = c.arg.body
        expect(b.input).toBe('a {b} (c)')
        expect(b.model).toBe('nai-diffusion-4-5-full')
        expect(b.action).toBe('generate')
        expect(b.parameters).toEqual({
            params_version: 3, add_original_image: true, cfg_rescale: 0, controlnet_strength: 1, dynamic_thresholding: false, n_samples: 1,
            width: 832, height: 1216, sampler: 'k_euler', steps: 28, scale: 5, negative_prompt: 'neg', sm: undefined, sm_dyn: undefined,
            noise_schedule: 'karras', normalize_reference_strength_multiple: true, ucPreset: 3, uncond_scale: 1, qualityToggle: false,
            legacy_v3_extend: false, legacy: false, autoSmea: false, use_coords: false, legacy_uc: false,
            v4_prompt: { caption: { base_caption: 'a {b} (c)', char_captions: [] }, use_coords: false, use_order: true },
            v4_negative_prompt: { caption: { base_caption: 'neg', char_captions: [] }, legacy_uc: false },
            reference_image_multiple: [], reference_strength_multiple: [], image: undefined, strength: undefined, noise: undefined,
            seed: 2147483648, extra_noise_seed: 1073741824, prefer_brownian: true, deliberate_euler_ancestral_bug: false, skip_cfg_above_sigma: null,
            director_reference_images: [], director_reference_descriptions: [], director_reference_information_extracted: [], director_reference_strength_values: [],
        })
    })

    it('방향 지정은 너비와 높이만 바꾼다', async () => {
        const k = makeKit({ sdProvider: 'novelai' })
        k.fetchResults.push(ok(zipOf('a.png', [1])))
        await generateAIImage(k.ctx, 'p', char, 'n', 'inlay', { orientation: 'landscape' })
        expect(k.calls[0].arg.body.parameters.width).toBe(1216)
        expect(k.calls[0].arg.body.parameters.height).toBe(832)
    })

    it('모델 3·2 계열은 decrisp, sm 을, 3 계열은 sm_dyn 을 넣는다', async () => {
        const k = makeKit({ sdProvider: 'novelai', NAIImgModel: 'nai-diffusion-3', NAIImgConfig: { ...makeKit().db.NAIImgConfig, decrisp: true, sm: true, sm_dyn: true } })
        k.fetchResults.push(ok(zipOf('a.png', [1])))
        await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')
        const p = k.calls[0].arg.body.parameters
        expect([p.dynamic_thresholding, p.sm, p.sm_dyn]).toEqual([true, true, true])
        const k2 = makeKit({ sdProvider: 'novelai', NAIImgModel: 'nai-diffusion-2', NAIImgConfig: { ...makeKit().db.NAIImgConfig, decrisp: true, sm: true, sm_dyn: true } })
        k2.fetchResults.push(ok(zipOf('a.png', [1])))
        await generateAIImage(k2.ctx, 'p', char, 'n', 'inlay')
        const p2 = k2.calls[0].arg.body.parameters
        expect([p2.dynamic_thresholding, p2.sm, p2.sm_dyn]).toEqual([true, true, undefined])
    })

    it('Variety+: 4 계열은 0.01889, 4.5 계열은 0.05766 (너비 x 높이는 방향과 상관없이 설정값)', async () => {
        const cfg = { ...makeKit().db.NAIImgConfig, variety_plus: true }
        const k = makeKit({ sdProvider: 'novelai', NAIImgModel: 'nai-diffusion-4-full', NAIImgConfig: cfg })
        k.fetchResults.push(ok(zipOf('a.png', [1])))
        await generateAIImage(k.ctx, 'p', char, 'n', 'inlay', { orientation: 'portrait' })
        expect(k.calls[0].arg.body.parameters.skip_cfg_above_sigma).toBe(Math.sqrt(832 * 1216) * 0.01889)
        const k2 = makeKit({ sdProvider: 'novelai', NAIImgModel: 'nai-diffusion-4-5-curated', NAIImgConfig: cfg })
        k2.fetchResults.push(ok(zipOf('a.png', [1])))
        await generateAIImage(k2.ctx, 'p', char, 'n', 'inlay')
        expect(k2.calls[0].arg.body.parameters.skip_cfg_above_sigma).toBe(Math.sqrt(832 * 1216) * 0.05766)
    })

    it('vibe: 선택한 모델의 인코딩과 강도를 넣는다', async () => {
        const vibe = { encodings: { 'v4-5full': { a: { encoding: 'ENC', params: { information_extracted: 1 } } } } }
        const cfg = { ...makeKit().db.NAIImgConfig, reference_mode: 'vibe', vibe_data: vibe, reference_strength_multiple: [0.9] }
        const k = makeKit({ sdProvider: 'novelai', NAIImgConfig: cfg })
        k.fetchResults.push(ok(zipOf('a.png', [1])))
        await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')
        const p = k.calls[0].arg.body.parameters
        expect(p.reference_image_multiple).toEqual(['ENC'])
        expect(p.reference_strength_multiple).toEqual([0.9])
    })

    it('vibe: 강도가 없으면 0.5, vibe_model_selection 이 있으면 information_extracted 가 맞는 인코딩', async () => {
        const vibe = { encodings: { v4full: { a: { encoding: 'A', params: { information_extracted: 0.5 } }, b: { encoding: 'B', params: { information_extracted: 1 } } } } }
        const cfg = { ...makeKit().db.NAIImgConfig, reference_mode: 'vibe', vibe_data: vibe, vibe_model_selection: 'v4full', InfoExtracted: 0.5 }
        const k = makeKit({ sdProvider: 'novelai', NAIImgModel: 'nai-diffusion-4-full', NAIImgConfig: cfg })
        k.fetchResults.push(ok(zipOf('a.png', [1])))
        await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')
        const p = k.calls[0].arg.body.parameters
        expect(p.reference_image_multiple).toEqual(['A'])
        expect(p.reference_strength_multiple).toEqual([0.5])
    })

    it('캐릭터 참조: 캐릭터 그림을 1472 검은 바탕으로 맞춰 넣는다', async () => {
        const cfg = { ...makeKit().db.NAIImgConfig, reference_mode: 'character', style_aware: true, legacy_uc: true }
        const k = makeKit({ sdProvider: 'novelai', NAIImgConfig: cfg })
        k.images['assets/char.png'] = new Uint8Array([7, 7])
        k.fetchResults.push(ok(zipOf('a.png', [1])))
        await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')
        expect(k.fitCalls.length).toBe(1)
        expect(k.fitCalls[0].size).toBe(1472)
        expect([...k.fitCalls[0].data]).toEqual([7, 7])
        const p = k.calls[0].arg.body.parameters
        expect(p.director_reference_images).toEqual(['CQkJ'])
        expect(p.director_reference_descriptions).toEqual([{ caption: { base_caption: 'character&style', char_captions: [] }, legacy_uc: true }])
        expect(p.director_reference_information_extracted).toEqual([1])
        expect(p.director_reference_strength_values).toEqual([1])
    })

    it('캐릭터 참조: 4.5 가 아닌 모델에서는 하지 않는다. 설정한 그림이 있으면 그 base64 를 쓴다', async () => {
        const cfg = { ...makeKit().db.NAIImgConfig, reference_mode: 'character' }
        const k = makeKit({ sdProvider: 'novelai', NAIImgModel: 'nai-diffusion-4-full', NAIImgConfig: cfg })
        k.fetchResults.push(ok(zipOf('a.png', [1])))
        await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')
        expect(k.fitCalls).toEqual([])
        const cfg2 = { ...cfg, character_image: 'x.png', character_base64image: 'AQID' }
        const k2 = makeKit({ sdProvider: 'novelai', NAIImgConfig: cfg2 })
        k2.fetchResults.push(ok(zipOf('a.png', [1])))
        await generateAIImage(k2.ctx, 'p', char, 'n', 'inlay')
        expect([...k2.fitCalls[0].data]).toEqual([1, 2, 3])
    })

    it('그릴 수 없는 그림이면 오류로 알리고 false (AGENTS.md: 고치는 원본 결함)', async () => {
        const cfg = { ...makeKit().db.NAIImgConfig, reference_mode: 'character' }
        const k = makeKit({ sdProvider: 'novelai', NAIImgConfig: cfg })
        k.images['assets/char.png'] = new Uint8Array([7])
        k.fitFail.error = new Error('cannot draw')
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).toBe(false)
        expect(k.errors).toEqual([k.fitFail.error])
        expect(k.calls).toEqual([])
    })

    it('img2img: 캐릭터 그림을 image 로, strength 와 noise 기본값', async () => {
        const k = makeKit({ sdProvider: 'novelai', NAII2I: true, NAIImgConfig: { ...makeKit().db.NAIImgConfig, strength: 0, noise: 0 } })
        k.images['assets/char.png'] = new Uint8Array([1, 2, 3])
        k.fetchResults.push(ok(zipOf('a.png', [1])))
        await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')
        const b = k.calls[0].arg.body
        expect(b.action).toBe('img2img')
        expect(b.parameters.image).toBe('AQID')
        expect(b.parameters.strength).toBe(0.7)
        expect(b.parameters.noise).toBe(0)
    })

    it('img2img 인데 그림이 없으면 원본은 빈 요청 {} 로 부른다', async () => {
        const k = makeKit({ sdProvider: 'novelai', NAII2I: true })
        k.fetchResults.push(ok(zipOf('a.png', [1])))
        await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')
        expect(k.calls[0].arg).toEqual({})
    })
})

describe('novelai 응답', () => {
    it('inlay 가 아니면 감정 그림. zip 안의 첫 jpg/jpeg/png 를 image/png data URL 로', async () => {
        const k = makeKit({ sdProvider: 'novelai' })
        k.fetchResults.push(ok(fflate.zipSync({ 'note.txt': new Uint8Array([0]), 'x.JPG': new Uint8Array([1, 2, 3]) })))
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'r')).toBe('r')
        expect(k.emotions).toEqual([{ chaId: 'cha1', emotions: [['data:image/png;base64,AQID', 'data:image/png;base64,AQID', 1000]] }])
    })
    it('실패 응답은 바이트를 글자로 알린다. inlay 는 빈 글자, 아니면 false', async () => {
        const k = makeKit({ sdProvider: 'novelai' })
        k.fetchResults.push({ ok: false, data: new TextEncoder().encode('quota'), headers: {}, status: 402 }, { ok: false, data: new TextEncoder().encode('quota2'), headers: {}, status: 402 })
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).toBe('')
        expect(await generateAIImage(k.ctx, 'p', char, 'n', '')).toBe(false)
        expect(k.errors).toEqual(['quota', 'quota2'])
    })
    it('zip 에 그림이 없으면 예외를 알리고 false', async () => {
        const k = makeKit({ sdProvider: 'novelai' })
        k.fetchResults.push(ok(fflate.zipSync({ 'note.txt': new Uint8Array([0]) })))
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).toBe(false)
        expect((k.errors[0] as Error).message).toBe('No image found in ZIP file')
    })
    it('요청 자체가 실패하면 알리고 false', async () => {
        const k = makeKit({ sdProvider: 'novelai' })
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).toBe(false)
        expect((k.errors[0] as Error).message).toContain('no fake globalFetch')
    })
    it('fail 헬퍼 사용 확인', () => {
        expect(fail('x').ok).toBe(false)
    })
})
