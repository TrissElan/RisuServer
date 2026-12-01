import { describe, expect, it } from 'vitest'
import { UnsupportedFeatureError } from './unsupportedFeature'

describe('UnsupportedFeatureError', () => {
    it('Error 이면서 이름·feature·message 를 가진다', () => {
        const e = new UnsupportedFeatureError('vits', '지원하지 않는 기능: 시험')
        expect(e instanceof Error).toBe(true)
        expect(e instanceof UnsupportedFeatureError).toBe(true)
        expect(e.name).toBe('UnsupportedFeatureError')
        expect(e.feature).toBe('vits')
        expect(e.message).toBe('지원하지 않는 기능: 시험')
        expect(String(e)).toBe('UnsupportedFeatureError: 지원하지 않는 기능: 시험')
    })
})
