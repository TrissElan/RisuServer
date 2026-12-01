import { describe, expect, it } from 'vitest'
import type { character, groupChat } from '../../domain/character'
import { sayTTS, stopTTS } from './sayTTS'
import { fail, makeChar, makeKit, ok, plain } from './tts.testkit'

const bytes = (s: string) => new Uint8Array(Array.from(s).map((c) => c.charCodeAt(0)))
const play = (arr: number[], mime: string, options?: any) => ({ kind: 'play', args: options === undefined ? [arr, mime] : [arr, mime, options] })

// 기대값은 reference/src/ts/process/tts.ts 의 해당 줄에서 읽은 것이다.
describe('sayTTS: 시작 단계 (tts.ts:80-114)', () => {
    it('캐릭터가 없으면 지금 선택된 캐릭터를 쓴다', async () => {
        const k = makeKit()
        k.current.value = makeChar({ ttsMode: 'webspeech', ttsSpeech: 'V' })
        await sayTTS(k.ctx, undefined, 'hi')
        expect(k.calls).toEqual([{ kind: 'speak', args: ['hi', 'V'] }])
    })

    it('캐릭터가 없고 선택된 것이 그룹이면 아무것도 하지 않는다', async () => {
        const k = makeKit()
        k.current.value = { type: 'group', chaId: 'g', ttsMode: 'webspeech' } as unknown as groupChat
        await sayTTS(k.ctx, null, 'hi')
        expect(k.calls).toEqual([])
        expect(k.errors).toEqual([])
    })

    it('선택된 캐릭터를 얻다가 예외가 나면 TTS Error 로 알린다', async () => {
        const k = makeKit()
        k.ctx.getCurrentCharacter = () => { throw new Error('none selected') }
        await sayTTS(k.ctx, undefined, 'hi')
        expect(k.errors).toEqual(['TTS Error: Error: none selected'])
    })

    it('글이 비어 있으면 훅도 부르지 않고 끝낸다', async () => {
        const k = makeKit()
        let called = false
        k.hooks.registerTTSPreprocessor(() => { called = true })
        await sayTTS(k.ctx, makeChar({ ttsMode: 'webspeech' }), '')
        expect(called).toBe(false)
        expect(k.calls).toEqual([])
    })

    it("'*' 를 모두 지운다", async () => {
        const k = makeKit()
        await sayTTS(k.ctx, makeChar({ ttsMode: 'webspeech' }), '*a* **b**')
        expect(k.calls).toEqual([{ kind: 'speak', args: ['a b', 'voice1'] }])
    })

    it('따옴표 안만 읽기: "..." 와 「...」 안의 글만 이어 붙인다', async () => {
        const k = makeKit()
        await sayTTS(k.ctx, makeChar({ ttsMode: 'webspeech', ttsReadOnlyQuoted: true }), '그가 "안녕" 하고 「잘 가」 라고 했다')
        expect(k.calls).toEqual([{ kind: 'speak', args: ['안녕잘 가', 'voice1'] }])
    })

    it('따옴표 안만 읽기: 따옴표가 없으면 빈 글을 읽는다(webspeech 는 빈 글로 부른다)', async () => {
        const k = makeKit()
        await sayTTS(k.ctx, makeChar({ ttsMode: 'webspeech', ttsReadOnlyQuoted: true }), '따옴표 없음')
        expect(k.calls).toEqual([{ kind: 'speak', args: ['', 'voice1'] }])
    })

    it('앞 훅: 글을 바꾸고, 훅은 ttsMode 와 characterId 를 받는다(ttsMode 가 없으면 빈 글)', async () => {
        const k = makeKit()
        const seen: any[] = []
        k.hooks.registerTTSPreprocessor((c) => { seen.push({ ...c }); return { text: c.text + '!' } })
        const c = makeChar({ ttsMode: 'webspeech' })
        await sayTTS(k.ctx, c, 'x')
        expect(seen).toEqual([{ text: 'x', ttsMode: 'webspeech', characterId: 'cha1' }])
        expect(k.calls).toEqual([{ kind: 'speak', args: ['x!', 'voice1'] }])

        const k2 = makeKit()
        const seen2: any[] = []
        k2.hooks.registerTTSPreprocessor((cc) => { seen2.push({ ...cc }) })
        await sayTTS(k2.ctx, { chaId: 'c2' } as unknown as character, 'y')
        expect(seen2).toEqual([{ text: 'y', ttsMode: '', characterId: 'c2' }])
    })

    it('앞 훅이 skip 하면 아무것도 읽지 않는다', async () => {
        const k = makeKit()
        k.hooks.registerTTSPreprocessor(() => ({ skip: true }))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'webspeech' }), 'x')
        expect(k.calls).toEqual([])
    })

    it('알 수 없는 ttsMode 는 아무것도 하지 않는다', async () => {
        const k = makeKit()
        await sayTTS(k.ctx, makeChar({ ttsMode: 'nothing' }), 'x')
        await sayTTS(k.ctx, makeChar({ ttsMode: undefined }), 'x')
        expect(k.calls).toEqual([])
        expect(k.errors).toEqual([])
    })
})

describe('sayTTS: elevenlab (tts.ts:132-153)', () => {
    it('요청과 재생', async () => {
        const k = makeKit()
        k.plainResults.push(plain(200, { headers: { 'content-type': 'audio/ogg' }, bytes: [1, 2] }))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'elevenlab', ttsSpeech: 'VID' }), 'hello')
        expect(k.calls).toEqual([
            { kind: 'plainFetch', args: ['https://api.elevenlabs.io/v1/text-to-speech/VID', {
                body: JSON.stringify({ text: 'hello', model_id: 'eleven_multilingual_v2' }),
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'xi-api-key': 'elkey' },
            }] },
            play([1, 2], 'audio/ogg'),
        ])
    })

    it('content-type 이 없으면 audio/mpeg, 키가 없으면 xi-api-key 는 undefined', async () => {
        const k = makeKit({ elevenLabKey: '' })
        k.plainResults.push(plain(299, { bytes: [7] }))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'elevenlab' }), 'hello')
        expect((k.calls[0].args[1] as any).headers).toEqual({ 'Content-Type': 'application/json', 'xi-api-key': undefined })
        expect(k.calls[1]).toEqual(play([7], 'audio/mpeg'))
    })

    it('상태가 2xx 가 아니면 응답 글을 그대로 알린다', async () => {
        const k = makeKit()
        k.plainResults.push(plain(401, { text: 'bad key' }))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'elevenlab' }), 'hello')
        expect(k.errors).toEqual(['bad key'])
        expect(k.calls.filter((c) => c.kind === 'play')).toEqual([])
    })
})

describe('sayTTS: VOICEVOX (tts.ts:154-184)', () => {
    const cfg = { SPEED_SCALE: 1.1, PITCH_SCALE: 0.2, INTONATION_SCALE: 1.3, VOLUME_SCALE: 0.9 }

    it('일본어로 옮긴 글로 audio_query 후 synthesis', async () => {
        const k = makeKit()
        k.plainResults.push(plain(200, { json: { accent_phrases: [1], prePhonemeLength: 0.1, postPhonemeLength: 0.2, outputSamplingRate: 24000, outputStereo: false, kana: 'k' } }))
        k.plainResults.push(plain(200, { headers: { 'content-type': 'audio/wav' }, bytes: [5, 6] }))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'VOICEVOX', ttsSpeech: '3', voicevoxConfig: cfg }), 'hello')
        expect(k.calls).toEqual([
            { kind: 'translateVox', args: ['hello'] },
            { kind: 'plainFetch', args: ['http://127.0.0.1:50021/audio_query?text=JA:hello&speaker=3', { method: 'POST', headers: { 'Content-Type': 'application/json' } }] },
            { kind: 'plainFetch', args: ['http://127.0.0.1:50021/synthesis?speaker=3', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    accent_phrases: [1], speedScale: 1.1, pitchScale: 0.2, volumeScale: 0.9, intonationScale: 1.3,
                    prePhonemeLength: 0.1, postPhonemeLength: 0.2, outputSamplingRate: 24000, outputStereo: false, kana: 'k',
                }),
            }] },
            play([5, 6], 'audio/wav'),
        ])
    })

    it('audio_query 가 200 이 아니면 조용히 끝난다', async () => {
        const k = makeKit()
        k.plainResults.push(plain(500))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'VOICEVOX', voicevoxConfig: cfg }), 'hello')
        expect(k.calls.map((c) => c.kind)).toEqual(['translateVox', 'plainFetch'])
        expect(k.errors).toEqual([])
    })

    it('synthesis 의 content-type 이 audio/wav 가 아니면 재생하지 않는다', async () => {
        const k = makeKit()
        k.plainResults.push(plain(200, { json: {} }))
        k.plainResults.push(plain(200, { headers: { 'content-type': 'audio/x-wav' }, bytes: [1] }))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'VOICEVOX', voicevoxConfig: cfg }), 'hello')
        expect(k.calls.filter((c) => c.kind === 'play')).toEqual([])
    })

    it('voicevoxConfig 가 없으면 원본처럼 TypeError 를 TTS Error 로 알린다', async () => {
        const k = makeKit()
        k.plainResults.push(plain(200, { json: {} }))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'VOICEVOX' }), 'hello')
        expect(k.errors).toHaveLength(1)
        expect(String(k.errors[0])).toMatch(/^TTS Error: TypeError: /)
    })
})

describe('sayTTS: openai (tts.ts:185-227)', () => {
    it('기본값: tts-1, alloy, mp3, db 키', async () => {
        const k = makeKit()
        k.fetchResults.push(ok(new Uint8Array([9, 8])))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'openai' }), 'hello')
        expect(k.calls).toEqual([
            { kind: 'globalFetch', args: ['https://api.openai.com/v1/audio/speech', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: 'Bearer oaikey' },
                body: { model: 'tts-1', input: 'hello', voice: 'alloy', response_format: 'mp3' },
                rawResponse: true,
            }] },
            play([9, 8], 'audio/mpeg'),
        ])
    })

    it('oaiVoice 를 쓰고, enabled 가 아니면 oaiTTSConfig 는 무시한다', async () => {
        const k = makeKit()
        k.fetchResults.push(ok(new Uint8Array([1])))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'openai', oaiVoice: 'nova', oaiTTSConfig: { enabled: false, baseURL: 'http://x', apiKey: 'k', model: 'm', voice: 'v', format: 'wav' } }), 'hello')
        const [url, arg] = k.calls[0].args as [string, any]
        expect(url).toBe('https://api.openai.com/v1/audio/speech')
        expect(arg.body).toEqual({ model: 'tts-1', input: 'hello', voice: 'nova', response_format: 'mp3' })
        expect(arg.headers.Authorization).toBe('Bearer oaikey')
    })

    it('enabled 이면 baseURL(끝 / 제거, 앞뒤 공백 제거), 키(공백 제거), 모델, 음성, 형식을 쓴다', async () => {
        const k = makeKit()
        k.fetchResults.push(ok(new Uint8Array([1])))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'openai', oaiVoice: 'nova', oaiTTSConfig: { enabled: true, baseURL: '  http://local/v1//  ', apiKey: ' key ', model: 'm', voice: 'v', format: 'wav' } }), 'hello')
        const [url, arg] = k.calls[0].args as [string, any]
        expect(url).toBe('http://local/v1/audio/speech')
        expect(arg.headers).toEqual({ 'Content-Type': 'application/json', Authorization: 'Bearer key' })
        expect(arg.body).toEqual({ model: 'm', input: 'hello', voice: 'v', response_format: 'wav' })
    })

    it('키가 둘 다 비어 있으면 Authorization 을 보내지 않는다', async () => {
        const k = makeKit({ openAIKey: '' })
        k.fetchResults.push(ok(new Uint8Array([1])))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'openai' }), 'hello')
        expect((k.calls[0].args[1] as any).headers).toEqual({ 'Content-Type': 'application/json' })
    })

    it('실패하고 응답에 error.message 가 있으면 그것을 알린다', async () => {
        const k = makeKit()
        k.fetchResults.push({ ok: false, data: { error: { message: 'quota' } }, headers: {}, status: 429 })
        await sayTTS(k.ctx, makeChar({ ttsMode: 'openai' }), 'hello')
        expect(k.errors).toEqual(['Error: error in request:quota'])
    })

    it('실패하고 error.message 가 없으면 응답 바이트를 글로 알린다', async () => {
        const k = makeKit()
        k.fetchResults.push(fail(bytes('raw failure')))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'openai' }), 'hello')
        expect(k.errors).toEqual(['Error: error in request:raw failure'])
    })

    it('요청 자체가 실패해 글(문자열)이 오면 그 글을 알린다', async () => {
        const k = makeKit()
        k.fetchResults.push(fail('Error: net down'))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'openai' }), 'hello')
        expect(k.errors).toEqual(['Error: error in request:Error: net down'])
    })

    it('재생에서 예외가 나면 httpError 머리말로 알린다(TTS Error 가 아니다)', async () => {
        const k = makeKit()
        k.fetchResults.push(ok(new Uint8Array([1])))
        k.playFail.error = new Error('decode failed')
        await sayTTS(k.ctx, makeChar({ ttsMode: 'openai' }), 'hello')
        expect(k.errors).toEqual(['Error: error in request:Error: decode failed'])
    })
})

describe('sayTTS: novelai (tts.ts:228-251)', () => {
    const naittsConfig = { customvoice: false, voice: 'Aini', version: 'v2' }

    it('글이 비면 요청하지 않는다', async () => {
        const k = makeKit()
        await sayTTS(k.ctx, makeChar({ ttsMode: 'novelai', naittsConfig, ttsReadOnlyQuoted: true }), '따옴표 없음')
        expect(k.calls).toEqual([])
    })

    it('요청 주소(글과 시드는 encodeURIComponent)와 재생', async () => {
        const k = makeKit()
        k.fetchResults.push(ok(new Uint8Array([3, 4])))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'novelai', naittsConfig: { ...naittsConfig, voice: 'A B' } }), 'a&b 안녕')
        expect(k.calls).toEqual([
            { kind: 'globalFetch', args: [
                `https://api.novelai.net/ai/generate-voice?text=${encodeURIComponent('a&b 안녕')}&voice=-1&seed=A%20B&opus=false&version=v2`,
                { method: 'GET', headers: { Authorization: 'Bearer naikey' }, rawResponse: true },
            ] },
            play([3, 4], 'audio/wav'),
        ])
    })

    it('실패하면 고정 문구로 알린다', async () => {
        const k = makeKit()
        k.fetchResults.push(fail(bytes('x')))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'novelai', naittsConfig }), 'hello')
        expect(k.errors).toEqual(['Error fetching or decoding audio data'])
    })
})

describe('sayTTS: huggingface (tts.ts:252-288)', () => {
    const hfTTS = { model: 'org/model', language: 'en' }
    const reqOf = (k: ReturnType<typeof makeKit>, i: number) => k.calls.filter((c) => c.kind === 'plainFetch')[i].args

    it('영어면 번역 없이 요청하고 응답의 content-type 으로 재생한다', async () => {
        const k = makeKit()
        k.plainResults.push(plain(200, { headers: { 'content-type': 'audio/flac' }, bytes: [1, 1] }))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'huggingface', hfTTS }), 'hello')
        expect(k.calls).toEqual([
            { kind: 'plainFetch', args: ['https://api-inference.huggingface.co/models/org/model', {
                method: 'POST',
                headers: { Authorization: 'Bearer hfkey', 'Content-Type': 'application/json' },
                body: JSON.stringify({ inputs: 'hello' }),
            }] },
            play([1, 1], 'audio/flac'),
        ])
    })

    it('content-type 이 없으면 audio/wav', async () => {
        const k = makeKit()
        k.plainResults.push(plain(200, { bytes: [2] }))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'huggingface', hfTTS }), 'hello')
        expect(k.calls[1]).toEqual(play([2], 'audio/wav'))
    })

    it('영어가 아니면 en 에서 그 언어로 옮긴 글로 요청한다', async () => {
        const k = makeKit()
        k.plainResults.push(plain(200, { bytes: [2] }))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'huggingface', hfTTS: { model: 'm', language: 'ko' } }), 'hello')
        expect(k.calls[0]).toEqual({ kind: 'runTranslator', args: ['hello', false, 'en', 'ko'] })
        expect(JSON.parse((reqOf(k, 0)[1] as any).body)).toEqual({ inputs: 'ko:hello' })
    })

    it('503 + estimated_time 이면 그 시간(밀리초)만큼 기다린 뒤 다시 요청하고, 번역도 이미 옮긴 글에 다시 한다', async () => {
        const k = makeKit()
        k.plainResults.push(plain(503, { headers: { 'content-type': 'application/json' }, json: { estimated_time: 2.5 } }))
        k.plainResults.push(plain(200, { bytes: [4] }))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'huggingface', hfTTS: { model: 'm', language: 'ko' } }), 'hello')
        expect(k.calls.map((c) => c.kind)).toEqual(['runTranslator', 'plainFetch', 'sleep', 'runTranslator', 'plainFetch', 'play'])
        expect(k.calls[2].args).toEqual([2500])
        expect(k.calls[3].args).toEqual(['ko:hello', false, 'en', 'ko'])
        expect(JSON.parse((reqOf(k, 1)[1] as any).body)).toEqual({ inputs: 'ko:ko:hello' })
    })

    it('503 JSON 인데 estimated_time 이 없으면 조용히 끝난다', async () => {
        const k = makeKit()
        k.plainResults.push(plain(503, { headers: { 'content-type': 'application/json' }, json: {} }))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'huggingface', hfTTS }), 'hello')
        expect(k.errors).toEqual([])
        expect(k.calls.map((c) => c.kind)).toEqual(['plainFetch'])
    })

    it('503 이지만 JSON 이 아니면 400 이상 갈래로 알린다', async () => {
        const k = makeKit()
        k.plainResults.push(plain(503, { headers: { 'content-type': 'text/plain' }, text: 'busy' }))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'huggingface', hfTTS }), 'hello')
        expect(k.errors).toEqual(['Error: error in request:busy'])
    })

    it('400 이상이면 응답 글로 알리고 끝낸다', async () => {
        const k = makeKit()
        k.plainResults.push(plain(404, { text: 'no model' }))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'huggingface', hfTTS }), 'hello')
        expect(k.errors).toEqual(['Error: error in request:no model'])
        expect(k.calls.filter((c) => c.kind === 'play')).toEqual([])
    })

    it('200 도 400 이상도 아니면 고정 문구로 알린다', async () => {
        const k = makeKit()
        k.plainResults.push(plain(204))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'huggingface', hfTTS }), 'hello')
        expect(k.errors).toEqual(['Error fetching or decoding audio data'])
    })
})

describe('sayTTS: vits (tts.ts:289-292)', () => {
    it('분기는 남기고 지원하지 않는 기능 오류를 알린다', async () => {
        const k = makeKit()
        await sayTTS(k.ctx, makeChar({ ttsMode: 'vits' }), 'hello')
        expect(k.errors).toHaveLength(1)
        expect(String(k.errors[0])).toMatch(/^TTS Error: UnsupportedFeatureError: 지원하지 않는 기능: .*VITS/)
        expect(k.calls).toEqual([])
    })
})

describe('sayTTS: gptsovits (tts.ts:293-381)', () => {
    const baseCfg = () => ({
        url: 'http://gsv:9880',
        use_auto_path: false,
        ref_audio_path: '/ref',
        use_long_audio: false,
        ref_audio_data: { fileName: 'ref.wav', assetId: 'asset1' },
        volume: 1.0,
        text_lang: 'ko' as const,
        use_prompt: false,
        prompt: 'p',
        prompt_lang: 'ja' as const,
        top_p: 0.8,
        temperature: 0.7,
        speed: 1.2,
        top_k: 5,
        text_split_method: 'cut2' as const,
    })

    it('요청 본문(참조 음성은 base64)과 재생', async () => {
        const k = makeKit()
        k.assets.asset1 = new Uint8Array([1, 2, 3])
        k.fetchResults.push(ok(new Uint8Array([7, 7])))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'gptsovits', gptSoVitsConfig: baseCfg() }), 'hello')
        expect(k.calls).toEqual([
            { kind: 'loadAsset', args: ['asset1'] },
            { kind: 'globalFetch', args: ['http://gsv:9880/tts', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: {
                    text: 'hello', text_lang: 'ko', ref_audio_path: '/ref/public/audio/ref.wav', ref_audio_name: 'ref.wav', ref_audio_data: 'AQID',
                    prompt_text: undefined, prompt_lang: 'ja', top_p: 0.8, temperature: 0.7, speed_factor: 1.2, top_k: 5, text_split_method: 'cut2',
                    parallel_infer: true, ref_free: true,
                },
                rawResponse: true,
            }] },
            play([7, 7], 'audio/wav'),
        ])
    })

    it('use_prompt 이면 prompt_text 를 넣고 ref_free 는 use_long_audio 에 따른다', async () => {
        const k = makeKit()
        k.assets.asset1 = new Uint8Array([1])
        k.fetchResults.push(ok(new Uint8Array([7])))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'gptsovits', gptSoVitsConfig: { ...baseCfg(), use_prompt: true, use_long_audio: false } }), 'hello')
        const body = (k.calls[1].args[1] as any).body
        expect(body.prompt_text).toBe('p')
        expect(body.ref_free).toBe(false)

        const k2 = makeKit()
        k2.assets.asset1 = new Uint8Array([1])
        k2.fetchResults.push(ok(new Uint8Array([7])))
        await sayTTS(k2.ctx, makeChar({ ttsMode: 'gptsovits', gptSoVitsConfig: { ...baseCfg(), use_prompt: true, use_long_audio: true } }), 'hello')
        expect((k2.calls[1].args[1] as any).body.ref_free).toBe(true)
    })

    it('참조 음성 자산이 없으면 빈 base64 로 보낸다', async () => {
        const k = makeKit()
        k.fetchResults.push(ok(new Uint8Array([7])))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'gptsovits', gptSoVitsConfig: baseCfg() }), 'hello')
        expect((k.calls[1].args[1] as any).body.ref_audio_data).toBe('')
    })

    it('use_auto_path 이면 /get_path 로 경로를 얻는다', async () => {
        const k = makeKit()
        k.assets.asset1 = new Uint8Array([1])
        k.fetchResults.push(ok({ message: '/srv/gsv' }))
        k.fetchResults.push(ok(new Uint8Array([7])))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'gptsovits', gptSoVitsConfig: { ...baseCfg(), use_auto_path: true } }), 'hello')
        expect(k.calls[1]).toEqual({ kind: 'globalFetch', args: ['http://gsv:9880/get_path', {
            method: 'GET', headers: { 'Content-Type': 'application/json' }, rawResponse: false, plainFetchDeforce: true,
        }] })
        expect((k.calls[2].args[1] as any).body.ref_audio_path).toBe('/srv/gsv/public/audio/ref.wav')
    })

    it('경로를 얻지 못하면 Failed to Auto get path', async () => {
        const k = makeKit()
        k.assets.asset1 = new Uint8Array([1])
        k.fetchResults.push(fail('x'))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'gptsovits', gptSoVitsConfig: { ...baseCfg(), use_auto_path: true } }), 'hello')
        expect(k.errors).toEqual(['TTS Error: Error: Failed to Auto get path'])
    })

    it('volume 이 1 이 아니면 크기를 함께 넘긴다', async () => {
        const k = makeKit()
        k.assets.asset1 = new Uint8Array([1])
        k.fetchResults.push(ok(new Uint8Array([7])))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'gptsovits', gptSoVitsConfig: { ...baseCfg(), volume: 0.5 } }), 'hello')
        expect(k.calls[2]).toEqual(play([7], 'audio/wav', { volume: 0.5 }))
    })

    it('volume 이 없으면(undefined) 크기를 넘기지 않는다', async () => {
        const k = makeKit()
        k.assets.asset1 = new Uint8Array([1])
        k.fetchResults.push(ok(new Uint8Array([7])))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'gptsovits', gptSoVitsConfig: { ...baseCfg(), volume: undefined } }), 'hello')
        expect(k.calls[2]).toEqual(play([7], 'audio/wav'))
    })

    it('실패하면 응답 바이트 글로 예외를 던져 TTS Error 로 알린다', async () => {
        const k = makeKit()
        k.assets.asset1 = new Uint8Array([1])
        k.fetchResults.push(fail(bytes('server said no')))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'gptsovits', gptSoVitsConfig: baseCfg() }), 'hello')
        expect(k.errors).toEqual(['TTS Error: Error: server said no'])
    })

    it('실패 응답이 바이트가 아니라 글이면 원본처럼 TypeError 로 알린다', async () => {
        const k = makeKit()
        k.assets.asset1 = new Uint8Array([1])
        k.fetchResults.push(fail('Error: net down'))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'gptsovits', gptSoVitsConfig: baseCfg() }), 'hello')
        expect(String(k.errors[0])).toMatch(/^TTS Error: TypeError: /)
    })
})

describe('sayTTS: fishspeech (tts.ts:382-418)', () => {
    const fishSpeechConfig = { model: { _id: 'M1', title: 't', description: 'd' }, chunk_length: 200, normalize: true }

    it('모델이 고르지 않았으면 예외', async () => {
        const k = makeKit()
        await sayTTS(k.ctx, makeChar({ ttsMode: 'fishspeech', fishSpeechConfig: { ...fishSpeechConfig, model: { _id: '', title: '', description: '' } } }), 'hello')
        expect(k.errors).toEqual(['TTS Error: Error: FishSpeech Model is not selected'])
        expect(k.calls).toEqual([])
    })

    it('요청과 재생', async () => {
        const k = makeKit()
        k.fetchResults.push(ok(new Uint8Array([5])))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'fishspeech', fishSpeechConfig }), 'hello')
        expect(k.calls).toEqual([
            { kind: 'globalFetch', args: ['https://api.fish.audio/v1/tts', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: 'Bearer fishkey' },
                body: { text: 'hello', reference_id: 'M1', chunk_length: 200, normalize: true, format: 'mp3', mp3_bitrate: 192 },
                rawResponse: true,
            }] },
            play([5], 'audio/mpeg'),
        ])
    })

    it('실패하면 응답 바이트 글로 예외', async () => {
        const k = makeKit()
        k.fetchResults.push(fail(bytes('nope')))
        await sayTTS(k.ctx, makeChar({ ttsMode: 'fishspeech', fishSpeechConfig }), 'hello')
        expect(k.errors).toEqual(['TTS Error: Error: nope'])
    })
})

describe('후처리 훅과 재생 (tts.ts:20-78)', () => {
    const setup = () => {
        const k = makeKit()
        k.plainResults.push(plain(200, { headers: { 'content-type': 'audio/mpeg' }, bytes: [1, 2, 3] }))
        return k
    }
    const char = () => makeChar({ ttsMode: 'elevenlab' })

    it('훅은 ttsMode, characterId 와 소리 복사본을 받는다', async () => {
        const k = setup()
        const seen: any[] = []
        k.hooks.registerTTSPostprocessor((c) => { seen.push({ ...c, audio: Array.from(new Uint8Array(c.audio)) }) })
        await sayTTS(k.ctx, char(), 'x')
        expect(seen).toEqual([{ audio: [1, 2, 3], mimeType: 'audio/mpeg', ttsMode: 'elevenlab', characterId: 'cha1' }])
        expect(k.calls[1]).toEqual(play([1, 2, 3], 'audio/mpeg'))
    })

    it('훅이 소리와 mimeType 을 바꾸면 그것을 재생하고, 다음 훅이 그것을 본다', async () => {
        const k = setup()
        const seen: any[] = []
        k.hooks.registerTTSPostprocessor(() => ({ audio: new Uint8Array([9, 9]).buffer, mimeType: 'audio/wav' }))
        k.hooks.registerTTSPostprocessor((c) => { seen.push([Array.from(new Uint8Array(c.audio)), c.mimeType]) })
        await sayTTS(k.ctx, char(), 'x')
        expect(seen).toEqual([[[9, 9], 'audio/wav']])
        expect(k.calls[1]).toEqual(play([9, 9], 'audio/wav'))
    })

    it('빈 소리나 빈 mimeType 은 무시한다', async () => {
        const k = setup()
        k.hooks.registerTTSPostprocessor(() => ({ audio: new ArrayBuffer(0), mimeType: '' }))
        await sayTTS(k.ctx, char(), 'x')
        expect(k.calls[1]).toEqual(play([1, 2, 3], 'audio/mpeg'))
    })

    it('훅이 예외를 던지면 건너뛰고 다음 훅으로 간다', async () => {
        const k = setup()
        k.hooks.registerTTSPostprocessor(() => { throw new Error('boom') })
        k.hooks.registerTTSPostprocessor(() => ({ mimeType: 'audio/ogg' }))
        await sayTTS(k.ctx, char(), 'x')
        expect(k.calls[1]).toEqual(play([1, 2, 3], 'audio/ogg'))
        expect(k.errors).toEqual([])
    })

    it('훅이 skip 하면 재생하지 않고, 뒤 훅도 부르지 않는다', async () => {
        const k = setup()
        let later = false
        k.hooks.registerTTSPostprocessor(() => ({ skip: true }))
        k.hooks.registerTTSPostprocessor(() => { later = true })
        await sayTTS(k.ctx, char(), 'x')
        expect(later).toBe(false)
        expect(k.calls.filter((c) => c.kind === 'play')).toEqual([])
    })

    it('훅이 받은 버퍼를 건드려도(비워도) 다음 훅과 재생에는 영향이 없다(훅마다 새 복사본)', async () => {
        const k = setup()
        k.hooks.registerTTSPostprocessor((c) => { new Uint8Array(c.audio).fill(0) })
        const seen: number[][] = []
        k.hooks.registerTTSPostprocessor((c) => { seen.push(Array.from(new Uint8Array(c.audio))) })
        await sayTTS(k.ctx, char(), 'x')
        expect(seen).toEqual([[1, 2, 3]])
        expect(k.calls[1]).toEqual(play([1, 2, 3], 'audio/mpeg'))
    })

    it('재생에서 난 예외는 TTS Error 로 알린다', async () => {
        const k = setup()
        k.playFail.error = new Error('cannot decode')
        await sayTTS(k.ctx, char(), 'x')
        expect(k.errors).toEqual(['TTS Error: Error: cannot decode'])
    })
})

describe('stopTTS (tts.ts:431-438)', () => {
    it('AudioPlayer 의 멈춤을 부른다', () => {
        const k = makeKit()
        stopTTS(k.ctx)
        expect(k.calls).toEqual([{ kind: 'stop', args: [] }])
    })
})
