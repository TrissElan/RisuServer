// 테스트 전용. 제품 코드에서 가져오지 않는다.
// 이미지 생성 단위 테스트용 가짜 ImageGenContext. 바깥 호출은 기록만 하고, 응답은 미리 넣은 대기열에서 앞에서부터 꺼낸다.
import type { character } from '../../domain/character'
import type { Database } from '../../domain/database'
import type { GlobalFetchResult } from '../../ports/http'
import type { ImageGenContext } from './types'

export interface FetchCall {
    kind: 'globalFetch' | 'fetchNative' | 'plainFetch'
    url: string
    arg: any
}

export interface Kit {
    ctx: ImageGenContext
    db: any
    calls: FetchCall[]
    errors: unknown[]
    emotions: { chaId: string, emotions: [string, string, number][] }[]
    sleeps: number[]
    clock: { value: number }
    // globalFetch 가 앞에서부터 돌려줄 응답
    fetchResults: GlobalFetchResult[]
    // fetchNative 가 앞에서부터 돌려줄 응답({ json } 또는 { arrayBuffer })
    nativeResults: { json?: () => Promise<any>, arrayBuffer?: () => Promise<ArrayBuffer> }[]
    plainResults: { ok: boolean, headers: unknown, arrayBuffer: () => Promise<ArrayBuffer> }[]
    randoms: number[]
    images: { [path: string]: Uint8Array }
    fitCalls: { data: Uint8Array, size: number }[]
    fitFail: { error: Error | null }
}

export function ok(data: any, headers: { [key: string]: string } = {}): GlobalFetchResult {
    return { ok: true, data, headers, status: 200 }
}

export function fail(data: any, status = 400): GlobalFetchResult {
    return { ok: false, data, headers: {}, status }
}

export function makeChar(overrides: Partial<character> = {}): character {
    return { chaId: 'cha1', image: 'assets/char.png', ...overrides } as unknown as character
}

export function makeKit(dbOverrides: { [key: string]: any } = {}): Kit {
    const db: any = {
        sdProvider: '',
        webUiUrl: 'http://127.0.0.1:7860/',
        sdSteps: 30,
        sdCFG: 7,
        sdConfig: { width: 512, height: 768, sampler_name: 'Euler a', script_name: '', denoising_strength: 0.5, enable_hr: false, hr_scale: 1.5, hr_upscaler: 'Latent' },
        NAIImgUrl: 'https://image.novelai.net/ai/generate-image',
        NAIImgModel: 'nai-diffusion-4-5-full',
        NAIApiKey: 'naikey',
        NAII2I: false,
        NAIImgConfig: {
            width: 832, height: 1216, sampler: 'k_euler', noise_schedule: 'karras', steps: 28, scale: 5, cfg_rescale: 0, sm: false, sm_dyn: false,
            noise: 0, strength: 0.7, image: '', base64image: '', InfoExtracted: 1, autoSmea: false, use_coords: false, legacy_uc: false,
            variety_plus: false, decrisp: false, reference_mode: '', character_image: '', character_base64image: '', style_aware: false,
        },
        dallEQuality: 'standard',
        openAIKey: 'oaikey',
        stabilityModel: 'sd3-large',
        stabilityKey: 'stkey',
        stabllityStyle: '',
        comfyUiUrl: 'http://127.0.0.1:8188',
        comfyConfig: { workflow: '{}', posNodeID: '', posInputName: '', negNodeID: '', negInputName: '', timeout: 30 },
        falModel: 'fal-ai/flux/dev',
        falToken: 'faltoken',
        falLora: '',
        falLoraScale: 1,
        ImagenModel: 'imagen-4.0-generate-001',
        ImagenImageSize: '1K',
        ImagenAspectRatio: '1:1',
        ImagenPersonGeneration: 'allow_adult',
        google: { accessToken: 'gkey', projectId: '' },
        keiServerURL: '',
        openaiCompatImage: { url: '', key: '', model: '', size: '1024x1024', quality: 'auto' },
        wavespeedImage: { key: '', model: '', loras: [], reference_mode: '', reference_image: '', reference_base64image: '' },
        ...dbOverrides,
    }
    const kit: Kit = {
        ctx: undefined as unknown as ImageGenContext,
        db,
        calls: [],
        errors: [],
        emotions: [],
        sleeps: [],
        clock: { value: 1000 },
        fetchResults: [],
        nativeResults: [],
        plainResults: [],
        randoms: [],
        images: {},
        fitCalls: [],
        fitFail: { error: null },
    }
    kit.ctx = {
        db: db as Database,
        dialog: { alertError: (msg) => { kit.errors.push(msg) } },
        http: {
            async globalFetch(url, arg) {
                kit.calls.push({ kind: 'globalFetch', url, arg })
                const r = kit.fetchResults.shift()
                if (!r) throw new Error('no fake globalFetch result for ' + url)
                return r
            },
            async fetchNative(url, arg) {
                kit.calls.push({ kind: 'fetchNative', url, arg })
                const r = kit.nativeResults.shift()
                if (!r) throw new Error('no fake fetchNative result for ' + url)
                return r as any
            },
        },
        plainFetch: async (url, init) => {
            kit.calls.push({ kind: 'plainFetch', url, arg: init })
            const r = kit.plainResults.shift()
            if (!r) throw new Error('no fake plainFetch result for ' + url)
            return r
        },
        clock: { now: () => kit.clock.value },
        random: { random: () => (kit.randoms.length ? kit.randoms.shift()! : 0) },
        sleep: async (ms) => { kit.sleeps.push(ms); kit.clock.value += ms },
        charEmotion: { set: (chaId, emotions) => { kit.emotions.push({ chaId, emotions }) } },
        readImage: async (path) => kit.images[path],
        image: {
            async fitSquareOnBlack(data, size) {
                kit.fitCalls.push({ data, size })
                if (kit.fitFail.error) throw kit.fitFail.error
                return new Uint8Array([9, 9, 9])
            },
        },
        hubUrl: '/hub-proxy',
    }
    return kit
}
