import { describe, expect, it } from 'vitest'
import { encodeMultilangString, languageCodes, parseMultilangString, toLangName } from './multilang'

describe('encodeMultilangString', () => {
    it('빈 객체는 빈 문자열', () => {
        expect(encodeMultilangString({})).toBe('')
    })
    it('xx 가 있으면 맨 앞에 붙고 모든 키(xx 포함)가 구획으로 이어진다', () => {
        expect(encodeMultilangString({ xx: 'hi', ko: '안' })).toBe('hi\n# `xx`\nhi\n# `ko`\n안')
    })
    it('xx 가 없으면 구획만', () => {
        expect(encodeMultilangString({ ko: '안' })).toBe('\n# `ko`\n안')
    })
    it('xx 가 빈 문자열이어도 구획은 생긴다', () => {
        expect(encodeMultilangString({ xx: '' })).toBe('\n# `xx`\n')
    })
})

describe('parseMultilangString', () => {
    it('빈 문자열은 xx 만', () => {
        expect(parseMultilangString('')).toEqual({ xx: '' })
    })
    it('구획을 키별로 나누고 xx 에는 구획을 뺀 나머지(앞뒤 줄바꿈 포함)가 남는다', () => {
        // 'hello' '\n' [# `ko`\n안녕] '\n' [# `en`\nhi] → 구획을 지우면 'hello\n\n'
        expect(parseMultilangString('hello\n# `ko`\n안녕\n# `en`\nhi')).toEqual({
            ko: '안녕',
            en: 'hi',
            xx: 'hello\n\n',
        })
    })
    it('값 안의 줄바꿈은 다음 구획 머리글 전까지 이어진다', () => {
        expect(parseMultilangString('# `a`\nline1\nline2')).toEqual({ a: 'line1\nline2', xx: '' })
    })
    it('값이 빈 구획은 구획으로 치지 않아 xx 에 그대로 남는다', () => {
        expect(parseMultilangString('# `a`\n')).toEqual({ xx: '# `a`\n' })
    })
    it('키에 역따옴표가 들어 있어도 "`\\n" 이 나올 때까지 이어진다', () => {
        expect(parseMultilangString('# `a`b`\nX')).toEqual({ 'a`b': 'X', xx: '' })
    })
    it('encode 한 것을 parse 하면 xx 에 줄바꿈 둘이 붙는다', () => {
        // 'hi\n# `xx`\nhi\n# `ko`\n안' → 구획 둘을 지우면 'hi' + '\n' + '\n'
        expect(parseMultilangString(encodeMultilangString({ xx: 'hi', ko: '안' }))).toEqual({
            ko: '안',
            xx: 'hi\n\n',
        })
    })
})

describe('toLangName', () => {
    it('xx 는 Unknown Language', () => {
        expect(toLangName('xx')).toBe('Unknown Language')
    })
    it('코드의 언어 이름 (자기 언어 우선, 없으면 영어)', () => {
        expect(toLangName('en')).toBe('English')
        expect(toLangName('ko')).toBe('한국어')
        expect(toLangName('ja')).toBe('日本語')
    })
    it('올바르지 않은 코드는 던지지 않고 코드를 그대로 돌려준다', () => {
        expect(toLangName('!!')).toBe('!!')
        expect(toLangName('')).toBe('')
    })
    it('모양은 맞지만 모르는 코드는 코드 그대로', () => {
        expect(toLangName('zzz')).toBe('zzz')
    })
})

describe('languageCodes', () => {
    it('134개이고 중복 없이 오름차순이다', () => {
        expect(languageCodes).toHaveLength(134)
        expect(new Set(languageCodes).size).toBe(134)
        expect([...languageCodes].sort()).toEqual(languageCodes)
    })
    it('주요 코드를 가지고 xx 는 없다', () => {
        expect(languageCodes).toContain('en')
        expect(languageCodes).toContain('ko')
        expect(languageCodes).toContain('zu')
        expect(languageCodes).not.toContain('xx')
    })
})
