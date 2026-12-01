import { BrowserBuffer } from '../../shared/browserBuffer'
import type { InlayBlob } from '../contracts/inlay'

// 원본: reference/src/ts/process/files/inlays.ts:181-193
export function base64ToBlob(b64: string): InlayBlob {
    const splitDataURI = b64.split(',')
    const byteString = atob(splitDataURI[1])
    const mimeString = splitDataURI[0].split(':')[1].split(';')[0]

    const ia = new Uint8Array(byteString.length)
    for (let i = 0; i < byteString.length; i++) {
        ia[i] = byteString.charCodeAt(i)
    }

    return { data: ia, type: mimeString }
}

// 원본: reference/src/ts/process/files/inlays.ts:195-204 (FileReader.readAsDataURL). Blob.type 이 비어 있으면 브라우저는 application/octet-stream 을 쓴다.
export function blobToBase64(blob: InlayBlob): string {
    const mime = blob.type === '' ? 'application/octet-stream' : blob.type
    return `data:${mime};base64,${BrowserBuffer.from(blob.data).toString('base64')}`
}

// 브라우저가 <img src="data:..."> 를 읽을 때 data 주소를 바이트로 푸는 방식.
// 원본: reference/src/ts/process/files/inlays.ts:148-159 (data 주소를 new Image().src 에 넣어 브라우저가 푼다)
// 근거: WHATWG fetch 의 data: URL processor, infra 의 forgiving-base64 decode.
// 순서: URL 해석(앞뒤 C0·공백 제거, 안의 탭·줄바꿈 제거) -> 조각('#' 뒤) 버림 -> 'data:' 뒤 첫 ',' 로 나눔(없으면 실패)
// -> 앞부분을 앞뒤 공백 제거 뒤 /;\x20*base64$/i 이면 base64 -> 몸을 퍼센트 해독한 바이트 -> base64 면 바이트를 latin1 글로 바꿔 atob(공백 제거, 길이 %4==1 이면 실패, 영문·숫자·+·/ 밖의 글자가 있으면 실패).
// 풀 수 없으면 null(브라우저의 Image onerror). 전역 URL·atob 는 Node 에 있는 표준 함수다.
export function decodeDataUri(src: string): Uint8Array | null {
    let parsed: URL
    try {
        parsed = new URL(src)
    } catch {
        return null
    }
    if (parsed.protocol !== 'data:') {
        return null
    }
    // 조각은 버린다. 질의('?' 뒤)는 몸에 남는다.
    const rest = parsed.href.split('#')[0].slice('data:'.length)
    const comma = rest.indexOf(',')
    if (comma === -1) {
        return null
    }
    const head = rest.slice(0, comma).replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, '')
    const isBase64 = /;\x20*base64$/i.test(head)
    const raw = new TextEncoder().encode(rest.slice(comma + 1))
    const isHex = (c: number) => (c >= 48 && c <= 57) || (c >= 65 && c <= 70) || (c >= 97 && c <= 102)
    const bytes = new Uint8Array(raw.length)
    let n = 0
    for (let i = 0; i < raw.length; i++) {
        if (raw[i] === 0x25 && i + 2 < raw.length && isHex(raw[i + 1]) && isHex(raw[i + 2])) {
            bytes[n++] = parseInt(String.fromCharCode(raw[i + 1], raw[i + 2]), 16)
            i += 2
        } else {
            bytes[n++] = raw[i]
        }
    }
    const decoded = bytes.subarray(0, n)
    if (!isBase64) {
        return new Uint8Array(decoded)
    }
    let latin1 = ''
    for (let i = 0; i < decoded.length; i += 8192) {
        latin1 += String.fromCharCode(...decoded.subarray(i, i + 8192))
    }
    let bin: string
    try {
        bin = atob(latin1)
    } catch {
        return null
    }
    const out = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) {
        out[i] = bin.charCodeAt(i)
    }
    return out
}
