import { describe, expect, it } from 'vitest'
import { tokenizerList } from './tokenizerList'

// 원본: reference/src/ts/tokenizer.ts:31-45
describe('tokenizerList', () => {
    it('13개 항목이 원본과 같다', () => {
        expect(tokenizerList.map(x => [...x])).toEqual([
            ['tik', 'Tiktoken (OpenAI)'],
            ['mistral', 'Mistral'],
            ['novelai', 'NovelAI'],
            ['claude', 'Claude'],
            ['llama', 'Llama'],
            ['llama3', 'Llama3'],
            ['novellist', 'Novellist'],
            ['gemma', 'Gemma'],
            ['cohere', 'Cohere'],
            ['deepseek', 'DeepSeek'],
            ['deepseek-v4', 'DeepSeek V4'],
            ['glm4', 'GLM4'],
            ['glm5', 'GLM5'],
        ])
        expect(tokenizerList.length).toBe(13)
    })
})
