import { describe, it, expect, vi } from 'vitest'
import { createMetadataEncoder } from './metadata'

describe('createMetadataEncoder (원본 858-931)', () => {
    it('aiWatermarkingLawApplies 가 늘 false 이므로 data 를 그대로 돌려준다 (917-920, globalApi.svelte.ts:2541-2547)', () => {
        const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() }
        const ctx = { logger, clientInfo: { screenWidth: 1, screenHeight: 1, language: 'en-US', timeZone: 'UTC' } }
        const enc = createMetadataEncoder()
        const data = '<p>a</p><p>b</p>'
        expect(enc.addMetadataToElement(ctx, data, 'GPT-4o')).toBe(data)
        expect(logger.info).not.toHaveBeenCalled()
    })

    it('빈 문자열도 그대로', () => {
        const ctx = {
            logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() },
            clientInfo: { screenWidth: 1, screenHeight: 1, language: 'tr', timeZone: 'UTC' },
        }
        expect(createMetadataEncoder().addMetadataToElement(ctx, '', 'x')).toBe('')
    })
})
