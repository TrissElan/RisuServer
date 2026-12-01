// 임베딩 처리기 시험용 도우미. 가짜 HttpClient, 메모리 BlobStore, 결정적인 임베딩 응답을 만든다.
import type { BlobStore } from '../../../ports/blobStore'
import type { Clock } from '../../../ports/clock'
import type { GlobalFetchArgs, GlobalFetchResult, HttpClient } from '../../../ports/http'
import type { EmbeddingEnvironment, EmbeddingSettings } from './types'

// 부를 때마다 step 밀리초씩 늘어나는 시계. 첫 값은 start. 진짜 시각에 기대지 않게 시험에서 쓴다.
export function steppingClock(start = 1_700_000_000_000, step = 1): Clock {
    let t = start - step
    return { now: () => (t += step) }
}

export function memoryBlobStore(): BlobStore & { map: Map<string, Uint8Array> } {
    const map = new Map<string, Uint8Array>()
    return {
        map,
        async get(key) { return map.get(key) ?? null },
        async set(key, data) { map.set(key, data) },
        async remove(key) { map.delete(key) },
        async keys(prefix) { return [...map.keys()].filter(k => !prefix || k.startsWith(prefix)) },
    }
}

// 글 하나를 길이 8 의 벡터로 바꾼다(길이를 맞춘 단위 벡터).
export function fakeVector(text: string): number[] {
    const v = new Array(8).fill(0)
    for (let i = 0; i < text.length; i++) {
        v[i % 8] += text.charCodeAt(i) % 17 + 1
    }
    const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0))
    return v.map(x => x / norm)
}

export interface RecordedRequest {
    url: string
    authorization?: string
    body: any
}

// custom 임베딩 서버(OpenAI 형식 응답)에 답하는 함수.
// 요청은 requests 에 쌓는다. fail 이 있으면 그 상태로 오류를 돌려준다.
export function fakeEmbeddingServer() {
    const requests: RecordedRequest[] = []
    const control: { fail?: { status: number, data: any } } = {}
    function respond(url: string, authorization: string | undefined, body: any): { ok: boolean, status: number, data: any } {
        requests.push({ url, authorization, body })
        if (control.fail) {
            return { ok: false, status: control.fail.status, data: control.fail.data }
        }
        const inputs: string[] = Array.isArray(body.input) ? body.input : [body.input]
        return { ok: true, status: 200, data: { data: inputs.map(t => ({ embedding: fakeVector(t) })) } }
    }
    const http: HttpClient = {
        async globalFetch(url: string, arg: GlobalFetchArgs = {}): Promise<GlobalFetchResult> {
            const r = respond(url, arg.headers?.Authorization, JSON.parse(JSON.stringify(arg.body)))
            return { ok: r.ok, data: r.data, headers: {}, status: r.status }
        },
        async fetchNative(): Promise<Response> {
            throw new Error('fetchNative 는 임베딩에서 쓰지 않는다')
        },
    }
    return { requests, control, http, respond }
}

export function makeEnv(settings: Partial<EmbeddingSettings> = {}, parts: Partial<EmbeddingEnvironment> = {}) {
    const server = fakeEmbeddingServer()
    const blobStore = memoryBlobStore()
    const full: EmbeddingSettings = {
        hypaModel: 'custom',
        hypaCustomSettings: { url: 'http://embed.test/v1', key: '', model: '' },
        ...settings,
    }
    const env: EmbeddingEnvironment = {
        http: server.http,
        blobStore,
        clock: steppingClock(),
        getSettings: () => full,
        ...parts,
    }
    return { env, server, blobStore, settings: full }
}
