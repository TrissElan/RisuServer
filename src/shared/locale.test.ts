import { describe, expect, it } from 'vitest'
import { localeLowerCase, localeUpperCase } from './locale'

describe('localeLowerCase / localeUpperCase', () => {
    it('튀르키예어 계열 언어 태그는 점 없는 ı, 점 있는 İ 로 바꾼다', () => {
        expect(localeLowerCase('I', 'tr')).toBe('ı')
        expect(localeLowerCase('I', 'tr-TR')).toBe('ı')
        expect(localeLowerCase('I', 'az')).toBe('ı')
        expect(localeUpperCase('i', 'tr')).toBe('İ')
    })

    it('영어와 한국어는 일반 결과', () => {
        expect(localeLowerCase('I', 'en-US')).toBe('i')
        expect(localeUpperCase('i', 'en-US')).toBe('I')
        expect(localeLowerCase('ABC', 'ko-KR')).toBe('abc')
    })

    it('빈 태그는 예외 없이 언어 중립 결과', () => {
        expect(localeLowerCase('ABC', '')).toBe('abc')
        expect(localeUpperCase('abc', '')).toBe('ABC')
    })

    it('형식이 틀린 태그는 언어 중립 결과', () => {
        expect(localeLowerCase('A', 'not a tag')).toBe('a')
        expect(localeLowerCase('A', 'en_US')).toBe('a')
        expect(localeUpperCase('a', 'not a tag')).toBe('A')
    })

    it('언어 중립 결과와 같다', () => {
        expect(localeLowerCase('İ', '')).toBe('İ'.toLowerCase())
        expect(localeLowerCase('İ', '').length).toBe(2)
        expect(localeLowerCase('İ', 'tr')).toBe('i')
        expect(localeUpperCase('ß', '')).toBe('SS')
    })
})
