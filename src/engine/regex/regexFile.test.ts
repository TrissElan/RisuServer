import { describe, expect, it } from 'vitest'
import type { customscript } from '../../domain/script'
import { REGEX_EXPORT_FILE_NAME, buildRegexExportFile, importRegexFile } from './regexFile'

// 기대값은 원본 reference/src/ts/process/scripts.ts:30-66 을 따라 손으로 구했다.

const enc = (s: string) => new TextEncoder().encode(s)
const s1: customscript = { comment: 'a', in: 'x', out: 'y', type: 'editoutput' }
const s2: customscript = { comment: 'b', in: 'p', out: 'q', type: 'editinput', flag: 'g' }

describe('buildRegexExportFile', () => {
    it('type 이 regex 인 JSON 을 만든다', () => {
        const data = buildRegexExportFile([s1, s2])
        expect(new TextDecoder().decode(data)).toBe(JSON.stringify({ type: 'regex', data: [s1, s2] }))
        expect(REGEX_EXPORT_FILE_NAME).toBe('regexscript_export.json')
    })
    it('빈 목록도 그대로 내보낸다', () => {
        expect(new TextDecoder().decode(buildRegexExportFile([]))).toBe('{"type":"regex","data":[]}')
    })
})

describe('importRegexFile', () => {
    it('파일이 없으면 받은 목록을 그대로 돌려준다', () => {
        const o = [s1]
        const r = importRegexFile(o, undefined)
        expect(r.scripts).toBe(o)
        expect(r.error).toBeUndefined()
    })
    it('목록이 없으면 새 빈 목록을 돌려준다', () => {
        expect(importRegexFile(undefined, undefined).scripts).toEqual([])
    })
    it('항목을 받은 목록 뒤에 제자리에서 덧붙인다', () => {
        const o = [s1]
        const r = importRegexFile(o, enc(JSON.stringify({ type: 'regex', data: [s2] })))
        expect(r.scripts).toBe(o)
        expect(o).toEqual([s1, s2])
        expect(r.error).toBeUndefined()
    })
    it('type 이 regex 가 아니거나 data 가 없으면 원본 문구로 알린다', () => {
        const a = importRegexFile([], enc(JSON.stringify({ type: 'risu', data: [s2] })))
        expect(a.error).toBe('File invaid or corrupted')
        expect(a.scripts).toEqual([])
        const b = importRegexFile([], enc(JSON.stringify({ type: 'regex' })))
        expect(b.error).toBe('File invaid or corrupted')
    })
    it('JSON 이 아니면 파싱 오류를 그대로 알린다', () => {
        const r = importRegexFile([s1], enc('not json'))
        expect(r.error).toBeInstanceOf(SyntaxError)
        expect(r.scripts).toEqual([s1])
    })
    it('data 가 반복할 수 없는 값이면 TypeError 를 알린다', () => {
        const r = importRegexFile([], enc(JSON.stringify({ type: 'regex', data: 5 })))
        expect(r.error).toBeInstanceOf(TypeError)
    })
    it('JSON null 이면 TypeError 를 알린다', () => {
        const r = importRegexFile([], enc('null'))
        expect(r.error).toBeInstanceOf(TypeError)
    })
})
