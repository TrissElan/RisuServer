// 테스트 전용. 제품 코드에서 가져오지 않는다.
// 음성 합성 단위 테스트용 가짜 TtsContext. 바깥 호출은 기록만 하고, 응답은 미리 넣은 대기열에서 앞에서부터 꺼낸다.
import type { character, groupChat } from '../../domain/character'
import { languageFor } from '../../shared/lang'
import type { GlobalFetchResult } from '../../ports/http'
import { createTTSHooks } from './ttsHooks'
import type { TtsContext, TtsPlainResponse } from './types'

export interface Call {
    kind: 'globalFetch' | 'plainFetch' | 'play' | 'speak' | 'stop' | 'translateVox' | 'runTranslator' | 'loadAsset' | 'sleep'
    args: any[]
}

export interface Kit {
    ctx: TtsContext
    db: any
    calls: Call[]
    errors: unknown[]
    debugs: unknown[]
    hooks: ReturnType<typeof createTTSHooks>
    current: { value: character | groupChat }
    fetchResults: GlobalFetchResult[]
    plainResults: TtsPlainResponse[]
    assets: { [id: string]: Uint8Array | null | undefined }
    playFail: { error: Error | null }
    voiceNames: string[]
}

export function ok(data: any, headers: { [key: string]: string } = {}): GlobalFetchResult {
    return { ok: true, data, headers, status: 200 }
}

export function fail(data: any, status = 400): GlobalFetchResult {
    return { ok: false, data, headers: {}, status }
}

export function plain(status: number, opts: { headers?: { [key: string]: string }, bytes?: number[], text?: string, json?: any } = {}): TtsPlainResponse {
    const headers = opts.headers ?? {}
    return {
        status,
        headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
        arrayBuffer: async () => new Uint8Array(opts.bytes ?? []).buffer,
        text: async () => opts.text ?? '',
        json: async () => opts.json,
    }
}

export function makeChar(overrides: Partial<character> = {}): character {
    return { chaId: 'cha1', ttsMode: '', ttsSpeech: 'voice1', ...overrides } as unknown as character
}

export function makeKit(dbOverrides: { [key: string]: any } = {}): Kit {
    const db: any = {
        elevenLabKey: 'elkey',
        voicevoxUrl: 'http://127.0.0.1:50021',
        openAIKey: 'oaikey',
        NAIApiKey: 'naikey',
        huggingfaceKey: 'hfkey',
        fishSpeechKey: 'fishkey',
        ...dbOverrides,
    }
    const hooks = createTTSHooks()
    const kit: Kit = {
        ctx: undefined as unknown as TtsContext,
        db,
        calls: [],
        errors: [],
        debugs: [],
        hooks,
        current: { value: makeChar() },
        fetchResults: [],
        plainResults: [],
        assets: {},
        playFail: { error: null },
        voiceNames: [],
    }
    kit.ctx = {
        db,
        getCurrentCharacter: () => kit.current.value,
        dialog: { alertError: (msg) => { kit.errors.push(msg) } },
        http: {
            async globalFetch(url, arg) {
                kit.calls.push({ kind: 'globalFetch', args: [url, arg] })
                const r = kit.fetchResults.shift()
                if (!r) throw new Error('no fake globalFetch result for ' + url)
                return r
            },
        },
        plainFetch: async (url, init) => {
            kit.calls.push({ kind: 'plainFetch', args: init === undefined ? [url] : [url, init] })
            const r = kit.plainResults.shift()
            if (!r) throw new Error('no fake plainFetch result for ' + url)
            return r
        },
        player: {
            async playAudio(audio, mimeType, options) {
                kit.calls.push({ kind: 'play', args: options === undefined ? [Array.from(new Uint8Array(audio)), mimeType] : [Array.from(new Uint8Array(audio)), mimeType, options] })
                if (kit.playFail.error) throw kit.playFail.error
            },
            async speakWithBrowserVoice(text, voiceName) {
                kit.calls.push({ kind: 'speak', args: [text, voiceName] })
            },
            stop() {
                kit.calls.push({ kind: 'stop', args: [] })
            },
            async getBrowserVoiceNames() {
                return kit.voiceNames
            },
        },
        hooks,
        getLanguage: () => languageFor('en'),
        translator: {
            async translateVox(text) {
                kit.calls.push({ kind: 'translateVox', args: [text] })
                return 'JA:' + text
            },
            async runTranslator(text, reverse, from, target) {
                kit.calls.push({ kind: 'runTranslator', args: [text, reverse, from, target] })
                return `${target}:${text}`
            },
        },
        loadAsset: async (id) => {
            kit.calls.push({ kind: 'loadAsset', args: [id] })
            return kit.assets[id]
        },
        sleep: async (ms) => { kit.calls.push({ kind: 'sleep', args: [ms] }) },
        logger: {
            debug: (...args) => { kit.debugs.push(args) },
            info: () => {},
            warn: () => {},
            error: () => {},
        },
    }
    return kit
}
