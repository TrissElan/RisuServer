import { describe, expect, test } from 'vitest'
import { base64ToBlob, blobToBase64, decodeDataUri } from './dataUri'

const bytes = (s: string) => new TextEncoder().encode(s)

describe('base64ToBlob (원본 inlays.ts:181-193)', () => {
    test('decodes bytes and takes the MIME between "data:" and ";"', () => {
        expect(base64ToBlob('data:audio/mpeg;base64,aGk=')).toEqual({ data: bytes('hi'), type: 'audio/mpeg' })
    })

    test('keeps bytes above 0x7f', () => {
        expect(base64ToBlob('data:a/b;base64,/+8=').data).toEqual(new Uint8Array([0xff, 0xef]))
    })

    test('throws when the part after the comma is missing', () => {
        expect(() => base64ToBlob('data:a/b;base64')).toThrow()
    })
})

describe('blobToBase64 (FileReader.readAsDataURL)', () => {
    test('writes data:<type>;base64,', () => {
        expect(blobToBase64({ data: bytes('hi'), type: 'text/plain' })).toBe('data:text/plain;base64,aGk=')
    })
    test('empty type becomes application/octet-stream', () => {
        expect(blobToBase64({ data: bytes('hi'), type: '' })).toBe('data:application/octet-stream;base64,aGk=')
    })
})

describe('decodeDataUri', () => {
    test('base64', () => {
        expect(decodeDataUri('data:image/png;base64,aGVsbG8=')).toEqual(bytes('hello'))
    })
    test('percent-encoded', () => {
        expect(decodeDataUri('data:,a%20b%C3%A9')).toEqual(bytes('a bé'))
    })
    test('not a data URI or no comma', () => {
        expect(decodeDataUri('https://x/y')).toBeNull()
        expect(decodeDataUri('data:bad-image')).toBeNull()
    })

    // 기대값은 Node 24 의 fetch('data:...') 로 확인한 브라우저 기준값이다(WHATWG fetch 의 data: URL processor, infra 의 forgiving-base64 decode).
    // null 은 fetch 가 실패하는 경우(브라우저 Image 는 onerror).
    // 원본: reference/src/ts/process/files/inlays.ts:148-159
    const table: [string, string | null][] = [
        ['data:text/plain;base64,QUJD', 'ABC'],
        ['data:text/plain;base64,QU!JD', null],
        ['data:text/plain;base64,QU%20JD', 'ABC'],
        ['data:text/plain;base64,QUI', 'AB'],
        ['data:text/plain;base64,QUJDR', null],
        ['data:text/plain;base64,QU%2BJD', null],
        ['data:text/plain; base64,QUJD', 'ABC'],
        ['data:text/plain;base64 ,QUJD', 'ABC'],
        ['data:text/plain;BASE64,QUJD', 'ABC'],
        ['data:,a#b', 'a'],
        ['data:text/plain;base64,QUJD#x', 'ABC'],
        ['data:,a%0Ab', 'a\nb'],
        ['data:,a\nb', 'ab'],
        ['data:text/plain;base64,QU\tJD', 'ABC'],
        ['data:text/plain;base64,QUJD?x', null],
        ['data:text/plain;base64,QU-_', null],
    ]
    for (const [input, expected] of table) {
        test(`브라우저 기준값 ${JSON.stringify(input)}`, () => {
            const r = decodeDataUri(input)
            expect(r === null ? null : new TextDecoder().decode(r)).toBe(expected)
        })
    }
})
