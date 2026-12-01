import { describe, expect, it } from 'vitest'
import { cosineSimilarity, similarity } from './similarity'
import { createSimilarityIndexFactory } from './similarityIndexFactory'
import { makeEnv } from './embedding.testkit'

describe('similarity', () => {
    it('내적', () => {
        expect(similarity([1, 2, 3], [4, 5, 6])).toBe(32)
        expect(similarity(new Float32Array([0.5, 0.5]), [2, 4])).toBe(3)
    })
    it('코사인 유사도', () => {
        expect(cosineSimilarity([1, 0], [0, 1])).toBe(0)
        expect(cosineSimilarity([2, 0], [5, 0])).toBe(1)
        expect(cosineSimilarity([0, 0], [1, 1])).toBeNaN()
    })
})

describe('createSimilarityIndexFactory', () => {
    it('후보를 넣고 유사한 순서로 문자열을 돌려준다', async () => {
        const { env, server } = makeEnv()
        const index = await createSimilarityIndexFactory(env)(['apple pie', 'zzzz', 'apple tart'])
        const found = await index.similaritySearch('apple pie')
        expect(found[0]).toBe('apple pie')
        expect(found.slice().sort()).toEqual(['apple pie', 'apple tart', 'zzzz'])
        expect(server.requests.length).toBe(2)
    })
})
