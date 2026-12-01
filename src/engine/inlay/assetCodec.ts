// 인레이 한 건을 BlobStore 의 바이트 한 덩어리로 바꾸고 되돌린다.
// 원본은 브라우저 저장소(localforage)에 객체를 그대로 넣었다(Blob 포함). 이 프로젝트는 바이트로 직렬화한다.
// 모양: 4바이트(빅엔디언) 머리 길이 | 머리(JSON, UTF-8) | 본문 바이트.
// 머리: { kind: 'string'|'blob'|'null', mime?: string, meta: 본문(data)을 뺀 나머지 필드 전부 }
import type { InlayAsset } from '../contracts/inlay'

interface AssetHeader {
    kind: 'string' | 'blob' | 'null'
    mime?: string
    meta: Omit<InlayAsset, 'data'>
}

// 원본: reference/src/ts/process/files/inlays.ts:115-122, 251-253 (inlayStorage.setItem)
export function encodeInlayAsset(asset: InlayAsset): Uint8Array {
    const { data, ...meta } = asset
    let kind: AssetHeader['kind']
    let mime: string | undefined
    let body: Uint8Array
    if (data === null || data === undefined) {
        kind = 'null'
        body = new Uint8Array(0)
    } else if (typeof data === 'string') {
        kind = 'string'
        body = new TextEncoder().encode(data)
    } else {
        kind = 'blob'
        mime = data.type
        body = data.data
    }
    const header: AssetHeader = { kind, meta }
    if (mime !== undefined) {
        header.mime = mime
    }
    const headerBytes = new TextEncoder().encode(JSON.stringify(header))
    const out = new Uint8Array(4 + headerBytes.length + body.length)
    new DataView(out.buffer).setUint32(0, headerBytes.length, false)
    out.set(headerBytes, 4)
    out.set(body, 4 + headerBytes.length)
    return out
}

// 원본: reference/src/ts/process/files/inlays.ts:208, 225, 244-246 (inlayStorage.getItem, iterate)
export function decodeInlayAsset(bytes: Uint8Array): InlayAsset {
    if (bytes.length < 4) {
        throw new Error('Corrupted inlay data')
    }
    const headerLength = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(0, false)
    if (4 + headerLength > bytes.length) {
        throw new Error('Corrupted inlay data')
    }
    const header = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + headerLength))) as AssetHeader
    const body = bytes.subarray(4 + headerLength)
    let data: InlayAsset['data']
    if (header.kind === 'null') {
        data = null
    } else if (header.kind === 'string') {
        data = new TextDecoder().decode(body)
    } else {
        data = { data: new Uint8Array(body), type: header.mime ?? '' }
    }
    return { ...header.meta, data }
}
