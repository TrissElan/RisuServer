import { describe, expect, it } from 'vitest'
import { languageFor } from './lang'
import { buildErrorAlertData, encodeSelectMessage, isTosGracePeriod } from './dialogText'

// 기대값은 원본 reference/src/ts/alert.ts:31-74,130-140,235-259 를 따라 손으로 구했다.

const lang = languageFor('en')

describe('buildErrorAlertData', () => {
    it('문자열은 trim 해서 그대로 쓴다', () => {
        expect(buildErrorAlertData('  boom \n', {}, lang)).toEqual({ type: 'error', msg: 'boom', submsg: '', stackTrace: undefined })
    })
    it('Error 는 message 와 stack 을 쓴다', () => {
        const e = new Error('bad thing')
        const r = buildErrorAlertData(e, {}, lang)
        expect(r).toEqual({ type: 'error', msg: 'bad thing', submsg: '', stackTrace: e.stack })
    })
    it('객체는 JSON 문자열로 바꾼다', () => {
        expect(buildErrorAlertData({ a: 1 } as unknown as Error, {}, lang)?.msg).toBe('{"a":1}')
    })
    it('{} 로 바뀌는 값은 알리지 않는다', () => {
        expect(buildErrorAlertData({} as unknown as Error, {}, lang)).toBeNull()
        expect(buildErrorAlertData(' {} ', {}, lang)).toBeNull()
    })
    it('JSON 으로 바꿀 수 없으면 문자열 변환을 쓴다', () => {
        const circ: Record<string, unknown> = {}
        circ.self = circ
        expect(buildErrorAlertData(circ as unknown as Error, {}, lang)?.msg).toBe('[object Object]')
    })
    it('JSON.stringify 가 undefined 를 주면 원본처럼 TypeError', () => {
        expect(() => buildErrorAlertData(undefined as unknown as Error, {}, lang)).toThrow(TypeError)
    })
    it('Failed to fetch 이면 설명을 붙이고 usePlainFetch 이면 다른 설명', () => {
        expect(buildErrorAlertData('TypeError: Failed to fetch', {}, lang)?.submsg).toBe(lang.errors.networkFetch)
        expect(buildErrorAlertData('TypeError: Failed to fetch', { usePlainFetch: true }, lang)?.submsg).toBe(lang.errors.networkFetchPlain)
        expect(buildErrorAlertData('NetworkError when attempting to fetch resource.', {}, lang)?.submsg).toBe(lang.errors.networkFetch)
        expect(lang.errors.networkFetch).not.toBe(lang.errors.networkFetchPlain)
    })
})

describe('encodeSelectMessage', () => {
    it('항목을 || 로 잇는다', () => {
        expect(encodeSelectMessage(['a', 'b'])).toBe('a||b')
        expect(encodeSelectMessage([])).toBe('')
    })
    it('display 가 있으면 앞에 __DISPLAY__ 와 제목을 붙인다(빈 문자열도 있는 것으로 본다)', () => {
        expect(encodeSelectMessage(['a', 'b'], 'Title')).toBe('__DISPLAY__Title||a||b')
        expect(encodeSelectMessage(['a'], '')).toBe('__DISPLAY__||a')
    })
})

describe('isTosGracePeriod', () => {
    const limit = new Date('2026-05-15').getTime()
    it('tos2 가 있고 2026-05-15 전이면 참', () => {
        expect(isTosGracePeriod('true', limit - 1)).toBe(true)
    })
    it('그날 이후이거나 정각이면 거짓', () => {
        expect(isTosGracePeriod('true', limit)).toBe(false)
        expect(isTosGracePeriod('true', limit + 1)).toBe(false)
    })
    it('tos2 가 없거나 빈 값이면 거짓', () => {
        expect(isTosGracePeriod(null, limit - 1)).toBe(false)
        expect(isTosGracePeriod(undefined, limit - 1)).toBe(false)
        expect(isTosGracePeriod('', limit - 1)).toBe(false)
    })
})
