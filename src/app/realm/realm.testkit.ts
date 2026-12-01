// src/app/realm 의 테스트가 함께 쓰는 가짜 deps. 나간 요청을 기록하고 정해 둔 응답을 돌려준다.
import crc32 from 'crc/crc32'
import type { FetchNativeArgs, HttpClient } from '../../ports/http'
import type { CardExportDeps } from '../../formats/card/export/exportCharacterCard'
import type { CardProgressData } from '../../formats/card/common/interfaces'

export interface RecordedRequest {
    url: string
    arg: FetchNativeArgs
}

// 주소(전체)마다 응답을 만드는 함수를 받는다. 없는 주소는 404 로 돌려준다.
export function createFakeHttp(routes: Record<string, () => Response | Promise<Response>> = {}) {
    const requests: RecordedRequest[] = []
    const http: Pick<HttpClient, 'fetchNative'> = {
        async fetchNative(url, arg) {
            requests.push({ url, arg })
            const route = routes[url]
            if (!route) {
                return new Response('not found', { status: 404 })
            }
            return await route()
        },
    }
    return { http, requests, routes }
}

function u32(n: number): number[] {
    return [(n / 0x1000000) % 0x100, (n / 0x10000) % 0x100, (n / 0x100) % 0x100, n % 0x100]
}
function concatBytes(...parts: ArrayLike<number>[]): Uint8Array {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
    let at = 0
    for (const p of parts) {
        out.set(p, at)
        at += p.length
    }
    return out
}
function chunk(type: string, data: ArrayLike<number>): Uint8Array {
    const body = concatBytes(new TextEncoder().encode(type), data)
    return concatBytes(u32(data.length), body, u32(crc32(body as unknown as Parameters<typeof crc32>[0])))
}
export const PNG_BYTES = concatBytes(
    [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
    chunk('IHDR', [0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0]),
    chunk('IDAT', [1, 2, 3, 4]),
    chunk('IEND', new Uint8Array(0)),
)

export function createCardExportDeps() {
    const progress: CardProgressData[] = []
    const deps: CardExportDeps = {
        readImage: async () => PNG_BYTES,
        loadAsset: async () => PNG_BYTES,
        reencodeImage: async (i) => i,
        compressImage: async (d) => d,
        reencodeJpeg: async (i) => i,
        getNoneImage: async () => PNG_BYTES,
        set: (d) => { progress.push(d) },
        newId: () => 'id',
        sleep: async () => { },
        now: () => 1_700_000_000_000,
        timeZone: () => 'UTC',
    }
    return { deps, progress }
}
