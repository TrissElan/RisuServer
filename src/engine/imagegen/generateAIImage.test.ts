import { describe, expect, it } from 'vitest'
import { generateAIImage } from './generateAIImage'
import { fail, makeChar, makeKit, ok } from './imagegen.testkit'

const char = makeChar()

describe('generateAIImage 공급자 고르기', () => {
    it('sdProvider 가 비었거나 모르는 값이면 아무것도 부르지 않고 빈 글자를 준다', async () => {
        for (const p of ['', 'unknown']) {
            const k = makeKit({ sdProvider: p })
            expect(await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).toBe('')
            expect(k.calls).toEqual([])
            expect(k.errors).toEqual([])
        }
    })
})

describe('webui', () => {
    const body = {
        width: 512, height: 768, seed: -1, steps: 30, cfg_scale: 7, prompt: 'p', negative_prompt: 'n', sampler_name: 'Euler a',
        enable_hr: false, denoising_strength: 0.5, hr_scale: 1.5, hr_upscaler: 'Latent',
    }
    it('요청 주소와 본문(원본 stableDiff.ts:70-91)', async () => {
        const k = makeKit({ sdProvider: 'webui' })
        k.fetchResults.push(ok({ images: ['AAA'] }))
        await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')
        expect(k.calls).toEqual([{ kind: 'globalFetch', url: 'http://127.0.0.1:7860/sdapi/v1/txt2img', arg: { body, headers: { 'Content-Type': 'application/json' } } }])
    })
    it('inlay 성공은 data URL', async () => {
        const k = makeKit({ sdProvider: 'webui' })
        k.fetchResults.push(ok({ images: ['AAA'] }))
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).toBe('data:image/png;base64,AAA')
        expect(k.emotions).toEqual([])
    })
    it('inlay 실패는 오류 알림 뒤 빈 글자', async () => {
        const k = makeKit({ sdProvider: 'webui' })
        k.fetchResults.push(fail({ detail: 'x' }))
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).toBe('')
        expect(k.errors).toEqual(['{"detail":"x"}'])
    })
    it('inlay 가 아니면 감정 그림 자리에 넣고 returnSdData 를 준다', async () => {
        const k = makeKit({ sdProvider: 'webui' })
        k.fetchResults.push(ok({ images: ['AAA'] }))
        expect(await generateAIImage(k.ctx, 'p', char, 'n', '')).toBe('')
        expect(k.emotions).toEqual([{ chaId: 'cha1', emotions: [['data:image/png;base64,AAA', 'data:image/png;base64,AAA', 1000]] }])
        const k2 = makeKit({ sdProvider: 'webui' })
        k2.fetchResults.push(ok({ images: ['AAA'] }))
        expect(await generateAIImage(k2.ctx, 'p', char, 'n', 'keep')).toBe('keep')
    })
    it('inlay 가 아니고 실패하면 false', async () => {
        const k = makeKit({ sdProvider: 'webui' })
        k.fetchResults.push(fail('bad'))
        expect(await generateAIImage(k.ctx, 'p', char, 'n', '')).toBe(false)
        expect(k.errors).toEqual(['"bad"'])
    })
    it('images 가 없으면 예외를 알리고 false', async () => {
        const k = makeKit({ sdProvider: 'webui' })
        k.fetchResults.push(ok({}))
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).toBe(false)
        expect(k.errors.length).toBe(1)
        expect(k.errors[0]).toBeInstanceOf(TypeError)
    })
})

describe('dalle', () => {
    it('요청(원본 stableDiff.ts:393-404)과 inlay 결과', async () => {
        const k = makeKit({ sdProvider: 'dalle', dallEQuality: '' })
        k.fetchResults.push(ok({ data: [{ b64_json: 'BBB' }] }))
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).toBe('data:image/png;base64,BBB')
        expect(k.calls).toEqual([{ kind: 'globalFetch', url: 'https://api.openai.com/v1/images/generations', arg: {
            body: { prompt: 'p', model: 'dall-e-3', response_format: 'b64_json', style: 'natural', quality: 'standard' },
            headers: { Authorization: 'Bearer oaikey' },
        } }])
    })
    it('inlay 에서 그림이 없으면 알리고 빈 글자', async () => {
        const k = makeKit({ sdProvider: 'dalle' })
        k.fetchResults.push(ok({ data: [] }))
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).toBe('')
        expect(k.errors).toEqual(['{"data":[]}'])
    })
    it('inlay 가 아닐 때 성공이면 감정 그림, 실패 본문은 바이트로 읽어 알린다', async () => {
        const k = makeKit({ sdProvider: 'dalle' })
        k.fetchResults.push(ok({ data: [{ b64_json: 'BBB' }] }))
        expect(await generateAIImage(k.ctx, 'p', char, 'n', '')).toBe('')
        expect(k.emotions[0].emotions[0][0]).toBe('data:image/png;base64,BBB')
        const k2 = makeKit({ sdProvider: 'dalle' })
        k2.fetchResults.push({ ok: false, data: new TextEncoder().encode('denied'), headers: {}, status: 400 })
        expect(await generateAIImage(k2.ctx, 'p', char, 'n', '')).toBe(false)
        expect(k2.errors).toEqual(['denied'])
    })
    it('inlay 가 아니고 성공인데 그림이 없으면 false', async () => {
        const k = makeKit({ sdProvider: 'dalle' })
        k.fetchResults.push(ok({ data: [{}] }))
        expect(await generateAIImage(k.ctx, 'p', char, 'n', '')).toBe(false)
        expect(k.errors).toEqual(['{"data":[{}]}'])
    })
    it('예외는 잡지 않고 부른 쪽으로 나간다', async () => {
        const k = makeKit({ sdProvider: 'dalle' })
        await expect(generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).rejects.toThrow('no fake globalFetch')
    })
})

describe('stability', () => {
    const png = new Uint8Array([1, 2, 3])
    const plain = (okFlag = true) => ({ ok: okFlag, headers: new Headers({ 'content-type': 'application/json' }), arrayBuffer: async () => png.buffer as ArrayBuffer })
    it('sd3 계열: negative_prompt 와 model 을 넣고 sd3 주소', async () => {
        const k = makeKit({ sdProvider: 'stability' })
        k.plainResults.push(plain())
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).toBe('data:image/png;base64,AQID')
        const c = k.calls[0]
        expect(c.url).toBe('https://api.stability.ai/v2beta/stable-image/generate/sd3')
        expect(c.arg.method).toBe('POST')
        expect(c.arg.headers).toEqual({ authorization: 'Bearer stkey', accept: 'image/*' })
        expect([...(c.arg.body as any).entries()]).toEqual([['prompt', 'p'], ['negative_prompt', 'n'], ['model', 'sd3-large']])
    })
    it('core 는 style_preset 만, ultra 는 negative_prompt 만', async () => {
        const k = makeKit({ sdProvider: 'stability', stabilityModel: 'core', stabllityStyle: 'anime' })
        k.plainResults.push(plain())
        await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')
        expect(k.calls[0].url.endsWith('/core')).toBe(true)
        expect([...(k.calls[0].arg.body as any).entries()]).toEqual([['prompt', 'p'], ['style_preset', 'anime']])
        const k2 = makeKit({ sdProvider: 'stability', stabilityModel: 'ultra' })
        k2.plainResults.push(plain())
        await generateAIImage(k2.ctx, 'p', char, 'n', 'inlay')
        expect(k2.calls[0].url.endsWith('/ultra')).toBe(true)
        expect([...(k2.calls[0].arg.body as any).entries()]).toEqual([['prompt', 'p'], ['negative_prompt', 'n']])
    })
    it('응답이 실패면 본문 글자를 알리고 false. 성공이면 감정 그림에 넣는다', async () => {
        const k = makeKit({ sdProvider: 'stability' })
        k.plainResults.push({ ok: false, headers: new Headers(), arrayBuffer: async () => new TextEncoder().encode('nope').buffer as ArrayBuffer })
        expect(await generateAIImage(k.ctx, 'p', char, 'n', '')).toBe(false)
        expect(k.errors).toEqual(['nope'])
        const k2 = makeKit({ sdProvider: 'stability' })
        k2.plainResults.push(plain())
        expect(await generateAIImage(k2.ctx, 'p', char, 'n', 'x')).toBe('x')
        expect(k2.emotions[0].emotions[0][0]).toBe('data:image/png;base64,AQID')
    })
})

describe('kei', () => {
    it('주소 기본값은 hubUrl + /kei. 계정이 없으면 x-api-key 는 undefined 로 나가고 db.account 는 null 이 된다(원본 stableDiff.ts:589-593)', async () => {
        const k = makeKit({ sdProvider: 'kei' })
        k.fetchResults.push(ok({ success: true, data: 'data:image/png;base64,KK' }))
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).toBe('data:image/png;base64,KK')
        expect(k.calls).toEqual([{ kind: 'globalFetch', url: '/hub-proxy/kei/imaggen', arg: { body: { prompt: 'p' }, headers: { 'x-api-key': undefined } } }])
        expect('x-api-key' in (k.calls[0].arg as any).headers).toBe(true)
        expect(k.db.account).toBeNull()
    })
    it('db 에 계정 토큰이 들어 있어도(옛 DB) 보내지 않고 db.account 는 건드리지 않는다', async () => {
        const account = { token: 'tk', id: 'u', data: {} }
        const k = makeKit({ sdProvider: 'kei', account })
        k.fetchResults.push(ok({ success: true, data: 'IMG' }))
        await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')
        expect((k.calls[0].arg as any).headers['x-api-key']).toBeUndefined()
        expect(k.db.account).toBe(account)
    })
    it('db.keiServerURL 이 있으면 그것을 쓴다. 실패면 message 를 알린다', async () => {
        const k = makeKit({ sdProvider: 'kei', keiServerURL: 'https://k.example', account: { token: 'tk' } })
        k.fetchResults.push(ok({ success: false, message: 'busy' }))
        expect(await generateAIImage(k.ctx, 'p', char, 'n', '')).toBe(false)
        expect(k.calls[0].url).toBe('https://k.example/imaggen')
        expect(k.errors).toEqual(['busy'])
    })
    it('inlay 가 아니면 감정 그림에 넣고 returnSdData', async () => {
        const k = makeKit({ sdProvider: 'kei', account: { token: 'tk' } })
        k.fetchResults.push(ok({ success: true, data: 'IMG' }))
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'r')).toBe('r')
        expect(k.emotions).toEqual([{ chaId: 'cha1', emotions: [['IMG', 'IMG', 1000]] }])
    })
})

describe('fal', () => {
    it('기본 모델 요청 본문(원본 stableDiff.ts:624-657)', async () => {
        const k = makeKit({ sdProvider: 'fal' })
        k.fetchResults.push(ok({ images: [{ url: 'https://u/x.png' }] }))
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).toBe('https://u/x.png')
        expect(k.calls).toEqual([{ kind: 'globalFetch', url: 'https://fal.run/fal-ai/flux/dev', arg: {
            headers: { Authorization: 'Key faltoken', 'Content-Type': 'application/json' }, method: 'POST',
            body: { prompt: 'p', enable_safety_checker: false, sync_mode: true, image_size: { width: 512, height: 768 } },
        } }])
    })
    it('flux-lora 는 civitai 경로를 바꾸고, flux-pro 는 안전 검사 키를 뺀다', async () => {
        const k = makeKit({ sdProvider: 'fal', falModel: 'fal-ai/flux-lora', falLora: 'civitai:12@345', falLoraScale: 0.8 })
        k.fetchResults.push(ok({ images: [{ url: 'u' }] }))
        await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')
        expect(k.calls[0].arg.body.loras).toEqual([{ path: 'https://civitai.com/api/download/models/345?type=Model&format=SafeTensor', scale: 0.8 }])
        const k2 = makeKit({ sdProvider: 'fal', falModel: 'fal-ai/flux-pro' })
        k2.fetchResults.push(ok({ images: [{ url: 'u' }] }))
        await generateAIImage(k2.ctx, 'p', char, 'n', 'inlay')
        expect('enable_safety_checker' in k2.calls[0].arg.body).toBe(false)
    })
    it('inlay 가 아니면 감정 그림에 넣지만 returnSdData 가 아니라 빈 글자를 준다(원본이 아래로 흘러감)', async () => {
        const k = makeKit({ sdProvider: 'fal' })
        k.fetchResults.push(ok({ images: [{ url: 'u' }] }))
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'keep')).toBe('')
        expect(k.emotions).toEqual([{ chaId: 'cha1', emotions: [['u', 'u', 1000]] }])
    })
    it('실패, 그림 없음은 알리고 false', async () => {
        const k = makeKit({ sdProvider: 'fal' })
        k.fetchResults.push(fail({ e: 1 }), ok({ images: [] }))
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).toBe(false)
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).toBe(false)
        expect(k.errors).toEqual(['{"e":1}', '{"images":[]}'])
    })
})

describe('Imagen', () => {
    it('imagen-4.0 은 sampleImageSize 를 넣는다. 결과는 returnSdData 와 상관없이 data URL', async () => {
        const k = makeKit({ sdProvider: 'Imagen' })
        k.fetchResults.push(ok({ predictions: [{ bytesBase64Encoded: 'II', mimeType: 'image/jpeg' }] }))
        expect(await generateAIImage(k.ctx, 'p', char, 'n', '')).toBe('data:image/jpeg;base64,II')
        expect(k.emotions).toEqual([])
        expect(k.calls).toEqual([{ kind: 'globalFetch', url: 'https://generativelanguage.googleapis.com/v1beta/models/imagen-4.0-generate-001:predict?key=gkey', arg: {
            headers: { 'Content-Type': 'application/json' }, method: 'POST',
            body: { instances: [{ prompt: 'p' }], parameters: { sampleCount: 1, aspectRatio: '1:1', personGeneration: 'allow_adult', sampleImageSize: '1K' } },
        } }])
    })
    it('다른 모델은 sampleImageSize 가 없고 mimeType 기본값은 image/png. 실패는 알리고 false', async () => {
        const k = makeKit({ sdProvider: 'Imagen', ImagenModel: 'imagen-3.0-generate-002' })
        k.fetchResults.push(ok({ predictions: [{ bytesBase64Encoded: 'II' }] }), fail('x'), ok({ predictions: [] }))
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).toBe('data:image/png;base64,II')
        expect('sampleImageSize' in k.calls[0].arg.body.parameters).toBe(false)
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).toBe(false)
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).toBe(false)
        expect(k.errors).toEqual(['"x"', '{"predictions":[]}'])
    })
})

describe('openai-compat', () => {
    it('주소가 없으면 알리고 false', async () => {
        const k = makeKit({ sdProvider: 'openai-compat' })
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).toBe(false)
        expect(k.errors).toEqual(['OpenAI Compatible API URL is not set'])
    })
    it('요청 본문과 머리글(원본 stableDiff.ts:736-758)', async () => {
        const k = makeKit({ sdProvider: 'openai-compat', openaiCompatImage: { url: 'https://c/x', key: 'kk', model: 'm', size: '', quality: '' } })
        k.fetchResults.push(ok({ data: [{ b64_json: 'CC' }] }))
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).toBe('data:image/png;base64,CC')
        expect(k.calls).toEqual([{ kind: 'globalFetch', url: 'https://c/x', arg: {
            body: { prompt: 'p', response_format: 'b64_json', size: '1024x1024', quality: 'auto', model: 'm' },
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer kk' },
        } }])
    })
    it('키와 모델이 없으면 그 항목을 넣지 않는다. inlay 가 아니면 감정 그림', async () => {
        const k = makeKit({ sdProvider: 'openai-compat', openaiCompatImage: { url: 'https://c/x', key: '', model: '', size: '512x512', quality: 'high' } })
        k.fetchResults.push(ok({ data: [{ b64_json: 'CC' }] }), fail('e'), ok({ data: [] }))
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'r')).toBe('r')
        expect(k.calls[0].arg).toEqual({ body: { prompt: 'p', response_format: 'b64_json', size: '512x512', quality: 'high' }, headers: { 'Content-Type': 'application/json' } })
        expect(k.emotions[0].emotions[0][0]).toBe('data:image/png;base64,CC')
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'r')).toBe(false)
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'r')).toBe(false)
        expect(k.errors).toEqual(['"e"', '{"data":[]}'])
    })
    it('inlay 에서 그림이 없으면 알리고 빈 글자', async () => {
        const k = makeKit({ sdProvider: 'openai-compat', openaiCompatImage: { url: 'https://c/x', key: '', model: '', size: '', quality: '' } })
        k.fetchResults.push(ok({}))
        expect(await generateAIImage(k.ctx, 'p', char, 'n', 'inlay')).toBe('')
        expect(k.errors).toEqual(['{}'])
    })
})
