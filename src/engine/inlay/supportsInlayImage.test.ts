import { describe, expect, test } from 'vitest'
import { LLMFlags } from '../../domain/llm'
import { supportsInlayImage } from './supportsInlayImage'

// 기대값은 원본 reference/src/ts/process/files/inlays.ts:259-262 를 따라 구했다.
describe('supportsInlayImage', () => {
    const getModelInfo = (id: string) => ({ flags: id === 'vision' ? [LLMFlags.hasStreaming, LLMFlags.hasImageInput] : [LLMFlags.hasStreaming] })

    test('true when the selected model has hasImageInput', () => {
        expect(supportsInlayImage({ getSettings: () => ({ aiModel: 'vision' }), getModelInfo })).toBe(true)
    })
    test('false otherwise', () => {
        expect(supportsInlayImage({ getSettings: () => ({ aiModel: 'text' }), getModelInfo })).toBe(false)
    })
})
