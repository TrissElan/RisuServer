import { describe, expect, it } from 'vitest'
import { initialClientInfo, mergeClientInfo, normalizeLanguage, normalizeLanguages, normalizeTimeZone, normalizeUserAgent } from './clientInfo'

const base = { screenWidth: 1280, screenHeight: 800, language: 'en-US', timeZone: 'UTC' }

describe('시간대', () => {
    it('올바른 IANA 이름은 받고 표준 표기로 돌려준다', () => {
        expect(normalizeTimeZone('Asia/Seoul')).toBe('Asia/Seoul')
        expect(normalizeTimeZone('America/New_York')).toBe('America/New_York')
        expect(normalizeTimeZone('UTC')).toBe('UTC')
        expect(normalizeTimeZone('asia/seoul')).toBe('Asia/Seoul')
    })

    it('올바르지 않은 것은 걸러 낸다', () => {
        for (const bad of ['Mars/Phobos', '', 'UTC+9', '+09:00', '-05:00', 'GMT+3', 'a'.repeat(100), 'Asia/Seoul\n', 5, null, undefined, {}]) {
            expect(normalizeTimeZone(bad as never), String(bad)).toBeUndefined()
        }
    })
})

describe('언어', () => {
    it('언어 태그를 받고 표준 표기로 돌려준다', () => {
        expect(normalizeLanguage('ko-KR')).toBe('ko-KR')
        expect(normalizeLanguage('en')).toBe('en')
        expect(normalizeLanguage('zh-Hant')).toBe('zh-Hant')
        expect(normalizeLanguage('KO-kr')).toBe('ko-KR')
    })

    it('올바르지 않은 것은 걸러 낸다', () => {
        for (const bad of ['', 'x', '한국어', 'ko_KR', 'a'.repeat(40), 'ko-KR; evil', 3, null]) {
            expect(normalizeLanguage(bad as never), String(bad)).toBeUndefined()
        }
    })
})

describe('언어 목록', () => {
    it('올바른 태그만 남기고 표준 표기로 바꾸며 중복은 뺀다', () => {
        expect(normalizeLanguages(['ko-KR', 'KO-kr', 'en', 'ko_KR', 3, 'en'])).toEqual(['ko-KR', 'en'])
    })

    it('배열이 아니거나 올바른 것이 하나도 없으면 undefined', () => {
        for (const bad of ['ko-KR', null, undefined, 5, {}, [], ['??', 3, null]]) {
            expect(normalizeLanguages(bad as never), String(bad)).toBeUndefined()
        }
    })

    it('32개까지만 받는다', () => {
        const many = Array.from({ length: 100 }, (_, i) => 'x' + String.fromCharCode(97 + (i % 26)) + String.fromCharCode(97 + Math.floor(i / 26)))
        expect(normalizeLanguages(many)!.length).toBe(32)
    })
})

describe('User-Agent', () => {
    it('길이 1-512, 제어 문자가 없는 글만 받는다', () => {
        expect(normalizeUserAgent('Mozilla/5.0 (X11; Linux x86_64) Chrome/120')).toBe('Mozilla/5.0 (X11; Linux x86_64) Chrome/120')
        expect(normalizeUserAgent('a'.repeat(512))).toBe('a'.repeat(512))
        for (const bad of ['', 'a'.repeat(513), 'a\nb', 'a\u0000b', 'a\u007fb', 'a\tb', 5, null, undefined, {}]) {
            expect(normalizeUserAgent(bad as never), String(bad)).toBeUndefined()
        }
    })
})

describe('ClientInfo 합치기', () => {
    it('User-Agent 를 받고, 올바르지 않으면 이전 값(없으면 필드 없음)을 지킨다', () => {
        const merged = mergeClientInfo(base, { userAgent: 'UA/1' })
        expect(merged).toEqual({ ...base, userAgent: 'UA/1' })
        expect(mergeClientInfo(merged, { userAgent: 'bad\nua' })).toEqual({ ...base, userAgent: 'UA/1' })
        expect(mergeClientInfo(merged, { userAgent: 'UA/2' }).userAgent).toBe('UA/2')
        expect(mergeClientInfo(base, { userAgent: '' })).toEqual(base)
        expect('userAgent' in mergeClientInfo(base, { screenWidth: 500 })).toBe(false)
    })

    it('언어 목록을 받고, 올바르지 않으면 이전 값(없으면 필드 없음)을 지킨다', () => {
        const merged = mergeClientInfo(base, { languages: ['ko-KR', 'en'] })
        expect(merged).toEqual({ ...base, languages: ['ko-KR', 'en'] })
        expect(mergeClientInfo(merged, { languages: ['??'] })).toEqual(merged)
        expect(mergeClientInfo(merged, { languages: 'ko' })).toEqual(merged)
        expect('languages' in mergeClientInfo(base, { screenWidth: 500 })).toBe(false)
    })

    it('올바른 항목만 고치고 나머지는 이전 값을 지킨다', () => {
        expect(mergeClientInfo(base, { language: 'ko-KR', timeZone: 'Asia/Seoul', screenWidth: 800.9, screenHeight: 600 })).toEqual({ language: 'ko-KR', timeZone: 'Asia/Seoul', screenWidth: 800, screenHeight: 600 })
        expect(mergeClientInfo(base, { language: '??', timeZone: 'Nope/Nope', screenWidth: 0, screenHeight: Number.NaN })).toEqual(base)
        expect(mergeClientInfo(base, { screenWidth: 1e9, screenHeight: '5' })).toEqual(base)
        expect(mergeClientInfo(base, { screenWidth: 500 })).toEqual({ ...base, screenWidth: 500 })
    })

    it('객체가 아니면 그대로 둔다', () => {
        for (const raw of [null, undefined, 5, 'x', [1]]) {
            expect(mergeClientInfo(base, raw)).toBe(base)
        }
    })

    it('첫 요청의 값은 Accept-Language 의 첫 언어를 쓴다', () => {
        expect(initialClientInfo('ko-KR,ko;q=0.9,en;q=0.8').language).toBe('ko-KR')
        expect(initialClientInfo('en;q=0.5').language).toBe('en')
        expect(initialClientInfo(undefined).language).toBe('en-US')
        expect(initialClientInfo('*').language).toBe('en-US')
        expect(initialClientInfo('???').language).toBe('en-US')
        expect(initialClientInfo(undefined).timeZone).toBe('UTC')
    })

    it('첫 요청의 User-Agent 는 요청 머리에서 채운다', () => {
        expect(initialClientInfo('ko-KR', 'Mozilla/5.0 test').userAgent).toBe('Mozilla/5.0 test')
        expect('userAgent' in initialClientInfo('ko-KR')).toBe(false)
        expect('userAgent' in initialClientInfo('ko-KR', 'bad\r\nheader')).toBe(false)
    })
})
