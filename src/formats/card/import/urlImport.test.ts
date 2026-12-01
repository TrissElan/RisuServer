import { describe, expect, it } from 'vitest'
import { BrowserBuffer } from '../../../shared/browserBuffer'
import {
    classifyImportFileName,
    decodeImportModuleHash,
    decodeImportPresetHash,
    getFileNameFromResponse,
} from './urlImport'

// 기대값은 원본 reference/src/ts/characterCards.ts:492-520,601-654 를 따라 손으로 구했다.

describe('getFileNameFromResponse', () => {
    it('filename*=UTF-8 형식은 주소 디코딩한 이름', () => {
        expect(getFileNameFromResponse("attachment; filename*=UTF-8''%ED%85%8C%EC%8A%A4%ED%8A%B8.png", 'https://x.test/a/b.zip')).toBe('테스트.png')
    })
    it('filename="..." 형식은 따옴표를 뺀 이름', () => {
        expect(getFileNameFromResponse('attachment; filename="card one.charx"', 'https://x.test/a/b.zip')).toBe('card one.charx')
        expect(getFileNameFromResponse('attachment; filename=card.png; size=3', 'https://x.test/z')).toBe('card.png')
    })
    it('머리글이 없거나 이름이 없으면 주소의 마지막 경로', () => {
        expect(getFileNameFromResponse(null, 'https://x.test/dl/char.png?x=1')).toBe('char.png')
        expect(getFileNameFromResponse('inline', 'https://x.test/dl/a.risum')).toBe('a.risum')
        expect(getFileNameFromResponse('', 'https://x.test/')).toBe('')
    })
    it('주소도 읽을 수 없으면 빈 문자열', () => {
        expect(getFileNameFromResponse(null, 'not a url')).toBe('')
    })
})

describe('classifyImportFileName', () => {
    it('이름 끝으로 가른다', () => {
        for (const n of ['a.charx', 'a.jpg', 'a.jpeg', 'a.png']) expect(classifyImportFileName(n)).toBe('character')
        for (const n of ['a.risupreset', 'a.risup']) expect(classifyImportFileName(n)).toBe('preset')
        expect(classifyImportFileName('a.risum')).toBe('module')
    })
    it('module 은 원본처럼 점 없이 risum 으로 끝나면 된다', () => {
        expect(classifyImportFileName('xrisum')).toBe('module')
    })
    it('맞지 않거나 대소문자가 다르면 null', () => {
        expect(classifyImportFileName('a.json')).toBeNull()
        expect(classifyImportFileName('A.PNG')).toBeNull()
        expect(classifyImportFileName('')).toBeNull()
    })
})

describe('decodeImportModuleHash', () => {
    const b64 = (o: unknown) => encodeURIComponent(BrowserBuffer.from(JSON.stringify(o), 'utf-8').toString('base64'))
    it('새 id 를 넣고 mcp 를 지운다', () => {
        const hash = '#import_module=' + b64({ name: '한글', id: 'old', mcp: { url: 'u' }, lowLevelAccess: true })
        const r = decodeImportModuleHash(hash, () => 'new-id')
        expect(r).toEqual({ name: '한글', id: 'new-id', lowLevelAccess: true })
        expect('mcp' in r).toBe(false)
    })
    it('잘못된 글이면 오류', () => {
        expect(() => decodeImportModuleHash('#import_module=' + encodeURIComponent('@@@'), () => 'x')).toThrow()
    })
})

describe('decodeImportPresetHash', () => {
    it('base64 를 바이트로 푼다', () => {
        const bytes = Uint8Array.from([0, 1, 2, 250, 255])
        const hash = '#import_preset=' + encodeURIComponent(BrowserBuffer.from(bytes).toString('base64'))
        expect(Array.from(decodeImportPresetHash(hash))).toEqual([0, 1, 2, 250, 255])
    })
})
